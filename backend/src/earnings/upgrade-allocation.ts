export type UpgradeRuleItem = {
  key: string;
  label: string;
  amount: number;
  recipient: 'direct' | 'ancestor_condition';
  /** true = 只认安置链精确第 minDepth 层那一位（上2大头），且其等级必须严格高于买家目标等级 */
  exactDepth?: boolean;
  /** true = 从上3起找与上2等级完全相同的人平分（小头） */
  matchUp2Level?: boolean;
  minDepth?: number;
  requiredLevel?: number;
};

/**
 * 升级分润最终口径（负责人 2026-12-23 拍板，V1→V2 至 V6→V7 六级；V7 除外：V6→V7 无等级高于 V7 的上2，大头留池）：
 *  1. 直推（安置链上1）先固定扣一份：V2 为 40U，其余五级均为 90U，不看等级；
 *  2. 上2（直推的上一层）直接独拿每级最大的那笔大头，前提是上2等级严格高于买家本次升级的目标等级（V下家 < V上2）；
 *     没有上2或上2等级不够，则该笔大头留池；
 *  3. 剩下的小头从上3起往上找，只有跟上2等级完全相同的人才参与平分（按人数均分）；
 *     一位都没有则该笔留池；
 *  4. 每级各项之和严格等于该级升级费。
 */
export const UPGRADE_ALLOCATION_RULES: Record<number, { fromLevel: number; fee: number; items: UpgradeRuleItem[] }> = {
  2: { fromLevel: 1, fee: 180, items: [
    { key: 'direct', label: '直推奖励（上1）', amount: 40, recipient: 'direct' },
    { key: 'up2_major', label: '上2大头', amount: 100, recipient: 'ancestor_condition', minDepth: 2, exactDepth: true },
    { key: 'up3_minor', label: '上3及以上同等级平分', amount: 40, recipient: 'ancestor_condition', minDepth: 3, matchUp2Level: true },
  ] },
  3: { fromLevel: 2, fee: 500, items: [
    { key: 'direct', label: '直推奖励（上1）', amount: 90, recipient: 'direct' },
    { key: 'up2_major', label: '上2大头', amount: 230, recipient: 'ancestor_condition', minDepth: 2, exactDepth: true },
    { key: 'up3_minor', label: '上3及以上同等级平分', amount: 180, recipient: 'ancestor_condition', minDepth: 3, matchUp2Level: true },
  ] },
  4: { fromLevel: 3, fee: 800, items: [
    { key: 'direct', label: '直推奖励（上1）', amount: 90, recipient: 'direct' },
    { key: 'up2_major', label: '上2大头', amount: 620, recipient: 'ancestor_condition', minDepth: 2, exactDepth: true },
    { key: 'up3_minor', label: '上3及以上同等级平分', amount: 90, recipient: 'ancestor_condition', minDepth: 3, matchUp2Level: true },
  ] },
  5: { fromLevel: 4, fee: 1160, items: [
    { key: 'direct', label: '直推奖励（上1）', amount: 90, recipient: 'direct' },
    { key: 'up2_major', label: '上2大头', amount: 980, recipient: 'ancestor_condition', minDepth: 2, exactDepth: true },
    { key: 'up3_minor', label: '上3及以上同等级平分', amount: 90, recipient: 'ancestor_condition', minDepth: 3, matchUp2Level: true },
  ] },
  6: { fromLevel: 5, fee: 1330, items: [
    { key: 'direct', label: '直推奖励（上1）', amount: 90, recipient: 'direct' },
    { key: 'up2_major', label: '上2大头', amount: 1150, recipient: 'ancestor_condition', minDepth: 2, exactDepth: true },
    { key: 'up3_minor', label: '上3及以上同等级平分', amount: 90, recipient: 'ancestor_condition', minDepth: 3, matchUp2Level: true },
  ] },
  7: { fromLevel: 6, fee: 1660, items: [
    { key: 'direct', label: '直推奖励（上1）', amount: 90, recipient: 'direct' },
    { key: 'up2_major', label: '上2大头', amount: 1480, recipient: 'ancestor_condition', minDepth: 2, exactDepth: true },
    { key: 'up3_minor', label: '上3及以上同等级平分', amount: 90, recipient: 'ancestor_condition', minDepth: 3, matchUp2Level: true },
  ] },
};

