import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth, api } from '../auth';
import { shortAddr } from '../config';
import './admin.css';

type TabKey = 'overview' | 'members' | 'orders' | 'withdrawals' | 'fees' | 'preview' | 'rules';

const NAV: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'overview', label: '概览', hint: '社区与订单总览' },
  { key: 'members', label: '成员', hint: '成员、上级与安置关系' },
  { key: 'orders', label: '购买订单', hint: '链上购买订单记录' },
  { key: 'withdrawals', label: '提现审核', hint: '审核、核验付款' },
  { key: 'fees', label: '手续费收入', hint: '平台 5% 提现手续费' },
  { key: 'preview', label: '分配预览', hint: '只读模拟，不入账' },
  { key: 'rules', label: '规则与审计', hint: '规则存档、账户与日志' },
];

const fmtTime = (value?: string | Date) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', { hour12: false });
};

const shortHash = (value?: string | null) => {
  if (!value) return '—';
  return value.length > 18 ? value.slice(0, 10) + '…' + value.slice(-6) : value;
};

const levelText = (level?: number) => (typeof level === 'number' && level > 0 ? 'V' + level : 'V0');

const ORDER_STATUS: Record<string, string> = { pending: '待支付', confirming: '确认中', success: '已完成', expired: '已过期' };
const WITHDRAW_STATUS: Record<string, string> = { review: '待审核', approved: '已通过待付款', rejected: '已拒绝', paid: '已付款' };
const TONE: Record<string, string> = {
  review: 'warn', pending: 'warn', confirming: 'info', approved: 'info',
  success: 'ok', paid: 'ok', rejected: 'danger', expired: 'muted',
};

function Badge({ tone, children }: { tone?: string; children: React.ReactNode }) {
  return <span className={'adm-badge ' + (tone || 'muted')}>{children}</span>;
}

