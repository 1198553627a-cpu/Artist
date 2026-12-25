import { BadRequestException, ConflictException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource, In, Repository } from 'typeorm';
import { getAddress, Interface, JsonRpcProvider, parseUnits } from 'ethers';
import { randomBytes } from 'crypto';
import { User } from '../entities/user.entity';
import { EarningsAccount, EarningsLedgerEntry, EarningsRule, EarningsRuleItem, SettlementBatch, WithdrawalPayment, WithdrawalRequest, AdminAuditLog, PlatformFeeIncome } from '../entities/earnings.entity';
import { PPT_LEVEL_COUNTS, previewFirstPurchase, previewGratitudeAward, previewUpgradeAllocation } from './upgrade-allocation';
import { withdrawalFeeBreakdown, WITHDRAWAL_FEE_PERCENT } from './withdrawal-fee';

const SCALE = 100_000_000n;
function amountUnits(input: string): bigint {
  if (!/^(0|[1-9]\d*)(\.\d{1,8})?$/.test(input)) throw new BadRequestException('invalid amount');
  const [whole, fraction = ''] = input.split('.');
  return BigInt(whole) * SCALE + BigInt((fraction + '00000000').slice(0, 8));
}
function amountText(units: bigint): string {
  const whole = units / SCALE;
  const fraction = (units % SCALE).toString().padStart(8, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

@Injectable()
export class EarningsService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(EarningsAccount) private accounts: Repository<EarningsAccount>,
    @InjectRepository(EarningsLedgerEntry) private ledger: Repository<EarningsLedgerEntry>,
    @InjectRepository(EarningsRule) private rules: Repository<EarningsRule>,
    @InjectRepository(EarningsRuleItem) private ruleItems: Repository<EarningsRuleItem>,
    @InjectRepository(SettlementBatch) private batches: Repository<SettlementBatch>,
    @InjectRepository(WithdrawalRequest) private withdrawals: Repository<WithdrawalRequest>,
    @InjectRepository(WithdrawalPayment) private payments: Repository<WithdrawalPayment>,
    @InjectRepository(AdminAuditLog) private audits: Repository<AdminAuditLog>,
    @InjectRepository(PlatformFeeIncome) private feeIncomes: Repository<PlatformFeeIncome>,
    private config: ConfigService,
    private dataSource: DataSource,
  ) {}

  private async admin(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    const allowed = this.config.get<string[]>('admin.walletAddresses') || [];
    if (!user || !allowed.includes(user.walletAddress.toLowerCase())) throw new ForbiddenException('admin only');
    return user;
  }

  async account(userId: string) {
    const account = await this.accounts.findOne({ where: { userId } });
    const entries = await this.ledger.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 200 });
    const withdrawals = await this.withdrawals.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 50 });
    const today = new Date();
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const end = new Date(start.getTime() + 86_400_000);
    const sums = await this.ledger.createQueryBuilder('l')
      .select("COALESCE(SUM(l.amount), 0)", 'total')
      .addSelect("COALESCE(SUM(CASE WHEN l.\"createdAt\" >= :start AND l.\"createdAt\" < :end THEN l.amount ELSE 0 END), 0)", 'today')
      .where('l.userId = :userId', { userId }).andWhere("l.entryType LIKE 'earning_%'")
      .setParameters({ start, end }).getRawOne();
    const sourceUserIds = [...new Set(entries.map((entry) => entry.sourceUserId).filter((id): id is string => !!id))];
    const sourceOrderIds = [...new Set(entries.map((entry) => entry.sourceOrderId).filter((id): id is string => !!id))];
    const [sourceUsers, sourceOrders] = await Promise.all([
      sourceUserIds.length ? this.users.find({ where: { id: In(sourceUserIds) }, select: ['id', 'userNo'] }) : Promise.resolve([]),
      sourceOrderIds.length ? (this.dataSource.getRepository('purchase_orders').find({ where: { id: In(sourceOrderIds) }, select: ['id', 'targetLevel'] } as any) as Promise<any[]>) : Promise.resolve([]),
    ]);
    const sourceUserMap = new Map(sourceUsers.map((user) => [user.id, user]));
    const sourceOrderMap = new Map((sourceOrders as any[]).map((order) => [order.id, order]));
    const enrichedEntries = entries.map((entry) => ({
      ...entry,
      sourceUserNo: entry.sourceUserId ? sourceUserMap.get(entry.sourceUserId)?.userNo || null : null,
      sourceLevel: entry.sourceOrderId ? sourceOrderMap.get(entry.sourceOrderId)?.targetLevel ?? null : null,
    }));
    return {
      balances: { pending: account?.pendingAmount || '0', available: account?.availableAmount || '0', review: account?.reviewAmount || '0', withdrawn: account?.withdrawnAmount || '0' },
      todayEarnings: String(sums?.today || '0'), cumulativeEarnings: String(sums?.total || '0'), entries: enrichedEntries, withdrawals,
      minWithdrawal: this.minWithdrawalAmount(), settlementEnabled: false,
    };
  }

  private minWithdrawalAmount(): string {
    return this.config.get<string>('withdrawal.minAmount') || '20';
  }

  async requestWithdrawal(userId: string, amount: string, walletAddress: string, chainId: number) {
    let recipient: string;
    try { recipient = getAddress(walletAddress); } catch { throw new BadRequestException('invalid wallet address'); }
    const configuredChainId = this.config.get<number>('purchase.chainId') || 56;
    const networkMode = this.config.get<string>('purchase.networkMode') || 'mainnet';
    if (networkMode === 'testnet' && configuredChainId !== 97) throw new BadRequestException('testnet network mode requires BSC testnet');
    if (networkMode === 'mainnet' && configuredChainId !== 56) throw new BadRequestException('mainnet network mode requires BSC mainnet');
    if (chainId !== configuredChainId) throw new BadRequestException('withdrawal network does not match configured BSC network');
    const units = amountUnits(amount);
    if (units <= 0n) throw new BadRequestException('amount must be positive');
    const minWithdraw = this.minWithdrawalAmount();
    if (units < amountUnits(minWithdraw)) throw new BadRequestException(`minimum withdrawal amount is ${minWithdraw} USDT`);
    const grossText = amountText(units);
    const breakdown = withdrawalFeeBreakdown(grossText);
    const feeUnits = amountUnits(breakdown.feeAmount);
    const netUnits = units - feeUnits;
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).createQueryBuilder('u').setLock('pessimistic_write').where('u.id = :userId', { userId }).getOne();
      if (!user) throw new BadRequestException('user not found');
      const accountRepo = manager.getRepository(EarningsAccount);
      let account = await accountRepo.findOne({ where: { userId }, lock: { mode: 'pessimistic_write' } });
      if (!account) account = await accountRepo.save(accountRepo.create({ userId, availableAmount: '0', pendingAmount: '0', reviewAmount: '0', withdrawnAmount: '0' }));
      if (amountUnits(account.availableAmount) < units) throw new BadRequestException('insufficient available balance');
      // 申请 100U：可提现扣 100U，审核中冻结净额 95U，5U 待付款确认后记平台手续费收入；拒绝则全额退回。
      account.availableAmount = amountText(amountUnits(account.availableAmount) - units);
      account.reviewAmount = amountText(amountUnits(account.reviewAmount) + netUnits);
      await accountRepo.save(account);
      const request = await manager.getRepository(WithdrawalRequest).save(manager.getRepository(WithdrawalRequest).create({
        requestNo: 'WD' + Date.now().toString(36).toUpperCase() + randomBytes(4).toString('hex').toUpperCase(),
        userId, amount: grossText, feeAmount: breakdown.feeAmount, netAmount: breakdown.netAmount,
        walletAddress: recipient, chainId, status: 'review', reviewedBy: null, reviewNote: null,
      }));
      await manager.getRepository(EarningsLedgerEntry).save(manager.getRepository(EarningsLedgerEntry).create({
        userId, sourceUserId: null, sourceOrderId: null, batchId: null, depth: null, amount: '-' + grossText,
        entryType: 'withdrawal_hold', status: 'review', ruleVersion: null, idempotencyKey: `withdrawal-hold:${request.id}`,
      }));
      return { requestNo: request.requestNo, amount: grossText, feeAmount: breakdown.feeAmount, netAmount: breakdown.netAmount, feePercent: WITHDRAWAL_FEE_PERCENT, walletAddress: request.walletAddress, chainId, status: request.status };
    });
  }

  async listRules(adminId: string) {
    await this.admin(adminId);
    return this.rules.find({ order: { level: 'ASC', version: 'DESC' } });
  }

  async listRuleItems(adminId: string) {
    await this.admin(adminId);
    return this.ruleItems.find({ order: { sourceGroup: 'ASC', sortOrder: 'ASC' } });
  }

  async previewUpgradeAllocation(adminId: string, userNo: string, targetLevel: number) {
    await this.admin(adminId);
    if (!Number.isInteger(targetLevel) || targetLevel < 2 || targetLevel > 7) throw new BadRequestException('invalid target level');
    const users = await this.users.find({ select: ['id', 'userNo', 'level', 'inviterId', 'placementParentId'] });
    const upgradee = users.find((user) => user.userNo === userNo);
    if (!upgradee) throw new BadRequestException('user not found');
    if (upgradee.level !== targetLevel - 1) throw new BadRequestException('preview target must be the next sequential level');
    return previewUpgradeAllocation(upgradee.id, targetLevel, users);
  }

  async firstPurchaseDue(userId: string) {
    const me = await this.users.findOne({ where: { id: userId }, select: ['id', 'userNo'] });
    if (!me) throw new BadRequestException('user not found');

    // 直接从账本汇总本人的首购分润（已真实入账），避免遍历全量用户/订单导致后端卡死
    const totals = await this.ledger.createQueryBuilder('l')
      .select('COALESCE(SUM(l.amount), 0)', 'total')
      .addSelect('COUNT(*)', 'count')
      .where('l.userId = :userId', { userId })
      .andWhere('l.entryType = :type', { type: 'earning_first_purchase' })
      .andWhere('l.status = :status', { status: 'available' })
      .getRawOne();
    const totalCount = Number(totals?.count || 0);
    const dueTotal = Number(totals?.total || 0);

    // 只取最近 300 笔用于明细展示，避免把几万条记录一次性返回给页面
    const entries = totalCount
      ? await this.ledger.find({ where: { userId, entryType: 'earning_first_purchase', status: 'available' }, order: { createdAt: 'DESC' }, take: 300 })
      : [];
    const orderIds = [...new Set(entries.map((entry) => entry.sourceOrderId).filter((id): id is string => !!id))];
    const buyerIds = [...new Set(entries.map((entry) => entry.sourceUserId).filter((id): id is string => !!id))];
    const [orders, buyers] = await Promise.all([
      orderIds.length ? (this.dataSource.getRepository('purchase_orders').find({ where: { id: In(orderIds) } } as any) as Promise<any[]>) : Promise.resolve([]),
      buyerIds.length ? this.users.find({ where: { id: In(buyerIds) }, select: ['id', 'userNo', 'level'] }) : Promise.resolve([]),
    ]);
    const orderMap = new Map((orders as any[]).map((order) => [order.id, order]));
    const buyerMap = new Map(buyers.map((buyer) => [buyer.id, buyer]));
    const items = entries.map((entry) => {
      const order = orderMap.get(entry.sourceOrderId);
      const buyer = entry.sourceUserId ? buyerMap.get(entry.sourceUserId) : undefined;
      const key = String(entry.idempotencyKey || '').split(':').slice(2).join(':') || entry.idempotencyKey;
      return {
        orderNo: order?.orderNo || '',
        buyerUserNo: buyer?.userNo || '',
        buyerLevel: buyer?.level ?? null,
        targetLevel: Number(order?.targetLevel || 1),
        orderAmount: order?.amount || '0',
        depth: entry.depth,
        key,
        amount: entry.amount,
        createdAt: entry.createdAt,
        credited: true,
      };
    });

    return {
      mode: 'ledger',
      dueTotal,
      totalCount,
      items,
      realSettlementEnabled: true,
      note: `首购分润按现行口径已自动入账：共 ${totalCount} 笔，这里显示最近 ${items.length} 笔；合计为本人全部首购分润。`,
    };
  }

  async previewFirstPurchaseAllocation(adminId: string, userNo?: string) {
    await this.admin(adminId);
    if (!userNo) return previewFirstPurchase();
    const users = await this.users.find({ select: ['id', 'userNo', 'level', 'placementParentId'] });
    const buyer = users.find((user) => user.userNo === userNo);
    if (!buyer) throw new BadRequestException('user not found');
    return previewFirstPurchase(buyer.id, users as any);
  }

  async pptLevelCounts(adminId: string) {
    await this.admin(adminId);
    return PPT_LEVEL_COUNTS;
  }

  async previewGratitude(adminId: string, dailyEarnings: string) {
    await this.admin(adminId);
    try { return previewGratitudeAward(dailyEarnings); } catch { throw new BadRequestException('invalid daily earnings amount'); }
  }

  async mapRuleItem(adminId: string, id: string, mapping: { triggerType: string; sourceLevel: number; receiverMinLevel: number; depth: number | null; nearestOnly: boolean; relationType: string }) {
    const admin = await this.admin(adminId);
    const item = await this.ruleItems.findOne({ where: { id } });
    if (!item) throw new BadRequestException('rule item not found');
    if (!['order_upgrade', 'daily_team'].includes(mapping.triggerType) || !['referral', 'placement'].includes(mapping.relationType)) throw new BadRequestException('invalid mapping');
    if (![mapping.sourceLevel, mapping.receiverMinLevel].every((n) => Number.isInteger(n) && n >= 0 && n <= 7)) throw new BadRequestException('invalid level mapping');
    if (mapping.depth !== null && (!Number.isInteger(mapping.depth) || mapping.depth < 1 || mapping.depth > 20)) throw new BadRequestException('invalid depth');
    item.triggerType = mapping.triggerType;
    item.relationType = mapping.relationType;
    item.sourceLevel = mapping.sourceLevel;
    item.receiverMinLevel = mapping.receiverMinLevel;
    item.depth = mapping.depth;
    item.nearestOnly = mapping.nearestOnly;
    item.mappingStatus = 'mapped';
    item.enabled = false;
    item.version += 1;
    item.updatedBy = admin.userNo;
    await this.ruleItems.save(item);
    await this.audit(admin.id, 'ppt_rule_item_mapped', item.id, { version: item.version });
    return item;
  }

  async saveRule(adminId: string, data: { level: number; cycle: string; layers: unknown[]; memberConditions: Record<string, unknown>; noQualificationPolicy: string }) {
    const admin = await this.admin(adminId);
    if (!Number.isInteger(data.level) || data.level < 1 || data.level > 7) throw new BadRequestException('invalid level');
    if (!['daily', 'weekly', 'monthly'].includes(data.cycle)) throw new BadRequestException('invalid cycle');
    if (!['hold', 'skip'].includes(data.noQualificationPolicy)) throw new BadRequestException('invalid no-qualification policy');
    if (!Array.isArray(data.layers) || !data.memberConditions || typeof data.memberConditions !== 'object') throw new BadRequestException('invalid rule configuration');
    const latest = await this.rules.findOne({ where: { level: data.level }, order: { version: 'DESC' } });
    const rule = await this.rules.save(this.rules.create({ ...data, version: (latest?.version || 0) + 1, updatedBy: admin.userNo, enabled: false }));
    await this.audit(admin.id, 'earnings_rule_saved', rule.id, { level: rule.level, version: rule.version });
    return rule;
  }

  async updateRuleEnabled(adminId: string, id: string, enabled: boolean) {
    const admin = await this.admin(adminId);
    const rule = await this.rules.findOne({ where: { id } });
    if (!rule) throw new BadRequestException('rule not found');
    // Stored rules can be reviewed, but settlement remains globally disabled until a separately reviewed implementation is enabled.
    rule.enabled = enabled && this.config.get<string>('earnings.automationEnabled') === 'true';
    await this.rules.save(rule);
    await this.audit(admin.id, 'earnings_rule_toggle', rule.id, { requested: enabled, effective: rule.enabled });
    return { enabled: rule.enabled, automationEnabled: false };
  }

  async previewBatch(adminId: string, cycle: string, periodStart: string, periodEnd: string) {
    const admin = await this.admin(adminId);
    if (!['daily', 'weekly', 'monthly'].includes(cycle)) throw new BadRequestException('invalid cycle');
    const start = new Date(periodStart), end = new Date(periodEnd);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) throw new BadRequestException('invalid period');
    const batch = await this.batches.save(this.batches.create({ batchNo: 'SET' + Date.now().toString(36).toUpperCase() + randomBytes(4).toString('hex').toUpperCase(), cycle, periodStart: start, periodEnd: end, status: 'preview', ruleVersionCount: 0, entryCount: 0, totalAmount: '0', createdBy: admin.userNo }));
    await this.audit(admin.id, 'settlement_preview_created', batch.id, { cycle });
    return batch;
  }

  async adminBatches(adminId: string) {
    await this.admin(adminId);
    return this.batches.find({ order: { createdAt: 'DESC' }, take: 100 });
  }

  async adminAccounts(adminId: string, userNo?: string) {
    await this.admin(adminId);
    const qb = this.accounts.createQueryBuilder('a').innerJoin(User, 'u', 'u.id = a.userId')
      .select(['u.userNo AS "userNo"', 'a.pendingAmount AS pending', 'a.availableAmount AS available', 'a.reviewAmount AS review', 'a.withdrawnAmount AS withdrawn', 'a.updatedAt AS "updatedAt"'])
      .orderBy('a.updatedAt', 'DESC').limit(200);
    if (userNo) qb.where('u.userNo = :userNo', { userNo });
    return qb.getRawMany();
  }

  async adminAudit(adminId: string) {
    await this.admin(adminId);
    return this.audits.find({ order: { createdAt: 'DESC' }, take: 200 });
  }

  private cleanNumeric(value?: string | null): string {
    if (value === null || value === undefined) return '0';
    try { return amountText(amountUnits(value)); } catch { return String(value); }
  }

  private withdrawalNetText(request: Pick<WithdrawalRequest, 'amount' | 'feeAmount' | 'netAmount'>): string {
    if (request.netAmount && amountUnits(request.netAmount) > 0n) return amountText(amountUnits(request.netAmount));
    const gross = amountUnits(request.amount);
    const fee = request.feeAmount ? amountUnits(request.feeAmount) : 0n;
    return amountText(gross > fee ? gross - fee : gross);
  }

  async adminWithdrawals(adminId: string, status?: string) {
    await this.admin(adminId);
    const rows = await this.withdrawals.find({ where: status ? { status } : {}, order: { createdAt: 'DESC' }, take: 200 });
    const userIds = Array.from(new Set(rows.map((row) => row.userId)));
    const users = userIds.length ? await this.users.find({ where: userIds.map((id) => ({ id })), select: ['id', 'userNo'] }) : [];
    const userNoById = new Map(users.map((user) => [user.id, user.userNo]));
    return rows.map((row) => {
      const netAmount = this.withdrawalNetText(row);
      const feeUnits = amountUnits(row.amount) - amountUnits(netAmount);
      const feeAmount = this.cleanNumeric(amountText(feeUnits > 0n ? feeUnits : 0n));
      return {
        ...row,
        amount: this.cleanNumeric(row.amount),
        feeAmount,
        netAmount,
        userNo: userNoById.get(row.userId) || null,
        feePercent: WITHDRAWAL_FEE_PERCENT,
      };
    });
  }

  async adminFees(adminId: string) {
    await this.admin(adminId);
    const items = await this.feeIncomes.find({ order: { createdAt: 'DESC' }, take: 200 });
    const userIds = Array.from(new Set(items.map((item) => item.userId)));
    const users = userIds.length ? await this.users.find({ where: userIds.map((id) => ({ id })), select: ['id', 'userNo'] }) : [];
    const userNoById = new Map(users.map((user) => [user.id, user.userNo]));
    const totals = await this.feeIncomes.createQueryBuilder('f')
      .select('COALESCE(SUM(f."feeAmount"), 0)', 'totalFee')
      .addSelect('COALESCE(SUM(f."grossAmount"), 0)', 'totalGross')
      .addSelect('COALESCE(SUM(f."netAmount"), 0)', 'totalNet')
      .addSelect('COUNT(*)', 'count')
      .getRawOne();
    return {
      feePercent: WITHDRAWAL_FEE_PERCENT,
      summary: {
        totalFee: this.cleanNumeric(totals?.totalFee),
        totalGross: this.cleanNumeric(totals?.totalGross),
        totalNet: this.cleanNumeric(totals?.totalNet),
        count: Number(totals?.count ?? 0),
      },
      items: items.map((item) => ({
        ...item,
        grossAmount: this.cleanNumeric(item.grossAmount),
        feeAmount: this.cleanNumeric(item.feeAmount),
        netAmount: this.cleanNumeric(item.netAmount),
        userNo: userNoById.get(item.userId) || null,
      })),
    };
  }

  async reviewWithdrawal(adminId: string, requestNo: string, approve: boolean, note?: string) {
    const admin = await this.admin(adminId);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(WithdrawalRequest);
      const request = await repo.createQueryBuilder('w').setLock('pessimistic_write').where('w.requestNo = :requestNo', { requestNo }).getOne();
      if (!request || request.status !== 'review') throw new ConflictException('withdrawal is not awaiting review');
      request.reviewedBy = admin.userNo;
      request.reviewNote = note?.slice(0, 300) || null;
      request.status = approve ? 'approved' : 'rejected';
      if (!approve) {
        const accountRepo = manager.getRepository(EarningsAccount);
        const account = await accountRepo.createQueryBuilder('a').setLock('pessimistic_write').where('a.userId = :userId', { userId: request.userId }).getOne();
        const netUnits = amountUnits(this.withdrawalNetText(request));
        const grossUnits = amountUnits(request.amount);
        if (!account || amountUnits(account.reviewAmount) < netUnits) throw new ConflictException('withdrawal reserve does not match account');
        account.reviewAmount = amountText(amountUnits(account.reviewAmount) - netUnits);
        account.availableAmount = amountText(amountUnits(account.availableAmount) + grossUnits);
        await accountRepo.save(account);
        await manager.getRepository(EarningsLedgerEntry).save(manager.getRepository(EarningsLedgerEntry).create({ userId: request.userId, sourceUserId: null, sourceOrderId: null, batchId: null, depth: null, amount: request.amount, entryType: 'withdrawal_release', status: 'available', ruleVersion: null, idempotencyKey: `withdrawal-release:${request.id}` }));
      }
      await repo.save(request);
      await manager.getRepository(AdminAuditLog).save({ adminUserId: admin.id, action: approve ? 'withdrawal_approved' : 'withdrawal_rejected', subjectId: request.id, details: { note: request.reviewNote } });
      return request;
    });
  }

  async recordWithdrawalPayment(adminId: string, requestNo: string, transactionHash: string) {
    const admin = await this.admin(adminId);
    if (!/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) throw new BadRequestException('invalid transaction hash');
    const request = await this.withdrawals.findOne({ where: { requestNo, status: 'approved' } });
    if (!request) throw new ConflictException('approved withdrawal not found');
    const reusedPayment = await this.payments.findOne({ where: { transactionHash } });
    if (reusedPayment && reusedPayment.withdrawalId !== request.id) throw new ConflictException('transaction already used for another withdrawal');
    const rpcUrl = this.config.get<string>('purchase.rpcUrl') || '';
    const tokenRaw = this.config.get<string>('purchase.usdtAddress') || '';
    const treasuryRaw = this.config.get<string>('purchase.payoutAddress') || this.config.get<string>('purchase.recipientAddress') || '';
    if (!rpcUrl || !tokenRaw || !treasuryRaw) throw new ServiceUnavailableException('BSC payment verification is not configured');
    const provider = new JsonRpcProvider(rpcUrl);
    if (Number((await provider.getNetwork()).chainId) !== request.chainId) throw new ServiceUnavailableException('configured RPC is on the wrong chain');
    const tx = await provider.getTransaction(transactionHash), receipt = await provider.getTransactionReceipt(transactionHash);
    if (!tx || !receipt || receipt.status !== 1 || !tx.to || getAddress(tx.to) !== getAddress(tokenRaw)) throw new BadRequestException('successful USDT transaction not found');
    const iface = new Interface(['event Transfer(address indexed from, address indexed to, uint256 value)']);
    const topic = iface.getEvent('Transfer')!.topicHash;
    // 平台扣 5% 手续费：链上只需转净额（例如申请 100U，实付 95U），手续费不上链、记平台收入。
    const netText = this.withdrawalNetText(request);
    const expected = parseUnits(netText, this.config.get<number>('purchase.usdtDecimals') || 18);
    const actual = receipt.logs.reduce<bigint>((sum, log) => {
      if (getAddress(log.address) !== getAddress(tokenRaw) || log.topics[0] !== topic) return sum;
      try { const event = iface.parseLog({ topics: log.topics as string[], data: log.data }); return event && getAddress(event.args.from) === getAddress(treasuryRaw) && getAddress(event.args.to) === getAddress(request.walletAddress) ? sum + event.args.value : sum; }
      catch { return sum; }
    }, 0n);
    if (actual !== expected) throw new BadRequestException('exact withdrawal payment not found');
    const confirmations = await provider.getBlockNumber() - receipt.blockNumber + 1;
    if (confirmations < (this.config.get<number>('purchase.confirmations') || 12)) throw new ConflictException('withdrawal payment is not sufficiently confirmed');
    return this.dataSource.transaction(async (manager) => {
      const reqRepo = manager.getRepository(WithdrawalRequest);
      const locked = await reqRepo.createQueryBuilder('w').setLock('pessimistic_write').where('w.id = :id', { id: request.id }).getOne();
      if (!locked || locked.status !== 'approved') throw new ConflictException('withdrawal state changed');
      const accountRepo = manager.getRepository(EarningsAccount);
      const account = await accountRepo.createQueryBuilder('a').setLock('pessimistic_write').where('a.userId = :userId', { userId: request.userId }).getOne();
      const lockedNetText = this.withdrawalNetText(locked);
      const netUnits = amountUnits(lockedNetText);
      if (!account || amountUnits(account.reviewAmount) < netUnits) throw new ConflictException('withdrawal reserve does not match account');
      account.reviewAmount = amountText(amountUnits(account.reviewAmount) - netUnits);
      account.withdrawnAmount = amountText(amountUnits(account.withdrawnAmount) + netUnits);
      locked.status = 'paid';
      await accountRepo.save(account);
      await reqRepo.save(locked);
      await manager.getRepository(WithdrawalPayment).save({ withdrawalId: locked.id, transactionHash, chainId: locked.chainId, amount: lockedNetText, recordedBy: admin.userNo, status: 'confirmed' });
      const feeUnits = amountUnits(locked.amount) - netUnits;
      if (feeUnits > 0n) {
        await manager.getRepository(PlatformFeeIncome).save({
          withdrawalId: locked.id, requestNo: locked.requestNo, userId: locked.userId,
          grossAmount: locked.amount, feeAmount: amountText(feeUnits), netAmount: lockedNetText,
          walletAddress: locked.walletAddress, transactionHash,
        });
      }
      await manager.getRepository(EarningsLedgerEntry).save({ userId: locked.userId, sourceUserId: null, sourceOrderId: null, batchId: null, depth: null, amount: '-' + lockedNetText, entryType: 'withdrawal_paid', status: 'withdrawn', ruleVersion: null, idempotencyKey: `withdrawal-paid:${locked.id}` });
      await manager.getRepository(AdminAuditLog).save({ adminUserId: admin.id, action: 'withdrawal_payment_confirmed', subjectId: locked.id, details: { transactionHash, grossAmount: locked.amount, feeAmount: amountText(feeUnits), netAmount: lockedNetText, platformFeePercent: WITHDRAWAL_FEE_PERCENT } });
      return { requestNo, status: locked.status, transactionHash, amount: this.cleanNumeric(locked.amount), feeAmount: amountText(feeUnits), netAmount: lockedNetText };
    });
  }

  private async audit(adminUserId: string, action: string, subjectId: string, details: Record<string, unknown>) {
    await this.audits.save(this.audits.create({ adminUserId, action, subjectId, details }));
  }
}