export const PPT_LEVEL_COUNTS = [
  { level: 1, displayCount: 2, communityPositions: 30, sourceText: '2人；30个点位布满' },
  { level: 2, displayCount: 30, communityPositions: null, sourceText: '30人；完成V2收益' },
  { level: 3, displayCount: 64, communityPositions: null, sourceText: '64人；完成V3收益' },
  { level: 4, displayCount: 128, communityPositions: null, sourceText: '128人；完成V4收益' },
  { level: 5, displayCount: 256, communityPositions: null, sourceText: '256人；完成V5收益' },
  { level: 6, displayCount: 512, communityPositions: null, sourceText: '512人；完成V6收益' },
  { level: 7, displayCount: 1024, communityPositions: null, sourceText: '1024人；完成V7收益' },
];

/**
 * 首购分配最终口径（负责人 2026-12-22 拍板，替代原 PPT「最近上4以上的V2」）：
 *  1. 关系链统一用社区安置关系（placement），不用推荐关系；
 *  2. 上1=50U、上2=17U、上3=17U、上4=33U，按相对层数位置给，不看等级；
 *  3. 从上5起每深一层固定 5U（原33U会超支，经11层满员测算降为5U才够分），按等级解锁深度：
 *     上5需≥V2、上6需≥V3、上7需≥V4、上8需≥V5、上9需≥V6、上10需≥V7；
 *  4. V7 特殊：不限深度，名下每个新人（每一期）都吃 5U；
 *  5. 等级不够/该层无人 => 该笔留池；若单笔各应发项合计超过 150U，
 *     超出部分记为 poolSubsidy（由累计池子贴补），不做截断，让账目透明；
 *  6. 升级分配仍沿用 PPT 6 笔规则，负责人废弃的 1/2/5/10 额外奖励不实现。
 *
 * 安全边界：本模块永远只产出预览，不写账本、不转账、不生成可提现余额。
 * 即便判定了 recipientUserNo，也只是“应发预览”，actualAmount 恒为 0，
 * realSettlementEnabled 恒为 false。真正入账必须人工确认。
 */

export type FirstPurchasePreviewUser = { id: string; userNo: string; level: number; placementParentId: string | null };

/** 从上5起每深一层的固定金额：11层满员测算后定为5U，保证单笔150U够分、不留缺口 */
export const FIRST_PURCHASE_DEEP_AMOUNT = 5;

/** 从上5起，每一层 5U 所需的等级门槛（等级达到或超过即符合；V7 不限深度） */
export const FIRST_PURCHASE_DEPTH_LEVELS = [
  { depth: 5, requiredLevel: 2 },
  { depth: 6, requiredLevel: 3 },
  { depth: 7, requiredLevel: 4 },
  { depth: 8, requiredLevel: 5 },
  { depth: 9, requiredLevel: 6 },
  { depth: 10, requiredLevel: 7 },
];

const FIRST_PURCHASE_BASE = [
  { key: 'depth1', label: '上1', amount: 50, minDepth: 1 },
  { key: 'depth2', label: '上2', amount: 17, minDepth: 2 },
  { key: 'depth3', label: '上3', amount: 17, minDepth: 3 },
  { key: 'depth4', label: '上4', amount: 33, minDepth: 4 },
];

type FirstPurchaseItem = {
  key: string; label: string; amount: number; expectedAmount: number;
  recipientUserNo: string | null; candidateUserNos: string[]; recipientDepth?: number;
  status: 'preview_due' | 'unallocated'; note: string;
  actualAmount: number; unallocatedAmount: number; pool: string;
  requiredLevel?: number; minDepth?: number;
};

function makeFirstPurchaseItem(
  key: string, label: string, amount: number, note: string,
  win?: { user: FirstPurchasePreviewUser; depth: number }, extra: Partial<FirstPurchaseItem> = {},
): FirstPurchaseItem {
  return {
    key, label, amount, expectedAmount: amount,
    recipientUserNo: win ? win.user.userNo : null,
    candidateUserNos: win ? [win.user.userNo] : [],
    recipientDepth: win ? win.depth : undefined,
    status: win ? 'preview_due' : 'unallocated',
    note, actualAmount: 0, unallocatedAmount: amount, pool: 'project_unified_fund', ...extra,
  };
}

