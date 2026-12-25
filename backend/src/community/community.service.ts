import { Injectable, BadRequestException, ServiceUnavailableException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { getAddress, JsonRpcProvider, Interface, parseUnits } from 'ethers';
import { User } from '../entities/user.entity';
import { PurchaseOrder } from '../entities/purchase-order.entity';
import { EarningsAccount, EarningsLedgerEntry } from '../entities/earnings.entity';
import { previewFirstPurchase, previewUpgradeAllocation } from '../earnings/upgrade-allocation';
import { randomBytes } from 'crypto';

type TreeNode = {
  id: string;
  userNo: string;
  walletMasked: string;
  position: string | null;
  level: number;
  isFounder: boolean;
  createdAt: Date;
  children: { A: TreeNode | null; B: TreeNode | null; extra: TreeNode[] };
};

@Injectable()
export class CommunityService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(PurchaseOrder) private orders: Repository<PurchaseOrder>,
    private config: ConfigService,
  ) {}

  // 钱包地址缩略：只展示首尾，避免批量暴露完整地址
  private mask(addr: string): string {
    if (!addr || addr.length < 12) return addr || '';
    return addr.slice(0, 6) + '…' + addr.slice(-4);
  }

  private amountText(value: number): string {
    return String(Math.round(value * 1e8) / 1e8);
  }

  /**
   * 订单成功后的分润入账（幂等）：
   *  - V1 首购：按已定稿首购口径（上1=50U、上2=17U、上3=17U、上4=33U、上5~上10每层5U且按等级解锁、V7通吃）
   *  - V2~V7 升级：直推固定（V2 40U，其余 90U）+ 点名项（精确等级、从第 N 层起）
   * 上2（直推的上一层）等级须严格高于买家本次升级目标等级，才能独拿每级最大那笔大头，否则大头留池；
   * 上3及以上小头只由与上2等级完全相同的人按人数均分；无人符合则留池。
   * 每人一笔一条账本（idempotencyKey 防重复），并累加到该用户可提现余额。
   */
  private async creditOrderAllocation(manager: EntityManager, order: PurchaseOrder) {
    if (order.status !== 'success') return;
    if (order.targetLevel < 1 || order.targetLevel > 7) return;
    // 已结算的订单不再重新核算：没升级就视为放弃该笔的留池份额，之后升级也不补
    if (order.allocationFinalized) return;
    const userRepo = manager.getRepository(User);
    const allUsers = await userRepo.find({ select: ['id', 'userNo', 'level', 'placementParentId', 'inviterId'] });
    const buyer = allUsers.find((user) => user.id === order.userId);
    if (!buyer) return;

    let dueItems: Array<{ key: string; amount: string; recipientUserNo: string; depth: number | null; split: boolean }> = [];
    if (order.targetLevel === 1) {
      const preview = previewFirstPurchase(buyer.id, allUsers as any);
      dueItems = preview.items
        .filter((item: any) => item.status === 'preview_due' && item.recipientUserNo && Number(item.amount) > 0)
        .map((item: any) => ({ key: item.key, amount: this.amountText(Number(item.amount)), recipientUserNo: item.recipientUserNo, depth: item.recipientDepth ?? item.minDepth ?? null, split: false }));
    } else {
      const preview = previewUpgradeAllocation(buyer.id, order.targetLevel, allUsers as any);
      for (const item of preview.items as any[]) {
        if (item.status !== 'preview_due') continue;
        // 上2大头独拿；上3及以上小头由与上2同等级的人按人数均分，每人一笔独立账本
        if (Array.isArray(item.splitRecipients) && item.splitRecipients.length) {
          for (const share of item.splitRecipients) {
            dueItems.push({ key: item.key, amount: String(share.amount), recipientUserNo: share.userNo, depth: share.depth ?? null, split: item.splitRecipients.length > 1 });
          }
          continue;
        }
        if (item.recipientUserNo && Number(item.amount) > 0) {
          dueItems.push({ key: item.key, amount: this.amountText(Number(item.amount)), recipientUserNo: item.recipientUserNo, depth: item.recipientDepth ?? item.minDepth ?? null, split: false });
        }
      }
    }

    const ledgerRepo = manager.getRepository(EarningsLedgerEntry);
    const accountRepo = manager.getRepository(EarningsAccount);
    for (const item of dueItems) {
      const recipient = allUsers.find((user) => user.userNo === item.recipientUserNo);
      if (!recipient) continue;
      // 均分给多人时幂等键带上领取人，避免同一条规则的第二个人被当成重复跳过
      const idempotencyKey = `order-allocation:${order.id}:${item.key}${item.split ? `:${item.recipientUserNo}` : ''}`;
      const exists = await ledgerRepo.findOne({ where: { idempotencyKey } });
      if (exists) continue;
      const amount = item.amount;
      await ledgerRepo.save(ledgerRepo.create({
        userId: recipient.id,
        sourceUserId: buyer.id,
        sourceOrderId: order.id,
        batchId: null,
        depth: item.depth,
        amount,
        entryType: order.targetLevel === 1 ? 'earning_first_purchase' : 'earning_upgrade_bonus',
        status: 'available',
        ruleVersion: 1,
        idempotencyKey,
      }));
      let account = await accountRepo.createQueryBuilder('a').setLock('pessimistic_write').where('a.userId = :userId', { userId: recipient.id }).getOne();
      if (!account) {
        account = await accountRepo.save(accountRepo.create({ userId: recipient.id, pendingAmount: '0', availableAmount: '0', reviewAmount: '0', withdrawnAmount: '0' }));
      }
      account.availableAmount = this.amountText((Number(account.availableAmount) || 0) + Number(item.amount));
      await accountRepo.save(account);
    }
    order.allocationFinalized = true;
    await manager.getRepository(PurchaseOrder).save(order);
  }

  /** 补记历史成功订单的分润（仅处理尚未结算的订单；已结算订单不因后续升级而补发） */
  async backfillAllocationCredits() {
    const orders = await this.orders.find({ where: { status: 'success', allocationFinalized: false }, order: { createdAt: 'ASC' } });
    let creditedOrders = 0;
    for (const order of orders) {
      await this.users.manager.transaction(async (manager) => {
        await this.creditOrderAllocation(manager, order);
      });
      creditedOrders += 1;
    }
    const totalSuccess = await this.orders.count({ where: { status: 'success' } });
    return { successOrders: totalSuccess, processed: creditedOrders };
  }

  // 我的邀请关系：上级、A/B 位占用情况、我的邀请码
  async me(userId: string) {
    const me = await this.users.findOne({ where: { id: userId } });
    if (!me) throw new BadRequestException('user not found');

    const inviter = me.inviterId
      ? await this.users.findOne({ where: { id: me.inviterId } })
      : null;
    const slots = await this.users.find({ where: { inviterId: me.id } });
    const a = slots.find((s) => s.position === 'A');
    const b = slots.find((s) => s.position === 'B');
    // 创始人第 3 个及以后的直推（无 A/B 位置），按加入时间排序
    const extras = slots
      .filter((s) => s.position !== 'A' && s.position !== 'B')
      .sort((x, y) => new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime() || x.userNo.localeCompare(y.userNo));

    const brief = (u?: User | null) =>
      u
        ? { userNo: u.userNo, walletMasked: this.mask(u.walletAddress), createdAt: u.createdAt }
        : null;

    return {
      userNo: me.userNo,
      inviteCode: me.inviteCode,
      position: me.position,
      isFounder: !!me.isFounder,
      inviter: brief(inviter),
      slots: { A: brief(a), B: brief(b) },
      extras: extras.map((e) => brief(e)),
      directCount: slots.length,
    };
  }

  // 以某用户为根的二二社区树（默认根为第一个无邀请人的账户）
  // 按邀请码解析邀请人用户 ID（仅公开 userNo，供邀请落地页展示）
  async resolveInvite(code?: string): Promise<{ userNo: string | null }> {
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) return { userNo: null };
    const inviter = await this.users.findOne({ where: { inviteCode: normalized }, select: ['id', 'userNo'] });
    return { userNo: inviter?.userNo || null };
  }

  async tree(userId?: string) {
    const all = await this.users.find({
      select: ['id', 'userNo', 'walletAddress', 'placementParentId', 'placementPosition', 'level', 'isFounder', 'createdAt'],
    });

    // 按邀请人分组，一次查询在内存组装，避免 N+1
    const childrenMap = new Map<string, User[]>();
    for (const u of all) {
      if (!u.placementParentId) continue;
      const arr = childrenMap.get(u.placementParentId) || [];
      arr.push(u);
      childrenMap.set(u.placementParentId, arr);
    }

    const build = (u: User): TreeNode => {
      const kids = childrenMap.get(u.id) || [];
      const a = kids.find((k) => k.placementPosition === 'A');
      const b = kids.find((k) => k.placementPosition === 'B');
      // 创始人第 3 个及以后的直推（position 为 NULL），按加入时间排序，照常显示在树上
      const extra = kids
        .filter((k) => k.placementPosition !== 'A' && k.placementPosition !== 'B')
        .sort((x, y) => new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime() || x.userNo.localeCompare(y.userNo));
      return {
        id: u.id,
        userNo: u.userNo,
        walletMasked: this.mask(u.walletAddress),
        position: u.placementPosition,
        level: u.level,
        isFounder: !!u.isFounder,
        createdAt: u.createdAt,
        children: {
          A: a ? build(a) : null,
          B: b ? build(b) : null,
          extra: extra.map((k) => build(k)),
        },
      };
    };

    let root: User | undefined;
    if (userId) {
      root = all.find((u) => u.id === userId);
      if (!root) throw new BadRequestException('root user not found');
    } else {
      root = all.find((u) => !u.placementParentId);
      if (!root) throw new BadRequestException('no root user yet');
    }
    return build(root);
  }

  // 充值信息（只展示平台收款配置，不产生资金流、不自动入账）
  depositConfig() {
    const recipientAddress = this.config.get<string>('purchase.recipientAddress') || '';
    const tokenAddress = this.config.get<string>('purchase.usdtAddress') || '';
    if (!recipientAddress || !tokenAddress) throw new ServiceUnavailableException('BSC payment configuration is incomplete');
    return {
      chainId: this.config.get<number>('purchase.chainId') || 56,
      networkMode: this.config.get<string>('purchase.networkMode') || 'mainnet',
      tokenAddress,
      tokenDecimals: this.config.get<number>('purchase.usdtDecimals') || 18,
      recipientAddress,
      payoutAddress: this.config.get<string>('purchase.payoutAddress') || recipientAddress,
    };
  }

  // 社区统计：全部从数据库真实关系计算，层级 = 从根往下的深度
  async stats(userId?: string) {
    const all = await this.users.find({
      select: ['id', 'userNo', 'walletAddress', 'placementParentId', 'placementPosition', 'level', 'createdAt'],
    });
    const childrenMap = new Map<string, User[]>();
    for (const u of all) {
      if (!u.placementParentId) continue;
      const arr = childrenMap.get(u.placementParentId) || [];
      arr.push(u);
      childrenMap.set(u.placementParentId, arr);
    }

    let root: User | undefined;
    if (userId) {
      root = all.find((u) => u.id === userId);
    } else {
      root = all.find((u) => !u.placementParentId);
    }

    const levels: number[] = [];
    const tierCounts = [0, 0, 0, 0, 0, 0, 0];
    const seenWallets = new Set<string>();
    if (root) {
      // 用数组 + 下标做队列（不用 shift，避免人数多时 O(n²) 卡住事件循环）
      const queue: Array<{ id: string; depth: number }> = [{ id: root.id, depth: 0 }];
      for (let qi = 0; qi < queue.length; qi++) {
        const cur = queue[qi];
        const kids = childrenMap.get(cur.id);
        if (!kids) continue;
        for (const k of kids) {
          const d = cur.depth + 1;
          levels[d] = (levels[d] || 0) + 1;
          const walletKey = (k.walletAddress || '').toLowerCase();
          if (!seenWallets.has(walletKey)) {
            seenWallets.add(walletKey);
            if (k.level >= 1 && k.level <= 7) tierCounts[k.level - 1] += 1;
          }
          queue.push({ id: k.id, depth: d });
        }
      }
    }

    return {
      totalUsers: all.length,
      totalInTree: levels.reduce((a, b) => a + (b || 0), 0) + (root ? 1 : 0),
      root: root
        ? { userNo: root.userNo, walletMasked: this.mask(root.walletAddress) }
        : null,
      byLevel: levels.slice(1).map((count, i) => ({ level: i + 1, count: count || 0 })),
      byTier: tierCounts.map((count, i) => ({ level: i + 1, count })),
    };
  }

  async qualification(userId: string) {
    const all = await this.users.find({ select: ['id', 'placementParentId'] });
    const me = all.find((u) => u.id === userId);
    if (!me) throw new BadRequestException('user not found');
    const children = new Map<string, string[]>();
    for (const u of all) if (u.placementParentId) {
      const group = children.get(u.placementParentId) || [];
      group.push(u.id);
      children.set(u.placementParentId, group);
    }
    const queue: Array<{ id: string; depth: number }> = [{ id: userId, depth: 0 }];
    const byLevel: number[] = [];
    while (queue.length) {
      const current = queue.shift()!;
      for (const childId of children.get(current.id) || []) {
        const depth = current.depth + 1;
        byLevel[depth] = (byLevel[depth] || 0) + 1;
        queue.push({ id: childId, depth });
      }
    }
    const totalDownlines = byLevel.reduce((sum, count) => sum + count, 0);
    // 用户定稿规则：升级到 Vn 需要「自己 + 下面 N 层」累计人数达到 2^(N+1)-1。
    // V1 首购无门槛；买 V2 要自己+下面4层=31，买 V3 要自己+下面5层=63，以此类推到 V7=1023。
    // 判定按累计人数（不再逐层要求满员），layerRequirements 仅作展示。
    const levels = [
      { level: 1, price: 150, layers: 0, unlockLayers: 0 },
      { level: 2, price: 180, layers: 4, unlockLayers: 4 },
      { level: 3, price: 500, layers: 5, unlockLayers: 5 },
      { level: 4, price: 800, layers: 6, unlockLayers: 6 },
      { level: 5, price: 1160, layers: 7, unlockLayers: 7 },
      { level: 6, price: 1330, layers: 8, unlockLayers: 8 },
      { level: 7, price: 1660, layers: 9, unlockLayers: 9 },
    ].map((item) => {
      const n = item.unlockLayers; // 需要下面几层
      const layerRequirements = Array.from({ length: n }, (_, index) => ({
        depth: index + 1,
        required: 2 ** (index + 1),
        count: byLevel[index + 1] || 0,
      }));
      const required = n === 0 ? 0 : 2 ** (n + 1) - 1; // 含自己的目标总人数：V2=31 ... V7=1023
      const actual = 1 + layerRequirements.reduce((sum, layer) => sum + layer.count, 0); // 自己 + 下面 n 层实际人数
      const eligible = n === 0 || actual >= required;
      return { ...item, required, unlockRequired: required, progress: Math.min(actual, required), eligible, layerRequirements };
    });
    return { totalDownlines, byDepth: byLevel.slice(1).map((count, i) => ({ depth: i + 1, count: count || 0 })), levels };
  }

  async createPurchaseOrder(userId: string, targetLevel: number) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new BadRequestException('user not found');
    if (!Number.isInteger(targetLevel) || targetLevel < 1 || targetLevel > 7) throw new BadRequestException('invalid target level');
    if (targetLevel <= user.level) throw new BadRequestException('该等级已点亮，不能重复购买');
    if (targetLevel !== user.level + 1) throw new BadRequestException('purchase levels must be sequential');
    const qualification = await this.qualification(userId);
    const level = qualification.levels[targetLevel - 1];
    if (!level?.eligible) throw new BadRequestException('team qualification not met');

    const recipientRaw = this.config.get<string>('purchase.recipientAddress') || '';
    const tokenRaw = this.config.get<string>('purchase.usdtAddress') || '';
    if (!recipientRaw || !tokenRaw) throw new ServiceUnavailableException('BSC payment configuration is incomplete');
    let recipientAddress: string;
    let tokenAddress: string;
    try { recipientAddress = getAddress(recipientRaw); tokenAddress = getAddress(tokenRaw); }
    catch { throw new ServiceUnavailableException('BSC payment configuration is invalid'); }
    const chainId = this.config.get<number>('purchase.chainId') || 56;
    const networkMode = this.config.get<string>('purchase.networkMode') || 'mainnet';
    if (!['mainnet', 'testnet'].includes(networkMode) || (networkMode === 'testnet' && chainId !== 97) || (networkMode === 'mainnet' && chainId !== 56)) {
      throw new ServiceUnavailableException('configured BSC network mode and chain ID do not match');
    }
    const order = await this.users.manager.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const orderRepo = manager.getRepository(PurchaseOrder);
      const lockedUser = await userRepo.createQueryBuilder('u').setLock('pessimistic_write').where('u.id = :id', { id: userId }).getOne();
      if (!lockedUser) throw new BadRequestException('user not found');
      if (lockedUser.level >= targetLevel) throw new ConflictException('该等级已点亮，不能重复购买');
      if (lockedUser.level + 1 !== targetLevel) throw new ConflictException('user level changed; refresh and try again');
      const pending = await orderRepo.createQueryBuilder('o').where('o.userId = :userId', { userId }).andWhere('o.status IN (:...statuses)', { statuses: ['pending', 'confirming'] }).orderBy('o.createdAt', 'DESC').getOne();
      if (pending && pending.targetLevel <= lockedUser.level) {
        // 旧待支付订单对应的等级已经拥有：自动作废，避免卡住下一等级购买
        pending.status = 'expired';
        await orderRepo.save(pending);
      } else if (pending?.status === 'pending' && pending.expiresAt.getTime() <= Date.now()) {
        pending.status = 'expired';
        await orderRepo.save(pending);
      } else if (pending) throw new ConflictException('user already has a pending purchase order');
      const created = orderRepo.create({
        orderNo: 'ART' + Date.now().toString(36).toUpperCase() + randomBytes(4).toString('hex').toUpperCase(),
        userId, targetLevel, amount: String(level.price), chainId, tokenAddress, recipientAddress,
        payerAddress: getAddress(lockedUser.walletAddress), transactionHash: null, status: 'pending',
        expiresAt: new Date(Date.now() + (this.config.get<number>('purchase.orderTtlMinutes') || 30) * 60_000),
      });
      return orderRepo.save(created);
    });
    return { orderNo: order.orderNo, level: targetLevel, amount: order.amount, chainId, tokenAddress, tokenDecimals: this.config.get<number>('purchase.usdtDecimals') || 18, recipientAddress: order.recipientAddress, payerAddress: order.payerAddress, expiresAt: order.expiresAt, status: order.status };
  }

  async submitPurchaseTransaction(userId: string, orderNo: string, transactionHash: string) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) throw new BadRequestException('invalid transaction hash');
    const order = await this.orders.findOne({ where: { orderNo, userId } });
    if (!order) throw new BadRequestException('purchase order not found');
    if (order.status === 'success') return this.orderSummary(order);
    if (order.status === 'expired' || (order.status === 'pending' && order.expiresAt.getTime() <= Date.now())) {
      order.status = 'expired';
      await this.orders.save(order);
      throw new BadRequestException('purchase order expired');
    }
    if (order.transactionHash && order.transactionHash.toLowerCase() !== transactionHash.toLowerCase()) {
      throw new ConflictException('order already has a transaction');
    }
    const reused = await this.orders.findOne({ where: { transactionHash } });
    if (reused && reused.id !== order.id) throw new ConflictException('transaction already used by another order');

    const rpcUrl = this.config.get<string>('purchase.rpcUrl') || '';
    if (!rpcUrl) throw new ServiceUnavailableException('BSC RPC is not configured');
    const provider = new JsonRpcProvider(rpcUrl);
    const network = await provider.getNetwork();
    if (Number(network.chainId) !== order.chainId) throw new ServiceUnavailableException('configured RPC is on the wrong chain');
    const tx = await provider.getTransaction(transactionHash);
    const receipt = await provider.getTransactionReceipt(transactionHash);
    if (!tx || !receipt) throw new BadRequestException('transaction not found yet');
    if (receipt.status !== 1) throw new BadRequestException('transaction failed on chain');
    if (!tx.to || getAddress(tx.to) !== getAddress(order.tokenAddress)) throw new BadRequestException('transaction is not a USDT transfer');

    const transferInterface = new Interface(['event Transfer(address indexed from, address indexed to, uint256 value)']);
    const transferTopic = transferInterface.getEvent('Transfer')!.topicHash;
    const expectedAmount = parseUnits(order.amount, this.config.get<number>('purchase.usdtDecimals') || 18);
    const transferredAmount = receipt.logs.reduce<bigint>((total, log) => {
      if (getAddress(log.address) !== getAddress(order.tokenAddress) || log.topics[0] !== transferTopic) return total;
      try {
        const parsed = transferInterface.parseLog({ topics: log.topics as string[], data: log.data });
        return !!parsed && getAddress(parsed.args.from) === getAddress(order.payerAddress) &&
          getAddress(parsed.args.to) === getAddress(order.recipientAddress) ? total + parsed.args.value : total;
      } catch { return total; }
    }, 0n);
    if (transferredAmount !== expectedAmount) throw new BadRequestException('exact USDT payment not found');

    const head = await provider.getBlockNumber();
    const needed = this.config.get<number>('purchase.confirmations') || 12;
    const confirmations = head - receipt.blockNumber + 1;
    order.transactionHash = transactionHash;
    order.status = 'confirming';
    await this.orders.save(order);
    if (confirmations < needed) return { orderNo, status: order.status, confirmations, requiredConfirmations: needed };

    await this.users.manager.transaction(async (manager) => {
      const orderRepo = manager.getRepository(PurchaseOrder);
      const userRepo = manager.getRepository(User);
      const lockedOrder = await orderRepo.createQueryBuilder('o').setLock('pessimistic_write').where('o.id = :id', { id: order.id }).getOne();
      if (!lockedOrder || lockedOrder.status === 'success') return;
      const user = await userRepo.createQueryBuilder('u').setLock('pessimistic_write').where('u.id = :id', { id: userId }).getOne();
      if (!user || user.level + 1 !== lockedOrder.targetLevel) throw new ConflictException('user level changed while payment was confirming');
      user.level = lockedOrder.targetLevel;
      lockedOrder.status = 'success';
      lockedOrder.transactionHash = transactionHash;
      await userRepo.save(user);
      await orderRepo.save(lockedOrder);
      await this.creditOrderAllocation(manager, lockedOrder);
    });
    const refreshed = await this.orders.findOne({ where: { id: order.id } });
    return refreshed ? this.orderSummary(refreshed) : { orderNo, status: 'success', level: order.targetLevel };
  }

  private orderSummary(order: PurchaseOrder) {
    return { orderNo: order.orderNo, level: order.targetLevel, amount: order.amount, chainId: order.chainId, tokenAddress: order.tokenAddress, tokenDecimals: this.config.get<number>('purchase.usdtDecimals') || 18, recipientAddress: order.recipientAddress, payerAddress: order.payerAddress, transactionHash: order.transactionHash, expiresAt: order.expiresAt, status: order.status };
  }

  async latestPurchaseOrder(userId: string) {
    const order = await this.orders.findOne({ where: { userId }, order: { createdAt: 'DESC' } });
    if (!order) return null;
    if (order.status === 'confirming' && order.transactionHash) {
      try { return await this.submitPurchaseTransaction(userId, order.orderNo, order.transactionHash); }
      catch { /* return the last stored state if the chain RPC is temporarily unavailable */ }
    }
    if (order.status === 'pending' && order.expiresAt.getTime() <= Date.now()) {
      order.status = 'expired';
      await this.orders.save(order);
    }
    return this.orderSummary(order);
  }

  async purchaseOrderHistory(userId: string) {
    const orders = await this.orders.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 50 });
    return orders.map((order) => this.orderSummary(order));
  }

  async adminOverview() {
    const users = await this.users.find({ select: ['id', 'level', 'isFounder'] });
    const counts = new Map<number, number>();
    for (const user of users) counts.set(user.level, (counts.get(user.level) || 0) + 1);
    const orders = await this.orders.find({ select: ['id', 'amount', 'status'] });
    const orderStatus = new Map<string, number>();
    let successVolume = 0;
    for (const order of orders) {
      orderStatus.set(order.status, (orderStatus.get(order.status) || 0) + 1);
      if (order.status === 'success') successVolume += Number(order.amount) || 0;
    }
    return {
      totalUsers: users.length,
      founders: users.filter((user) => user.isFounder).length,
      byLevel: Array.from(counts.entries()).sort((a, b) => a[0] - b[0]).map(([level, count]) => ({ level, count })),
      orders: {
        total: orders.length,
        success: orderStatus.get('success') || 0,
        pending: orderStatus.get('pending') || 0,
        confirming: orderStatus.get('confirming') || 0,
        expired: orderStatus.get('expired') || 0,
        successVolume: successVolume.toFixed(2),
      },
    };
  }

  async adminSearch(userNo?: string) {
    const users = await this.users.find({
      where: userNo ? { userNo } : {},
      select: ['id', 'userNo', 'walletAddress', 'inviterId', 'position', 'placementParentId', 'placementPosition', 'isFounder', 'level', 'createdAt'],
      order: { userNo: 'ASC' },
      take: 100,
    });
    const ids = users.map((u) => u.id);
    const searchedQualification = userNo && users[0] ? await this.qualification(users[0].id) : null;
    const allChildren = ids.length ? await this.users.find({
      where: ids.map((id) => ({ inviterId: id })),
      select: ['id', 'userNo', 'walletAddress', 'inviterId', 'position', 'createdAt'],
      order: { createdAt: 'ASC' },
    }) : [];
    const allPlacementChildren = ids.length ? await this.users.find({
      where: ids.map((id) => ({ placementParentId: id })),
      select: ['id', 'userNo', 'walletAddress', 'placementParentId', 'placementPosition', 'createdAt'],
      order: { createdAt: 'ASC' },
    }) : [];
    const byParent = new Map<string, User[]>();
    for (const child of allChildren) {
      const list = byParent.get(child.inviterId!) || [];
      list.push(child);
      byParent.set(child.inviterId!, list);
    }
    const placementsByParent = new Map<string, User[]>();
    for (const child of allPlacementChildren) {
      const list = placementsByParent.get(child.placementParentId!) || [];
      list.push(child);
      placementsByParent.set(child.placementParentId!, list);
    }
    const result = [];
    for (const u of users) {
      const inviter = u.inviterId ? await this.users.findOne({ where: { id: u.inviterId }, select: ['id', 'userNo'] }) : null;
      const placementParent = u.placementParentId ? await this.users.findOne({ where: { id: u.placementParentId }, select: ['id', 'userNo'] }) : null;
      result.push({
        userNo: u.userNo, level: u.level, qualification: u.id === users[0]?.id ? searchedQualification : undefined, walletMasked: this.mask(u.walletAddress), isFounder: u.isFounder, createdAt: u.createdAt,
        inviter: inviter ? { userNo: inviter.userNo } : null, referralPosition: u.position,
        placementParent: placementParent ? { userNo: placementParent.userNo } : null, placementPosition: u.placementPosition,
        children: (byParent.get(u.id) || []).map((c) => ({ userNo: c.userNo, position: c.position, walletMasked: this.mask(c.walletAddress), createdAt: c.createdAt })),
        placementChildren: (placementsByParent.get(u.id) || []).map((c) => ({ userNo: c.userNo, position: c.placementPosition, walletMasked: this.mask(c.walletAddress), createdAt: c.createdAt })),
      });
    }
    return result;
  }

  async assertAdmin(userId: string) {
    const user = await this.users.findOne({ where: { id: userId }, select: ['id', 'walletAddress'] });
    const allowed = this.config.get<string[]>('admin.walletAddresses') || [];
    if (!user || !allowed.includes(user.walletAddress.toLowerCase())) throw new ForbiddenException('admin only');
    return { isAdmin: true, userNo: (await this.users.findOne({ where: { id: userId }, select: ['userNo'] }))?.userNo };
  }

  async adminOrders(userNo?: string, transactionHash?: string) {
    const qb = this.orders.createQueryBuilder('o').leftJoin(User, 'u', 'u.id = o.userId')
      .select(['o.orderNo AS "orderNo"', 'o.targetLevel AS "targetLevel"', 'o.amount AS amount', 'o.chainId AS "chainId"', 'o.status AS status', 'o.transactionHash AS "transactionHash"', 'o.createdAt AS "createdAt"', 'o.expiresAt AS "expiresAt"', 'u.userNo AS "userNo"'])
      .orderBy('o.createdAt', 'DESC').limit(200);
    if (userNo) qb.where('u.userNo = :userNo', { userNo });
    if (transactionHash) qb.andWhere('o.transactionHash = :transactionHash', { transactionHash });
    return qb.getRawMany();
  }
}