function StatCard({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className="adm-stat">
      <div className="adm-stat-label">{label}</div>
      <div className={'adm-stat-value ' + (tone || '')}>{value}</div>
      {sub ? <div className="adm-stat-sub">{sub}</div> : null}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="adm-empty">{text}</div>;
}

export default function AdminApp() {
  const auth = useAuth();
  const [adminMe, setAdminMe] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [tab, setTabState] = useState<TabKey>(() => {
    const segment = location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[1] as TabKey;
    return NAV.some((item) => item.key === segment) ? segment : 'overview';
  });
  const setTab = (next: TabKey) => {
    setTabState(next);
    try { history.replaceState(null, '', '#admin/' + next); } catch { /* ignore */ }
  };
  const [toast, setToast] = useState('');
  const flash = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  };

  const [overview, setOverview] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberSearched, setMemberSearched] = useState('');
  const [orders, setOrders] = useState<any[]>([]);
  const [orderQuery, setOrderQuery] = useState('');
  const [orderMode, setOrderMode] = useState<'userNo' | 'tx'>('userNo');
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [withdrawFilter, setWithdrawFilter] = useState('all');
  const [fees, setFees] = useState<any>(null);
  const [payoutHash, setPayoutHash] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<any[]>([]);
  const [ruleItems, setRuleItems] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [busyId, setBusyId] = useState('');
  const [upgradeUserNo, setUpgradeUserNo] = useState('');
  const [upgradeTarget, setUpgradeTarget] = useState('2');
  const [upgradePreview, setUpgradePreview] = useState<any>(null);
  const [firstPurchase, setFirstPurchase] = useState<any>(null);
  const [payoutAddress, setPayoutAddress] = useState('');

  const headers = useCallback(() => ({ Authorization: 'Bearer ' + (localStorage.getItem('artist_token') || '') }), []);

  useEffect(() => {
    api('/community/deposit-config').then((d: any) => setPayoutAddress(d?.payoutAddress || '')).catch(() => {});
  }, []);

  useEffect(() => {
    if (!auth.user) {
      setAdminMe(null);
      setChecking(false);
      return;
    }
    setChecking(true);
    api('/community/admin/me', { headers: headers() })
      .then(setAdminMe)
      .catch(() => setAdminMe(null))
      .finally(() => setChecking(false));
  }, [auth.user?.id, headers]);

  const loadOverview = useCallback(async () => {
    try { setOverview(await api('/community/admin/overview', { headers: headers() })); }
    catch (e: any) { flash(e?.message || '加载概览失败'); }
  }, [headers]);

  const loadMembers = useCallback(async (query?: string) => {
    const q = (query || '').trim();
    try {
      const data = await api('/community/admin/relations' + (q ? '?userNo=' + encodeURIComponent(q) : ''), { headers: headers() });
      setMembers(data);
      setMemberSearched(q);
    } catch (e: any) { flash(e?.message || '加载成员失败'); }
  }, [headers]);

  const loadOrders = useCallback(async (query?: string, mode: 'userNo' | 'tx' = 'userNo') => {
    const q = (query || '').trim();
    const qs = q ? (mode === 'tx' ? '?transactionHash=' : '?userNo=') + encodeURIComponent(q) : '';
    try { setOrders(await api('/community/admin/orders' + qs, { headers: headers() })); }
    catch (e: any) { flash(e?.message || '加载订单失败'); }
  }, [headers]);

  const loadWithdrawals = useCallback(async () => {
    try { setWithdrawals(await api('/earnings/admin/withdrawals', { headers: headers() })); }
    catch (e: any) { flash(e?.message || '加载提现失败'); }
  }, [headers]);

  const loadFees = useCallback(async () => {
    try { setFees(await api('/earnings/admin/fees', { headers: headers() })); }
    catch (e: any) { flash(e?.message || '加载手续费失败'); }
  }, [headers]);

  const loadRulesAndAudit = useCallback(async () => {
    try {
      const [r, items, accts, logs] = await Promise.all([
        api('/earnings/admin/rules', { headers: headers() }),
        api('/earnings/admin/rule-items', { headers: headers() }),
        api('/earnings/admin/accounts', { headers: headers() }),
        api('/earnings/admin/audit', { headers: headers() }),
      ]);
      setRules(r); setRuleItems(items); setAccounts(accts); setAudit(logs);
    } catch (e: any) { flash(e?.message || '加载规则与审计失败'); }
  }, [headers]);

  const loadFirstPurchase = useCallback(async () => {
    try { setFirstPurchase(await api('/earnings/admin/first-purchase/preview', { headers: headers() })); }
    catch (e: any) { flash(e?.message || '加载首购预览失败'); }
  }, [headers]);

  const refreshAll = useCallback(() => {
    loadOverview(); loadMembers(memberSearched); loadOrders(orderQuery, orderMode);
    loadWithdrawals(); loadFees(); loadRulesAndAudit(); loadFirstPurchase();
  }, [loadOverview, loadMembers, loadOrders, loadWithdrawals, loadFees, loadRulesAndAudit, loadFirstPurchase, memberSearched, orderQuery, orderMode]);

  useEffect(() => {
    if (adminMe) refreshAll();
  }, [adminMe, refreshAll]);

  const reviewWithdrawal = async (requestNo: string, approve: boolean) => {
    setBusyId(requestNo);
    try {
      await api('/earnings/admin/withdrawals/' + encodeURIComponent(requestNo) + '/review', {
        method: 'POST', headers: headers(), body: JSON.stringify({ approve }),
      });
      flash(approve ? '已通过审核，等待链上付款后核验' : '已拒绝，金额已全额退回用户可提现余额');
      await Promise.all([loadWithdrawals(), loadOverview(), loadRulesAndAudit()]);
    } catch (e: any) { flash(e?.message || '审核失败'); }
    finally { setBusyId(''); }
  };

  const recordPayment = async (requestNo: string) => {
    const hash = (payoutHash[requestNo] || '').trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) { flash('请输入正确的 BSC 交易哈希（0x + 64 位）'); return; }
    setBusyId(requestNo);
    try {
      await api('/earnings/admin/withdrawals/' + encodeURIComponent(requestNo) + '/payment', {
        method: 'POST', headers: headers(), body: JSON.stringify({ transactionHash: hash }),
      });
      flash('付款交易核验通过，已记账；5% 手续费已计入平台收入');
      await Promise.all([loadWithdrawals(), loadFees(), loadRulesAndAudit()]);
    } catch (e: any) { flash(e?.message || '付款核验失败'); }
    finally { setBusyId(''); }
  };

  const previewUpgrade = async () => {
    if (!upgradeUserNo.trim()) { flash('请输入用户编号'); return; }
    try {
      setUpgradePreview(await api('/earnings/admin/upgrade-allocation/preview', {
        method: 'POST', headers: headers(), body: JSON.stringify({ userNo: upgradeUserNo.trim(), targetLevel: Number(upgradeTarget) }),
      }));
    } catch (e: any) { flash(e?.message || '升级分配预览失败'); setUpgradePreview(null); }
  };

  const filteredWithdrawals = useMemo(
    () => (withdrawFilter === 'all' ? withdrawals : withdrawals.filter((item) => item.status === withdrawFilter)),
    [withdrawals, withdrawFilter],
  );

  const feeSummary = fees?.summary || { totalFee: '0', totalGross: '0', totalNet: '0', count: 0 };
  const pendingReview = withdrawals.filter((item) => item.status === 'review').length;
  const maxLevelCount = Math.max(1, ...(overview?.byLevel || []).map((row: any) => row.count));

  // ===== 未登录：管理员钱包签名登录 =====
  if (!auth.user) {
    return (
      <div className="admin-root admin-center">
        <div className="adm-login">
          <div className="adm-brand"><span className="adm-mark" /><div><b>ARTIST</b><small>管理后台</small></div></div>
          <h1>管理员登录</h1>
          <p>使用管理员白名单钱包连接并签名登录。签名不产生 Gas 费用，也不会触发任何转账。</p>
          <button className="adm-btn primary lg" onClick={() => auth.connect()} disabled={auth.connecting}>
            {auth.connecting ? '连接中…' : '连接钱包并签名登录'}
          </button>
          {auth.error && <div className="adm-error">{auth.error === 'no_wallet' ? '未检测到钱包。请在钱包 App 内置浏览器或已安装钱包插件的浏览器中打开本页面。' : auth.error}</div>}
          <a className="adm-link" href="#home">← 返回前台</a>
        </div>
        {toast ? <div className="adm-toast">{toast}</div> : null}
      </div>
    );
  }

  if (checking) {
    return <div className="admin-root admin-center"><div className="adm-login"><div className="adm-loading">正在验证管理员身份…</div></div></div>;
  }

  // ===== 已登录但不是管理员 =====
  if (!adminMe) {
    return (
      <div className="admin-root admin-center">
        <div className="adm-login">
          <div className="adm-brand"><span className="adm-mark" /><div><b>ARTIST</b><small>管理后台</small></div></div>
          <h1>无管理权限</h1>
          <p>当前钱包 {shortAddr(auth.user.walletAddress)}（{auth.user.userNo}）不在管理员白名单中，无法进入后台。</p>
          <div className="adm-row-btns">
            <a className="adm-btn" href="#home">返回前台</a>
            <button className="adm-btn danger" onClick={() => auth.disconnect()}>断开钱包</button>
          </div>
        </div>
        {toast ? <div className="adm-toast">{toast}</div> : null}
      </div>
    );
  }

  return (
    <div className="admin-root">
      <aside className="adm-side">
        <div className="adm-brand"><span className="adm-mark" /><div><b>ARTIST</b><small>管理后台</small></div></div>
        <nav className="adm-nav">
          {NAV.map((item) => (
            <button key={item.key} className={'adm-nav-item' + (tab === item.key ? ' on' : '')} onClick={() => setTab(item.key)}>
              <span>{item.label}</span>
              {item.key === 'withdrawals' && pendingReview > 0 ? <span className="adm-nav-count">{pendingReview}</span> : null}
            </button>
          ))}
        </nav>
        <div className="adm-side-foot">
          <div className="adm-side-note">只读预览 + 人工确认<br />不自动分账、不自动打款</div>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-top">
          <div>
            <div className="adm-crumb">{NAV.find((item) => item.key === tab)?.label}</div>
            <div className="adm-crumb-sub">{NAV.find((item) => item.key === tab)?.hint}</div>
          </div>
          <div className="adm-top-right">
            <div className="adm-admin-info">
              <span className="adm-dot" />
              <span>管理员 {adminMe.userNo || auth.user.userNo}</span>
              <span className="adm-muted">{shortAddr(auth.user.walletAddress)}</span>
            </div>
            <a className="adm-btn sm" href="#home">返回前台</a>
            <button className="adm-btn sm" onClick={() => { auth.disconnect(); }}>退出</button>
          </div>
        </header>

        <main className="adm-content">
          {tab === 'overview' && (
            <>
              <div className="adm-stats">
                <StatCard label="社区成员" value={overview?.totalUsers ?? '—'} sub={'创始人 ' + (overview?.founders ?? '—') + ' 位'} />
                <StatCard label="购买订单" value={overview?.orders?.total ?? '—'} sub={`成功 ${overview?.orders?.success ?? '—'} · 成交 ${overview?.orders?.successVolume ?? '0'} USDT`} tone="mint" />
                <StatCard label="待审核提现" value={pendingReview} sub={`共 ${withdrawals.length} 笔提现记录`} tone={pendingReview > 0 ? 'warn' : ''} />
                <StatCard label="平台手续费收入" value={feeSummary.totalFee + ' U'} sub={`5% 提现手续费 · ${feeSummary.count} 笔已付款`} tone="gold" />
              </div>

              <div className="adm-grid-2">
                <section className="adm-card">
                  <div className="adm-card-head"><h2>成员等级分布</h2><span className="adm-muted">共 {overview?.totalUsers ?? 0} 人</span></div>
                  {(overview?.byLevel || []).length ? (
                    <div className="adm-bars">
                      {overview.byLevel.map((row: any) => (
                        <div className="adm-bar-row" key={row.level}>
                          <div className="adm-bar-label">{levelText(row.level)}</div>
                          <div className="adm-bar-track"><div className="adm-bar-fill" style={{ width: Math.max(2, Math.round((row.count / maxLevelCount) * 100)) + '%' }} /></div>
                          <div className="adm-bar-value">{row.count} 人</div>
                        </div>
                      ))}
                    </div>
                  ) : <Empty text="暂无成员数据" />}
                </section>

                <section className="adm-card">
                  <div className="adm-card-head"><h2>最近操作日志</h2><button className="adm-btn sm" onClick={refreshAll}>刷新</button></div>
                  {audit.length ? (
                    <div className="adm-list">
                      {audit.slice(0, 8).map((log: any) => (
                        <div className="adm-list-item" key={log.id}>
                          <div><b>{log.action}</b><span className="adm-muted"> · {log.subjectId ? shortHash(log.subjectId) : '—'}</span></div>
                          <div className="adm-muted">{fmtTime(log.createdAt)}</div>
                        </div>
                      ))}
                    </div>
                  ) : <Empty text="暂无操作日志" />}
                </section>
              </div>

              <div className="adm-notice">
                红线说明：后台仅展示真实数据库记录与只读预览。收益分配算法固定在后端代码中，后台保存规则表不会改变实际分配；提现必须人工审核并核验链上付款交易，平台不自动打款。
              </div>
            </>
          )}

          {tab === 'members' && (
            <section className="adm-card">
              <div className="adm-card-head">
                <h2>成员与社区关系</h2>
                <form className="adm-search" onSubmit={(event) => { event.preventDefault(); loadMembers(memberQuery); }}>
                  <input value={memberQuery} onChange={(event) => setMemberQuery(event.target.value)} placeholder="按用户编号查询，如 U000001" />
                  <button className="adm-btn primary" type="submit">查询</button>
                  {memberSearched && <button className="adm-btn" type="button" onClick={() => { setMemberQuery(''); loadMembers(''); }}>清空</button>}
                </form>
              </div>
              {memberSearched && members.length === 1 && members[0]?.qualification ? (
                <div className="adm-qual">
                  <div className="adm-qual-title">{members[0].userNo} 升级资格进度（累计人数口径）</div>
                  <div className="adm-qual-grid">
                    {(members[0].qualification.levels || []).map((lv: any) => (
                      <div className={'adm-qual-item' + (lv.eligible ? ' ok' : '')} key={lv.level}>
                        <b>V{lv.level}</b>
                        <span>{lv.level === 1 ? '无门槛' : `${lv.progress}/${lv.required}`}</span>
                        <small>{lv.eligible ? '已达标' : `需解锁 ${lv.unlockLayers} 层`}</small>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>用户编号</th><th>等级</th><th>钱包</th><th>身份</th><th>推荐上级</th><th>推荐位</th>
                      <th>安置上级</th><th>安置位</th><th>直推数</th><th>安置下级</th><th>加入时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member: any) => (
                      <tr key={member.userNo}>
                        <td><b>{member.userNo}</b></td>
                        <td><Badge tone={member.level > 0 ? 'gold' : 'muted'}>{levelText(member.level)}</Badge></td>
                        <td className="adm-mono">{member.walletMasked}</td>
                        <td>{member.isFounder ? <Badge tone="gold">创始人</Badge> : <span className="adm-muted">成员</span>}</td>
                        <td>{member.inviter?.userNo || <span className="adm-muted">—</span>}</td>
                        <td>{member.referralPosition || <span className="adm-muted">—</span>}</td>
                        <td>{member.placementParent?.userNo || <span className="adm-muted">—</span>}</td>
                        <td>{member.placementPosition || <span className="adm-muted">—</span>}</td>
                        <td>{member.children?.length ?? 0}</td>
                        <td>{member.placementChildren?.length ?? 0}</td>
                        <td className="adm-muted">{fmtTime(member.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!members.length && <Empty text={memberSearched ? '未找到该用户' : '暂无成员'} />}
              </div>
              <div className="adm-hint">最多展示 100 条；可按用户编号精确查询。钱包地址仅显示缩略，避免批量暴露。</div>
            </section>
          )}

          {tab === 'orders' && (
            <section className="adm-card">
              <div className="adm-card-head">
                <h2>购买订单</h2>
                <form className="adm-search" onSubmit={(event) => { event.preventDefault(); loadOrders(orderQuery, orderMode); }}>
                  <select value={orderMode} onChange={(event) => setOrderMode(event.target.value as 'userNo' | 'tx')}>
                    <option value="userNo">按用户编号</option>
                    <option value="tx">按交易哈希</option>
                  </select>
                  <input value={orderQuery} onChange={(event) => setOrderQuery(event.target.value)} placeholder={orderMode === 'userNo' ? '用户编号' : '0x 交易哈希'} />
                  <button className="adm-btn primary" type="submit">查询</button>
                  {orderQuery && <button className="adm-btn" type="button" onClick={() => { setOrderQuery(''); loadOrders('', orderMode); }}>清空</button>}
                </form>
              </div>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead><tr><th>订单号</th><th>用户</th><th>目标等级</th><th>金额 (USDT)</th><th>链</th><th>状态</th><th>交易哈希</th><th>创建时间</th><th>过期时间</th></tr></thead>
                  <tbody>
                    {orders.map((order: any) => (
                      <tr key={order.orderNo}>
                        <td className="adm-mono">{order.orderNo}</td>
                        <td>{order.userNo || '—'}</td>
                        <td><Badge tone="gold">V{order.targetLevel}</Badge></td>
                        <td><b>{order.amount}</b></td>
                        <td>{order.chainId}</td>
                        <td><Badge tone={TONE[order.status]}>{ORDER_STATUS[order.status] || order.status}</Badge></td>
                        <td className="adm-mono" title={order.transactionHash || ''}>{shortHash(order.transactionHash)}</td>
                        <td className="adm-muted">{fmtTime(order.createdAt)}</td>
                        <td className="adm-muted">{fmtTime(order.expiresAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!orders.length && <Empty text="暂无订单" />}
              </div>
              <div className="adm-hint">订单付款由后端校验 BSC 链上 USDT 转账后确认等级，后台只读展示。</div>
            </section>
          )}

          {tab === 'withdrawals' && (
            <section className="adm-card">
              <div className="adm-card-head">
                <h2>提现审核与付款核验</h2>
                <div className="adm-tabs">
                  {[['all', '全部'], ['review', '待审核'], ['approved', '待付款'], ['paid', '已付款'], ['rejected', '已拒绝']].map(([key, label]) => (
                    <button key={key} className={'adm-chip' + (withdrawFilter === key ? ' on' : '')} onClick={() => setWithdrawFilter(key)}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="adm-notice slim">
                规则：用户申请提现 100U，平台收取 5% 手续费（5U，归平台），实际审核并链上付款 95U。拒绝则 100U 全额退回可提现余额；付款确认后手续费才计入平台收入。
                {payoutAddress && <div style={{ marginTop: 6 }}>平台打款地址（核验付款方）：<span className="adm-mono">{payoutAddress}</span></div>}
              </div>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead><tr><th>提现单号</th><th>用户</th><th>申请金额</th><th>手续费 5%</th><th>实付净额</th><th>收款地址</th><th>状态</th><th>申请时间</th><th>操作</th></tr></thead>
                  <tbody>
                    {filteredWithdrawals.map((item: any) => (
                      <tr key={item.id}>
                        <td className="adm-mono">{item.requestNo}</td>
                        <td>{item.userNo || shortHash(item.userId)}</td>
                        <td><b>{item.amount}</b></td>
                        <td className="adm-gold">{item.feeAmount}</td>
                        <td className="adm-mint">{item.netAmount}</td>
                        <td className="adm-mono" title={item.walletAddress}>{shortHash(item.walletAddress)}</td>
                        <td><Badge tone={TONE[item.status]}>{WITHDRAW_STATUS[item.status] || item.status}</Badge></td>
                        <td className="adm-muted">{fmtTime(item.createdAt)}</td>
                        <td>
                          {item.status === 'review' && (
                            <div className="adm-actions">
                              <button className="adm-btn sm primary" disabled={busyId === item.requestNo} onClick={() => reviewWithdrawal(item.requestNo, true)}>通过</button>
                              <button className="adm-btn sm danger" disabled={busyId === item.requestNo} onClick={() => reviewWithdrawal(item.requestNo, false)}>拒绝退回</button>
                            </div>
                          )}
                          {item.status === 'approved' && (
                            <div className="adm-actions">
                              <input className="adm-tx-input" value={payoutHash[item.requestNo] || ''} onChange={(event) => setPayoutHash({ ...payoutHash, [item.requestNo]: event.target.value })} placeholder={'链上付款交易哈希（实付 ' + item.netAmount + 'U）'} />
                              <button className="adm-btn sm primary" disabled={busyId === item.requestNo} onClick={() => recordPayment(item.requestNo)}>核验付款</button>
                            </div>
                          )}
                          {(item.status === 'paid' || item.status === 'rejected') && <span className="adm-muted">{item.reviewedBy ? '审核人 ' + item.reviewedBy : '—'}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filteredWithdrawals.length && <Empty text="该状态下暂无提现记录" />}
              </div>
            </section>
          )}

          {tab === 'fees' && (
            <>
              <div className="adm-stats">
                <StatCard label="累计平台手续费收入" value={feeSummary.totalFee + ' U'} sub="提现手续费 5%，归平台" tone="gold" />
                <StatCard label="累计申请提现总额" value={feeSummary.totalGross + ' U'} sub={`${feeSummary.count} 笔已完成付款`} />
                <StatCard label="累计实付用户" value={feeSummary.totalNet + ' U'} sub="链上核验的净额付款" tone="mint" />
                <StatCard label="平均每笔手续费" value={feeSummary.count ? (Number(feeSummary.totalFee) / feeSummary.count).toFixed(4) + ' U' : '0 U'} sub="手续费 = 申请金额 × 5%" />
              </div>
              <section className="adm-card">
                <div className="adm-card-head"><h2>平台手续费收入明细</h2><button className="adm-btn sm" onClick={loadFees}>刷新</button></div>
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead><tr><th>入账时间</th><th>用户</th><th>提现单号</th><th>申请金额</th><th>手续费 (5%)</th><th>实付净额</th><th>付款交易哈希</th></tr></thead>
                    <tbody>
                      {(fees?.items || []).map((item: any) => (
                        <tr key={item.id}>
                          <td className="adm-muted">{fmtTime(item.createdAt)}</td>
                          <td>{item.userNo || shortHash(item.userId)}</td>
                          <td className="adm-mono">{item.requestNo}</td>
                          <td>{item.grossAmount}</td>
                          <td className="adm-gold"><b>{item.feeAmount}</b></td>
                          <td className="adm-mint">{item.netAmount}</td>
                          <td className="adm-mono" title={item.transactionHash || ''}>{shortHash(item.transactionHash)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!(fees?.items || []).length && <Empty text="暂无手续费收入（提现付款确认后生成）" />}
                </div>
              </section>
            </>
          )}

          {tab === 'preview' && (
            <>
              <div className="adm-notice slim">全部为只读模拟预览：不写账本、不改余额、不发起转账。actualAmount（实分）恒为 0。</div>
              <div className="adm-grid-2">
                <section className="adm-card">
                  <div className="adm-card-head"><h2>升级分配预览（PPT 六笔规则）</h2></div>
                  <div className="adm-inline-form">
                    <input value={upgradeUserNo} onChange={(event) => setUpgradeUserNo(event.target.value)} placeholder="用户编号，如 U000001" />
                    <select value={upgradeTarget} onChange={(event) => setUpgradeTarget(event.target.value)}>
                      {[2, 3, 4, 5, 6, 7].map((lv) => <option key={lv} value={lv}>V{lv - 1} → V{lv}</option>)}
                    </select>
                    <button className="adm-btn primary" onClick={previewUpgrade}>生成预览</button>
                  </div>
                  {upgradePreview ? (
                    <>
                      <div className="adm-mini-stats">
                        <div><span>订单总额</span><b>{upgradePreview.fee} U</b></div>
                        <div><span>应发合计</span><b className="adm-mint">{upgradePreview.dueTotal} U</b></div>
                        <div><span>留池合计</span><b className="adm-gold">{upgradePreview.poolTotal} U</b></div>
                        <div><span>实分合计</span><b>{upgradePreview.allocatedTotal} U</b></div>
                      </div>
                      <div className="adm-table-wrap">
                        <table className="adm-table compact">
                          <thead><tr><th>项目</th><th>领取人</th><th>应分</th><th>实分</th><th>未分</th><th>说明</th></tr></thead>
                          <tbody>
                            {(upgradePreview.items || []).map((item: any) => (
                              <tr key={item.key}>
                                <td>{item.label}</td>
                                <td>{item.splitRecipients?.length ? item.splitRecipients.map((r: any) => `${r.userNo}（${r.amount}U）`).join('、') : item.recipientUserNo || (item.candidateUserNos?.length ? item.candidateUserNos.join(', ') + '（多候选）' : '—')}</td>
                                <td>{item.expectedAmount} U</td>
                                <td>{item.actualAmount} U</td>
                                <td>{item.unallocatedAmount} U</td>
                                <td className="adm-muted">{item.note || item.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : <Empty text="输入用户编号和目标等级生成只读预览" />}
                  <div className="adm-hint">升级资格（累计人数门槛）需另行验证；此预览不替代资格校验。</div>
                </section>

                <section className="adm-card">
                  <div className="adm-card-head"><h2>首购 150U 分配模板（已定稿 5U 口径）</h2></div>
                  <div className="adm-mini-stats">
                    <div><span>订单金额</span><b>{firstPurchase?.fee ?? 150} U</b></div>
                    <div><span>前四块</span><b>50 / 17 / 17 / 33</b></div>
                    <div><span>上5~上10</span><b className="adm-mint">每层 5 U</b></div>
                    <div><span>V7 通吃</span><b className="adm-gold">不限深度 5 U</b></div>
                  </div>
                  <div className="adm-table-wrap">
                    <table className="adm-table compact">
                      <thead><tr><th>分配项</th><th>金额</th><th>条件</th></tr></thead>
                      <tbody>
                        {(firstPurchase?.items || []).map((item: any) => (
                          <tr key={item.key}>
                            <td>{item.label}</td>
                            <td>{item.amount} U</td>
                            <td className="adm-muted">{item.requiredLevel ? `该层 ≥ V${item.requiredLevel}（V7 不限深度）` : `安置链第 ${item.minDepth} 层`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="adm-hint">此为无购买者上下文的模板（金额留池）；按具体用户的首购预览需在后端调用 previewFirstPurchase(buyerId, users)。</div>
                </section>
              </div>
            </>
          )}

          {tab === 'rules' && (
            <>
              <div className="adm-notice slim">规则表只做版本存档：实际分配算法硬编码在 backend/src/earnings/upgrade-allocation.ts，后台保存/修改规则不会改变实际分配结果，自动结算保持关闭。</div>
              <div className="adm-grid-2">
                <section className="adm-card">
                  <div className="adm-card-head"><h2>收益规则版本</h2><span className="adm-muted">只读</span></div>
                  <div className="adm-table-wrap">
                    <table className="adm-table compact">
                      <thead><tr><th>等级</th><th>周期</th><th>版本</th><th>启用</th><th>更新人</th><th>创建时间</th></tr></thead>
                      <tbody>
                        {rules.map((rule: any) => (
                          <tr key={rule.id}>
                            <td>V{rule.level}</td><td>{rule.cycle}</td><td>r{rule.version}</td>
                            <td><Badge tone={rule.enabled ? 'ok' : 'muted'}>{rule.enabled ? 'enabled' : 'disabled'}</Badge></td>
                            <td>{rule.updatedBy}</td><td className="adm-muted">{fmtTime(rule.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!rules.length && <Empty text="暂无规则版本记录" />}
                  </div>
                </section>

                <section className="adm-card">
                  <div className="adm-card-head"><h2>PPT 项目映射</h2><span className="adm-muted">{ruleItems.length} 项</span></div>
                  <div className="adm-table-wrap">
                    <table className="adm-table compact">
                      <thead><tr><th>来源</th><th>项目</th><th>金额</th><th>映射状态</th></tr></thead>
                      <tbody>
                        {ruleItems.map((item: any) => (
                          <tr key={item.id}>
                            <td>{item.sourceGroup}</td><td>{item.sourceLabel}</td><td>{item.amount} U</td>
                            <td><Badge tone={item.mappingStatus === 'mapped' ? 'ok' : 'muted'}>{item.mappingStatus}</Badge></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!ruleItems.length && <Empty text="暂无项目映射数据" />}
                  </div>
                </section>
              </div>

              <section className="adm-card">
                <div className="adm-card-head"><h2>收益账户（只读）</h2><button className="adm-btn sm" onClick={loadRulesAndAudit}>刷新</button></div>
                <div className="adm-table-wrap">
                  <table className="adm-table compact">
                    <thead><tr><th>用户</th><th>待结算</th><th>可提现</th><th>审核中</th><th>已提现</th><th>更新时间</th></tr></thead>
                    <tbody>
                      {accounts.map((account: any) => (
                        <tr key={account.userNo}>
                          <td><b>{account.userNo}</b></td>
                          <td>{account.pending}</td>
                          <td className="adm-mint">{account.available}</td>
                          <td className="adm-gold">{account.review}</td>
                          <td>{account.withdrawn}</td>
                          <td className="adm-muted">{fmtTime(account.updatedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!accounts.length && <Empty text="暂无收益账户" />}
                </div>
              </section>

              <section className="adm-card">
                <div className="adm-card-head"><h2>管理操作审计日志</h2><span className="adm-muted">最近 {audit.length} 条</span></div>
                <div className="adm-table-wrap">
                  <table className="adm-table compact">
                    <thead><tr><th>时间</th><th>操作</th><th>对象</th><th>详情</th></tr></thead>
                    <tbody>
                      {audit.map((log: any) => (
                        <tr key={log.id}>
                          <td className="adm-muted">{fmtTime(log.createdAt)}</td>
                          <td>{log.action}</td>
                          <td className="adm-mono">{log.subjectId ? shortHash(log.subjectId) : '—'}</td>
                          <td className="adm-mono adm-details">{JSON.stringify(log.details)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!audit.length && <Empty text="暂无审计日志" />}
                </div>
              </section>
            </>
          )}
        </main>
      </div>

      {toast ? <div className="adm-toast">{toast}</div> : null}
    </div>
  );
}