/** V1 首购 150U 预览。传入 buyerId+users 时按最终口径逐层判定；不传则给出未分配模板（向后兼容）。 */
export function previewFirstPurchase(buyerId?: string, users?: FirstPurchasePreviewUser[]) {
  const templateItems: FirstPurchaseItem[] = [
    ...FIRST_PURCHASE_BASE.map((b) => makeFirstPurchaseItem(b.key, b.label, b.amount, '未提供购买者上下文，金额留池。', undefined, { minDepth: b.minDepth })),
    ...FIRST_PURCHASE_DEPTH_LEVELS.map((d) => makeFirstPurchaseItem(
      `depth${d.depth}`, `上${d.depth}（需≥V${d.requiredLevel}）`, FIRST_PURCHASE_DEEP_AMOUNT,
      '未提供购买者上下文，金额留池。', undefined, { minDepth: d.depth, requiredLevel: d.requiredLevel },
    )),
  ];
  if (!buyerId || !users) {
    return { mode: 'simulation_only', fee: 150, items: templateItems, dueTotal: 0, poolTotal: 150,
      poolSubsidy: 0, overFee: false, allocatedTotal: 0, unallocatedTotal: 150,
      projectPoolAmount: 150, totalMatchesFee: true, realSettlementEnabled: false };
  }

  const byId = new Map(users.map((u) => [u.id, u]));
  const buyer = byId.get(buyerId);
  if (!buyer) throw new Error('invalid first purchase preview request');
  const ancestors: Array<{ user: FirstPurchasePreviewUser; depth: number }> = [];
  let parentId = buyer.placementParentId;
  let distance = 1;
  const seen = new Set([buyerId]);
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId); if (!parent) break;
    ancestors.push({ user: parent, depth: distance++ }); parentId = parent.placementParentId;
  }
  const atDepth = (depth: number) => ancestors.find((a) => a.depth === depth);

  // 前四块：只认相对位置，不看等级
  const items: FirstPurchaseItem[] = FIRST_PURCHASE_BASE.map((b) => {
    const win = atDepth(b.minDepth);
    return makeFirstPurchaseItem(
      b.key, b.label, b.amount,
      win ? `安置链第${b.minDepth}层，明确唯一（应发预览，未入账）。` : `安置链第${b.minDepth}层无人，金额留池，待后续符合条件者。`,
      win, { minDepth: b.minDepth },
    );
  });

  // 从上5起：等级解锁深度，每层固定 5U；V7 不限深度
  for (const d of FIRST_PURCHASE_DEPTH_LEVELS) {
    const win = atDepth(d.depth);
    const label = `上${d.depth}（需≥V${d.requiredLevel}）`;
    const ok = !!win && (win.user.level >= d.requiredLevel || win.user.level === 7);
    items.push(makeFirstPurchaseItem(
      `depth${d.depth}`, label, FIRST_PURCHASE_DEEP_AMOUNT,
      !win ? `安置链第${d.depth}层无人，金额留池，待后续符合条件者。`
        : ok ? `第${d.depth}层为V${win.user.level}，达到V${d.requiredLevel}门槛，应发${FIRST_PURCHASE_DEEP_AMOUNT}U（预览，未入账）。`
          : `第${d.depth}层为V${win.user.level}，未达到V${d.requiredLevel}门槛，金额留池。`,
      ok ? win : undefined, { minDepth: d.depth, requiredLevel: d.requiredLevel },
    ));
  }
  // V7 通吃：超过上10的更深层，只要该层是 V7，照样吃 5U
  for (const a of ancestors.filter((x) => x.depth >= 11 && x.user.level === 7)) {
    items.push(makeFirstPurchaseItem(
      `v7_depth${a.depth}`, `上${a.depth}（V7通吃）`, FIRST_PURCHASE_DEEP_AMOUNT,
      `V7不限深度，第${a.depth}层应发${FIRST_PURCHASE_DEEP_AMOUNT}U（预览，未入账）。`, a, { minDepth: a.depth, requiredLevel: 7 },
    ));
  }

  const dueTotal = items.filter((i) => i.status === 'preview_due').reduce((s, i) => s + i.amount, 0);
  const poolTotal = 150 - dueTotal;
  const poolSubsidy = Math.max(0, dueTotal - 150);
  return {
    mode: 'simulation_only', fee: 150, items, dueTotal, poolTotal, poolSubsidy, overFee: dueTotal > 150,
    allocatedTotal: 0, unallocatedTotal: 150, projectPoolAmount: Math.max(0, poolTotal),
    totalMatchesFee: dueTotal + poolTotal === 150, realSettlementEnabled: false,
  };
}

export function previewGratitudeAward(dailyEarnings: string) {
  if (!/^\d+(\.\d{1,8})?$/.test(dailyEarnings)) throw new Error('invalid daily earnings');
  const amount = Number(dailyEarnings) * 0.1;
  return { mode: 'simulation_only', dailyEarnings, rate: '10%', gratitudeAmount: amount.toFixed(8).replace(/0+$/, '').replace(/\.$/, ''), credited: false, note: 'PPT展示规则模拟；不会入账或形成可提现余额。' };
}

/** 升级分润上3及以上同等级候选人的平分精度（1e-8） */
export const UPGRADE_SPLIT_SCALE = 100_000_000n;

/**
 * 把一笔升级分润按符合条件的候选人数均分：
 *  - 仅 1 位候选人：全额归他；
 *  - 多位候选人：按人数均分，精确到 1e-8，除不尽的零头（最多 n-1 个最小单位）
 *    依次补给排在前面的几位，保证各份相加严格等于原金额。
 */
function splitUpgradeAmount(amount: number, candidates: Array<{ user: UpgradePreviewUser; depth: number }>) {
  const SCALE = UPGRADE_SPLIT_SCALE;
  const units = BigInt(Math.round(amount * 100_000_000));
  const fmt = (share: bigint) => {
    const whole = share / SCALE;
    const fraction = (share % SCALE).toString().padStart(8, '0').replace(/0+$/, '');
    return fraction ? `${whole}.${fraction}` : whole.toString();
  };
  const count = BigInt(candidates.length);
  const base = units / count;
  const remainder = units % count;
  return candidates.map((candidate, index) => ({
    userNo: candidate.user.userNo,
    depth: candidate.depth,
    amount: fmt(base + (BigInt(index) < remainder ? 1n : 0n)),
  }));
}

export type UpgradePreviewUser = { id: string; userNo: string; level: number; inviterId: string | null; placementParentId: string | null };

export function previewUpgradeAllocation(upgradeeId: string, targetLevel: number, users: UpgradePreviewUser[]) {
  const rule = UPGRADE_ALLOCATION_RULES[targetLevel];
  const upgradee = users.find((u) => u.id === upgradeeId);
  if (!rule || !upgradee) throw new Error('invalid upgrade preview request');
  const byId = new Map(users.map((u) => [u.id, u]));

  // 安置链祖先：distance 从 1 开始，第1项即直接安置上级（直推）。
  const ancestors: Array<{ user: UpgradePreviewUser; depth: number }> = [];
  let parentId = upgradee.placementParentId;
  let distance = 1;
  const seen = new Set([upgradeeId]);
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId); if (!parent) break;
    ancestors.push({ user: parent, depth: distance++ }); parentId = parent.placementParentId;
  }

  // 下级数量：仅用于资格展示，不参与领取人判定。
  const children = new Map<string, UpgradePreviewUser[]>();
  for (const user of users) if (user.placementParentId) {
    const bucket = children.get(user.placementParentId) || [];
    bucket.push(user); children.set(user.placementParentId, bucket);
  }
  const levels: number[] = [];
  const queue: Array<{ id: string; depth: number }> = [{ id: upgradeeId, depth: 0 }];
  while (queue.length) {
    const current = queue.shift()!;
    for (const child of children.get(current.id) || []) {
      levels[current.depth + 1] = (levels[current.depth + 1] || 0) + 1;
      queue.push({ id: child.id, depth: current.depth + 1 });
    }
  }
  const qualification = { pptLevelCount: PPT_LEVEL_COUNTS[targetLevel - 1], actualDownlines: levels.slice(1).reduce((sum, count) => sum + (count || 0), 0), status: 'unverified', note: 'PPT等级人数、社区树点位数量与实际升级资格的对应条件未明确；此预览不推导资格结论。' };

  const items = rule.items.map((item) => {
    if (item.recipient === 'direct') {
      const first = ancestors.find((a) => a.depth === 1);
      if (!first) return { ...item, recipientUserNo: null, candidateUserNos: [] as string[], recipientDepth: undefined as number | undefined,
        status: 'unallocated', note: '没有安置上级（直推），金额留池，待后续符合条件者。', pool: 'project_unified_fund' };
      return { ...item, recipientUserNo: first.user.userNo, candidateUserNos: [first.user.userNo], recipientDepth: 1,
        status: 'preview_due', note: '安置链第1层（直推），明确唯一（应发预览，未入账）。', pool: 'project_unified_fund' };
    }
    // ancestor_condition：按负责人 2026-12-23 定稿，分两类
    const up2 = ancestors.find((a) => a.depth === 2);
    let eligible: Array<{ user: UpgradePreviewUser; depth: number }>;
    let emptyNote: string;
    if (item.exactDepth) {
      // 上2大头：精确第2层那一位，且其等级必须严格高于买家本次升级目标等级
      eligible = ancestors.filter((a) => a.depth === item.minDepth && a.user.level > targetLevel);
      emptyNote = up2
        ? `上2（${up2.user.userNo}）为V${up2.user.level}，未高于本次升级目标V${targetLevel}，大头留池。`
        : `安置链没有第${item.minDepth}层上级，金额留池，待后续符合条件者。`;
    } else {
      // 上3及以上小头：只找与上2等级完全相同的人平分；上2不存在则无人符合
      eligible = item.matchUp2Level && up2
        ? ancestors.filter((a) => a.depth >= item.minDepth! && a.user.level === up2.user.level)
        : [];
      emptyNote = `第${item.minDepth}层及以上没有与上2（V${up2?.user.level ?? '—'}）同等级的上级，金额留池，待后续符合条件者。`;
    }
    if (!eligible.length) return { ...item, recipientUserNo: null, candidateUserNos: [] as string[], recipientDepth: undefined as number | undefined,
      splitRecipients: [] as Array<{ userNo: string; depth: number; amount: string }>,
      status: 'unallocated', note: emptyNote, pool: 'project_unified_fund' };
    const splitRecipients = splitUpgradeAmount(item.amount, eligible);
    const labelPrefix = item.exactDepth ? `第${item.minDepth}层上级` : `第${item.minDepth}层及以上与上2同为V${up2?.user.level}的${eligible.length}位上级`;
    return { ...item, recipientUserNo: eligible.length === 1 ? eligible[0].user.userNo : null,
      candidateUserNos: eligible.map((a) => a.user.userNo),
      recipientDepth: eligible.length === 1 ? eligible[0].depth : undefined,
      splitRecipients,
      status: 'preview_due',
      note: eligible.length === 1
        ? `${labelPrefix}（第${eligible[0].depth}层），全额独拿${splitRecipients[0].amount}U（应发预览，未入账）。`
        : `${labelPrefix}，${item.amount}U 按人数均分${splitRecipients.map((r) => `${r.userNo} ${r.amount}U`).join('、')}（应发预览，未入账）。`,
      pool: 'project_unified_fund' };
  });

  const records = items.map((item) => ({ ...item, expectedAmount: item.amount, actualAmount: 0, unallocatedAmount: item.amount }));
  const dueTotal = items.filter((i) => i.status === 'preview_due').reduce((s, i) => s + i.amount, 0);
  const poolTotal = rule.fee - dueTotal;
  const recipients = items.flatMap((x) => x.candidateUserNos || []);
  return {
    mode: 'simulation_only', targetLevel, fromLevel: rule.fromLevel, fee: rule.fee,
    qualification, items: records, dueTotal, poolTotal,
    allocatedTotal: 0, unallocatedTotal: rule.fee,
    totalMatchesFee: dueTotal + poolTotal === rule.fee,
    overlapUserNos: [...new Set(recipients.filter((id, i) => recipients.indexOf(id) !== i))],
    assumptions: [
      '按负责人最终口径：关系链统一用社区安置；直推=安置第1层，V2为40U，其余为90U，不看等级。',
      '上2（直推的上一层）等级须严格高于本次升级目标等级才能独拿最大那笔大头，否则大头留池；上3及以上小头只由与上2等级完全相同的人按人数均分；一位都没有则留池。',
      '本模块永远只产出预览：actualAmount 恒为 0，未写账本、未转账、未生成可提现余额。',
      '真正入账须人工逐笔确认；自动结算开关关闭。',
    ],
    realSettlementEnabled: false,
  };
}
