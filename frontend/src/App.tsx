import React, { useEffect, useState } from 'react';
import { useAuth, api } from './auth';
import { useI18n } from './i18n';
import { BSC_CHAIN_ID, shortAddr } from './config';
import { Interface, formatUnits, parseUnits } from 'ethers';

const LEVELS = [
  { n: 'V1', price: 150 }, { n: 'V2', price: 180 }, { n: 'V3', price: 500 },
  { n: 'V4', price: 800 }, { n: 'V5', price: 1160 }, { n: 'V6', price: 1330 }, { n: 'V7', price: 1660 },
];
const TEAM_LAYER_LABELS_ZH = ['0层团队进度', '6层团队进度', '7层团队进度', '8层团队进度', '9层团队进度', '10层团队进度', '无限团队进度'];
const TEAM_LAYER_LABELS_EN = ['0-layer team', '6-layer team', '7-layer team', '8-layer team', '9-layer team', '10-layer team', 'Unlimited team'];

const Icon = ({ name }: { name: string }) => {
  const paths: Record<string, React.ReactNode> = {
    home: <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
    community: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3 3-5 6-5s6 2 6 5M14 15c3-1 6 0 7 4" /></>,
    levels: <path d="M12 3l3 5h-2l3 5h-2l3 6H7l3-6H8l3-5H9z" />,
    mine: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
    earnings: <><circle cx="12" cy="12" r="9" /><path d="M8 12h8M12 7v10" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">{paths[name]}</svg>;
};

function Toast({ msg }: { msg: string }) {
  return msg ? <div className="toast">{msg}</div> : null;
}

function ConstellationMark({ level, compact = false }: { level: number; compact?: boolean }) {
  const colors = ['#c77a50', '#bd614d', '#af554c', '#a34745', '#903f47', '#793c4b', '#5d3547'];
  const color = colors[Math.max(0, Math.min(6, level - 1))];
  const stars = Math.max(1, Math.min(7, level));
  return <span className={`constellation-mark ${compact ? 'compact' : ''}`} style={{ '--mark-color': color } as React.CSSProperties} aria-label={`Artists V${level} NFT`}>
    <svg viewBox="0 0 120 120" role="img" aria-hidden="true" className="crystal-art">
      <circle cx="60" cy="60" r="53" className="crystal-ring"/><circle cx="60" cy="60" r="43" className="crystal-ring ring-inner"/>
      <path className="crystal-orbit" d="M10 62C25 20 90 17 111 50c15 24-26 52-63 51C17 100 3 82 10 62Z"/>
      {Array.from({ length: stars }, (_, i) => <g key={i} transform={`rotate(${(360 / stars) * i} 60 60)`} className="crystal-star"><path d="M60 24 66 53 60 60 54 53Z"/><path d="M60 96 54 67 60 60 66 67Z"/><path d="M24 60 53 54 60 60 53 66Z"/><path d="M96 60 67 66 60 60 67 54Z"/></g>)}
      <path className="crystal-core" d="m60 49 11 11-11 11-11-11z"/>
      <circle cx="60" cy="8" r="2" className="crystal-point"/><circle cx="112" cy="60" r="2" className="crystal-point"/><circle cx="60" cy="112" r="2" className="crystal-point"/><circle cx="8" cy="60" r="2" className="crystal-point"/>
    </svg>
    {!compact && <span className="crystal-number">ARTISTS · V{level}</span>}
  </span>;
}

const addAmounts = (...values: any[]) => values.reduce((sum, value) => sum + (Number(value) || 0), 0);
const showAmount = (value: number) => String(Math.round(value * 1e8) / 1e8);

export default function App() {
  const auth = useAuth();
  const { t, lang, setLang } = useI18n();
  const [tab, setTab] = useState('home');
  const [toast, setToast] = useState('');
  const flash = (m: string) => { setToast(m); window.setTimeout(() => setToast(''), 2200); };

  // 社区数据（只读统计）
  const [stats, setStats] = useState<any>(null);
  const [myRel, setMyRel] = useState<any>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [inviterNo, setInviterNo] = useState('');
  const refCode = (new URLSearchParams(location.search).get('ref') || '').trim().toUpperCase();
  const [qualification, setQualification] = useState<any>(null);
  const [purchaseOrder, setPurchaseOrder] = useState<any>(null);
  const [purchaseHistory, setPurchaseHistory] = useState<any[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminQuery, setAdminQuery] = useState('');
  const [adminResult, setAdminResult] = useState<any>(null);
  const [earningsData, setEarningsData] = useState<any>(null);
  const [dueData, setDueData] = useState<any>(null);
  const [earningsOpen, setEarningsOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [modal, setModal] = useState<'deposit' | 'withdraw' | 'pay' | null>(null);
  const [depositConfig, setDepositConfig] = useState<any>(null);

  const authHeaders = () => ({ Authorization: 'Bearer ' + localStorage.getItem('artist_token') });

  const loadCommunity = async () => {
    try {
      const headers = authHeaders();
      const [st, rel] = await Promise.all([
        api('/community/stats', { headers }),
        api('/community/me', { headers }),
      ]);
      setStats(st);
      setMyRel(rel);
    } catch (e: any) { flash(e?.message || 'load failed'); }
  };

  const loadMyData = async () => {
    try {
      const [q, latestOrder, history] = await Promise.all([
        api('/community/qualification', { headers: authHeaders() }),
        api('/community/purchase-orders/latest', { headers: authHeaders() }),
        api('/community/purchase-orders', { headers: authHeaders() }),
      ]);
      setQualification(q);
      setPurchaseOrder(latestOrder);
      setPurchaseHistory(history);
    } catch (e: any) {
      flash(e?.message || 'load failed');
    }
  };

  const createPurchaseOrder = async (targetLevel: number) => {
    try {
      // 已点亮的等级直接锁死，不允许重复购买
      if (targetLevel <= (auth.user?.level || 0)) {
        flash(lang === 'zh' ? '该等级已点亮，不能重复购买' : 'This level is already unlocked');
        return;
      }
      if (targetLevel > (auth.user?.level || 0) + 1) {
        flash(lang === 'zh' ? '请按等级顺序逐级购买' : 'Please purchase levels in order');
        return;
      }
      if (purchaseOrder?.status === 'pending' && purchaseOrder.level === targetLevel) {
        // 已有待支付订单：直接打开支付弹层，不重复下单
        setModal('pay');
        return;
      }
      const order = await api('/community/purchase-orders', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ targetLevel }),
      });
      setPurchaseOrder(order);
      setModal('pay');
      setPurchaseHistory(await api('/community/purchase-orders', { headers: authHeaders() }));
    } catch (e: any) {
      const message = String(e?.message || '');
      if (message.includes('already has a pending purchase order')) {
        try {
          const latest = await api('/community/purchase-orders/latest', { headers: authHeaders() });
          if (latest?.status === 'pending') {
            setPurchaseOrder(latest);
            setModal('pay');
            return;
          }
        } catch { /* fall through */ }
      }
      flash(message || 'purchase order failed');
    }
  };

  const payPurchaseOrder = async () => {
    try {
      const provider = (window as any).ethereum;
      if (!provider || !purchaseOrder) throw new Error('wallet unavailable');
      const chainId = parseInt(await provider.request({ method: 'eth_chainId' }), 16);
      if (chainId !== purchaseOrder.chainId) throw new Error('switch wallet to BSC first');
      // 钱包已授权过本站时直接取账户，避免再次触发 wallet_requestPermissions 导致“already pending”
      let accounts = await provider.request({ method: 'eth_accounts' }).catch(() => []);
      if (!accounts || !accounts.length) accounts = await provider.request({ method: 'eth_requestAccounts' });
      if (!accounts[0] || accounts[0].toLowerCase() !== purchaseOrder.payerAddress.toLowerCase()) throw new Error('connected wallet does not match order');
      // 支付前先查 USDT 余额，避免钱包只给出模糊的链上回退提示
      const erc20 = new Interface(['function balanceOf(address) view returns (uint256)']);
      const balanceData = erc20.encodeFunctionData('balanceOf', [accounts[0]]);
      let lowBalanceMsg = '';
      try {
        const balanceHex = await provider.request({ method: 'eth_call', params: [{ to: purchaseOrder.tokenAddress, data: balanceData }, 'latest'] });
        const need = parseUnits(purchaseOrder.amount, purchaseOrder.tokenDecimals);
        const balance = BigInt(balanceHex);
        if (balance < need) {
          const have = formatUnits(balance, purchaseOrder.tokenDecimals);
          lowBalanceMsg = lang === 'zh'
            ? `测试 USDT 余额不足：这笔需要 ${purchaseOrder.amount}，当前钱包只有 ${have}，请先给该钱包转入测试 USDT`
            : `Insufficient test USDT: need ${purchaseOrder.amount}, wallet has ${have}`;
        }
      } catch { /* 余额查询失败时不阻断，继续走钱包支付 */ }
      if (lowBalanceMsg) throw new Error(lowBalanceMsg);
      const token = new Interface(['function transfer(address to, uint256 amount) returns (bool)']);
      const data = token.encodeFunctionData('transfer', [purchaseOrder.recipientAddress, parseUnits(purchaseOrder.amount, purchaseOrder.tokenDecimals)]);
      // 显式给出 gas 上限：部分钱包对 USDT 转账估算异常会给到 3500 万，超过 BSC 测试网 1677 万上限导致被 RPC 拒绝
      let gasLimit = '0x30d40'; // 默认 200,000，足够普通 USDT 转账（约 5–7 万）
      try {
        const estimate = await provider.request({ method: 'eth_estimateGas', params: [{ from: accounts[0], to: purchaseOrder.tokenAddress, data }] });
        const estimated = Number(BigInt(estimate));
        if (Number.isFinite(estimated) && estimated >= 21000) {
          gasLimit = '0x' + Math.min(Math.ceil(estimated * 1.5), 1000000).toString(16);
        }
      } catch { /* 估算失败时沿用 200,000 默认值 */ }
      const transactionHash = await provider.request({ method: 'eth_sendTransaction', params: [{ from: accounts[0], to: purchaseOrder.tokenAddress, data, gas: gasLimit }] });
      // 钱包已发交易：先收起弹层，随后自动等待链上确认并刷新等级，不需要手动刷新页面
      setModal(null);
      setPurchaseOrder({ ...purchaseOrder, status: 'confirming', transactionHash });
      flash(lang === 'zh' ? '交易已提交，正在等待链上确认…' : 'Transaction submitted; waiting for confirmation…');

      let confirmed: any = null;
      for (let attempt = 0; attempt < 50; attempt++) {
        try {
          confirmed = await api('/community/purchase-orders/' + encodeURIComponent(purchaseOrder.orderNo) + '/transaction', {
            method: 'POST', headers: authHeaders(), body: JSON.stringify({ transactionHash }),
          });
          if (confirmed?.status === 'success') break;
        } catch (e: any) {
          const msg = String(e?.message || '');
          // 刚广播的交易可能还没被节点索引到，或后端短暂重启：自动重试，不直接报失败
          if (!/not found yet|failed to fetch|fetch failed|network|timeout/i.test(msg)) throw e;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      if (confirmed?.status === 'success') {
        setPurchaseOrder({ ...purchaseOrder, ...confirmed, transactionHash, status: 'success' });
        await auth.refresh();
        await Promise.all([loadCommunity(), loadMyData(), loadEarnings()]);
        flash(lang === 'zh' ? '支付成功，星核已点亮' : 'Payment confirmed; level unlocked');
      } else {
        if (confirmed) setPurchaseOrder({ ...purchaseOrder, ...confirmed, transactionHash });
        flash(lang === 'zh' ? '交易已上链，确认中，页面会自动更新…' : 'Transaction on-chain; confirming automatically…');
      }
    } catch (e: any) {
      const raw = String(e?.message || 'payment failed');
      const map: Record<string, string> = lang === 'zh' ? {
        'wallet unavailable': '未检测到钱包，请在支持 BSC 的钱包（TP/Trust/MetaMask）中打开',
        'switch wallet to BSC first': '请先把钱包切换到 BSC 网络（测试网为 BNB Smart Chain Testnet）',
        'connected wallet does not match order': '当前钱包与下单钱包不一致，请切换到下单时的钱包',
      } : {};
      const rejected = raw.toLowerCase().includes('reject') || raw.toLowerCase().includes('denied');
      const pendingPermission = raw.toLowerCase().includes('already pending');
      const shown = pendingPermission
        ? (lang === 'zh' ? '钱包里有一笔未处理的授权请求：请先打开钱包扩展，关闭之前弹出的授权/连接窗口，再回来点“使用钱包支付”' : 'A wallet request is already pending: open your wallet extension, close the previous popup, then try again')
        : map[raw] || (rejected ? (lang === 'zh' ? '已取消钱包签名/转账' : 'Wallet request cancelled') : raw);
      flash(shown || 'payment failed');
    }
  };

  const searchAdmin = async () => {
    try {
      const headers = authHeaders();
      const q = adminQuery.trim() ? (adminQuery.trim().startsWith('0x') ? '?transactionHash=' : '?userNo=') + encodeURIComponent(adminQuery.trim()) : '';
      const [relations, orders] = await Promise.all([
        api('/community/admin/relations' + q, { headers }),
        api('/community/admin/orders' + q, { headers }),
      ]);
      setAdminResult({ relations, orders });
    } catch (e: any) { flash(e?.message || 'admin query failed'); }
  };

  const loadEarnings = async (attempt = 0): Promise<void> => {
    const headers = authHeaders();
    if (!localStorage.getItem('artist_token')) return;
    try {
      const [me, due] = await Promise.all([
        api('/earnings/me', { headers }),
        api('/earnings/first-purchase-due', { headers }).catch(() => null),
      ]);
      setEarningsData(me);
      setDueData(due);
    }
    catch (e: any) {
      // 后端重启/网络抖动时自动重试，避免页面一直停在 0
      if (attempt < 3) { window.setTimeout(() => { loadEarnings(attempt + 1); }, 800 * (attempt + 1)); return; }
      flash(e?.message || 'earnings load failed');
    }
  };

  const openDeposit = async () => {
    setModal('deposit');
    if (depositConfig) return;
    try {
      setDepositConfig(await api('/community/deposit-config', { headers: authHeaders() }));
    } catch (e: any) {
      flash(e?.message || 'deposit config failed');
      setModal(null);
    }
  };

  const openWithdraw = () => {
    if (!withdrawAddress && auth.user?.walletAddress) setWithdrawAddress(auth.user.walletAddress);
    setModal('withdraw');
  };

  const requestWithdrawal = async () => {
    try {
      await api('/earnings/withdrawals', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ amount: withdrawAmount, walletAddress: withdrawAddress, chainId: BSC_CHAIN_ID }) });
      setWithdrawAmount(''); setModal(null); flash(lang === 'zh' ? '提现申请已提交' : 'Withdrawal submitted'); await loadEarnings();
    } catch (e: any) { flash(e?.message || 'withdrawal failed'); }
  };

  useEffect(() => {
    if (auth.user?.id) {
      loadCommunity();
      loadMyData();
      api('/community/admin/me', { headers: authHeaders() })
        .then(() => setIsAdmin(true)).catch(() => setIsAdmin(false));
      loadEarnings();
    }
  }, [auth.user?.id]);

  // 进入社区页时刷新实时统计（各阶层人脉按当前用户当下子树实时算）
  useEffect(() => {
    if (auth.user?.id && tab === 'community') loadCommunity();
  }, [tab, auth.user?.id]);

  // 进入等级页时拉一次最新等级，避免支付后停留旧状态导致“没点亮”
  useEffect(() => {
    if (auth.user?.id && tab === 'levels') auth.refresh();
  }, [tab, auth.user?.id]);

  // 进入收益页时重新拉取余额与明细，避免停留在旧数据
  useEffect(() => {
    if (auth.user?.id && tab === 'earnings') loadEarnings();
  }, [tab, auth.user?.id]);

  // 订单处于“链上确认中”时自动轮询，确认成功后自动点亮等级并刷新页面数据
  useEffect(() => {
    if (!purchaseOrder || purchaseOrder.status !== 'confirming') return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      try {
        const latest = await api('/community/purchase-orders/latest', { headers: authHeaders() });
        if (stopped || !latest) return;
        if (latest.status === 'success') {
          window.clearInterval(timer);
          await auth.refresh();
          await Promise.all([loadCommunity(), loadMyData(), loadEarnings()]);
          flash(lang === 'zh' ? '支付成功，星核已点亮' : 'Payment confirmed; level unlocked');
        } else if (latest.status !== purchaseOrder.status) {
          setPurchaseOrder(latest);
        }
      } catch { /* 网络波动时下次继续轮询 */ }
    }, 2000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [purchaseOrder?.status, purchaseOrder?.orderNo]);

  // 刷到“订单已成功但等级还是旧的”时，自动补同步一次
  useEffect(() => {
    if (purchaseOrder?.status === 'success' && (auth.user?.level || 0) < Number(purchaseOrder.level || 0)) {
      auth.refresh().then(() => Promise.all([loadCommunity(), loadEarnings()]));
    }
  }, [purchaseOrder?.status, purchaseOrder?.level, auth.user?.level]);

  useEffect(() => {
    if (!auth.user && refCode) {
      api('/community/invite/' + encodeURIComponent(refCode))
        .then((data) => { if (data?.userNo) setInviterNo(data.userNo); })
        .catch(() => { /* 保持显示邀请码本身 */ });
    }
  }, [auth.user?.id, refCode]);

  // 未登录：连接钱包页
  if (!auth.user) {
    return (
      <div className="app">
        <div className="connect">
          <div className="compass">
            <svg width="70" height="70" viewBox="0 0 100 100">
              <path d="M50 8 L60 40 L92 50 L60 60 L50 92 L40 60 L8 50 L40 40 Z" fill="var(--mint)" opacity=".85" />
              <path d="M50 20 L56 44 L50 50 L44 44 Z" fill="var(--gold)" />
            </svg>
          </div>
          <h1>{t('appName')}</h1>
          <p>{t('slogan')}</p>
          <div style={{ display: 'flex', gap: 12, marginBottom: 18 }}>
            <button className="langbtn" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}>
              {lang === 'zh' ? 'English' : '中文'}
            </button>
          </div>
          {refCode && (
            <div className="invite-banner">
              {lang === 'zh' ? `你通过邀请链接进入，登录后自动绑定邀请人：${inviterNo || refCode}` : `You came via an invite link. Inviter: ${inviterNo || refCode} (bound after login).`}
            </div>
          )}
          <button className="btn primary" onClick={() => { auth.connect().then(() => { if (auth.error) flash(auth.error); }); }} disabled={auth.connecting}>
            {auth.connecting ? t('connecting') : t('connectWallet')}
          </button>
          <div className="info">
            {auth.error === 'no_wallet' && <div style={{ color: '#e08b6b' }}>{t('noWallet')}</div>}
            {auth.error && auth.error !== 'no_wallet' && <div style={{ color: '#e08b6b' }}>{auth.error}</div>}
            <div style={{ marginTop: 8 }}>{t('demoNote')}</div>
          </div>
        </div>
        <Toast msg={toast} />
      </div>
    );
  }

  const u = auth.user;
  const inviteLink = location.origin + location.pathname + '?ref=' + (u.inviteCode || '');
  const withdrawGross = Number(withdrawAmount);
  const minWithdraw = Number(earningsData?.minWithdrawal || 20);
  const withdrawBelowMin = withdrawGross > 0 && withdrawGross < minWithdraw;
  const withdrawFee = Number.isFinite(withdrawGross) && withdrawGross > 0 ? Number((withdrawGross * 0.05).toFixed(8)) : 0;
  const withdrawNet = Number.isFinite(withdrawGross) && withdrawGross > 0 ? Number((withdrawGross - withdrawFee).toFixed(8)) : 0;

  const statsLevels = stats?.byLevel || [];
  const levelCounts = Array.from({ length: Math.max(10, statsLevels.length) }, (_, i) => {
    const item = statsLevels.find((entry: any) => entry.level === i + 1);
    return { level: i + 1, count: item?.count || 0 };
  });
  const tierCounts = Array.from({ length: 7 }, (_, i) => {
    const item = (stats?.byTier || []).find((entry: any) => entry.level === i + 1);
    return { level: i + 1, count: item?.count || 0 };
  });

  const balances = earningsData?.balances || {};
  const assetsText = showAmount(addAmounts(balances.available, balances.pending, balances.review));
  const availableText = showAmount(addAmounts(balances.available));
  const incomeText = showAmount(addAmounts(earningsData?.cumulativeEarnings));
  const expenseText = showAmount(addAmounts(balances.withdrawn));

  return (
    <div className="app">
      <div className="pages">
        {tab === 'home' && (
          <>
            <div className="hd">
              <div className="logo"><div className="gem" /><div><b>Artists</b><small>艺术家联盟</small></div></div>
              <div className="pill">{shortAddr(u.walletAddress)}</div>
            </div>
            <div className="card">
              <div className="identity-hero">
                <div><div className="lbl">{t('currentLevel')}</div><div className="gold level-title">{u.level ? 'V' + u.level : t('notActivated')}</div><div className="identity-caption">共聚成形 · 层层进阶</div></div>
                <ConstellationMark level={Math.max(1, Math.min(7, u.level || 1))} />
              </div>
              <div className="kv">
                <div><div className="lbl">{t('userId')}</div><b>{u.userNo}</b></div>
                <div><div className="lbl">{t('network')}</div><b className="mint">BSC</b></div>
                <div><div className="lbl">{t('status')}</div><b>{u.status}</b></div>
              </div>
            </div>
            <div className="home-actions">
              <button className="btn primary" onClick={() => setTab('levels')}>{t('buyNft')}</button>
            </div>
            <div className="home-actions">
              <button className="btn" onClick={openDeposit}>{t('deposit')}</button>
              <button className="btn" onClick={openWithdraw}>{t('withdraw')}</button>
            </div>
            {auth.wrongNetwork && (
              <div className="card" style={{ borderColor: '#e08b6b' }}>
                <div style={{ marginBottom: 10 }}>{t('wrongNetwork')}</div>
                <button className="btn primary" onClick={auth.switchNetwork}>{t('switchNetwork')}</button>
              </div>
            )}
            <div className="info">{t('demoNote')}</div>
          </>
        )}

        {tab === 'community' && (
          <>
            <div className="hd" style={{ justifyContent: 'center' }}><b style={{ fontSize: 17 }}>{t('community')}</b></div>
            <div className="card">
              <div className="lbl">{t('walletAddress')}</div>
              <div style={{ wordBreak: 'break-all', margin: '6px 0 14px', fontSize: 13 }}>{u.walletAddress}</div>
              <div className="kv">
                <div><div className="lbl">{t('directInvites')}</div><b>{myRel ? (myRel.isFounder ? myRel.directCount + '/∞' : myRel.directCount + '/2') : '—'}</b></div>
                <div><div className="lbl">{t('totalMembers')}</div><b>{stats ? stats.totalInTree : '—'}</b></div>
                <div><div className="lbl">{t('currentLevel')}</div><b className="gold">{u.level ? 'V' + u.level : '—'}</b></div>
              </div>
            </div>

            {myRel && (
              <div className="card">
                {myRel.isFounder && (
                  <div className="row"><div>{t('identity')}</div><div className="v gold">{t('founder')} · {t('unlimitedInvites')}</div></div>
                )}
                <div className="row"><div>{t('myUpline')}</div><div className="v">{myRel.inviter ? myRel.inviter.userNo + ' · ' + myRel.inviter.walletMasked : t('noUpline')}</div></div>
                <div className="row"><div>{t('positionA')}</div><div className="v">{myRel.slots.A ? myRel.slots.A.userNo + ' · ' + myRel.slots.A.walletMasked : t('emptySlot')}</div></div>
                <div className="row"><div>{t('positionB')}</div><div className="v">{myRel.slots.B ? myRel.slots.B.userNo + ' · ' + myRel.slots.B.walletMasked : t('emptySlot')}</div></div>
                {(myRel.extras || []).map((e: any, i: number) => (
                  <div className="row" key={i}><div>{t('direct')} {i + 3}</div><div className="v">{e.userNo} · {e.walletMasked}</div></div>
                ))}
              </div>
            )}

            <div className="card">
              <div className="lbl" style={{ marginBottom: 8 }}>{lang === 'zh' ? '各等级人脉' : 'Members by Tier'}</div>
              <div className="tier-grid">
                {tierCounts.map((item) => (
                  <div className="tier-tile" key={item.level}>
                    <span>V{item.level}</span>
                    <b>{item.count}</b>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <button className="collapse-head" onClick={() => { if (!layersOpen) loadCommunity(); setLayersOpen((open) => !open); }}>
                <span className="lbl">{lang === 'zh' ? '各阶层人脉' : 'Members by Layer'}</span>
                <span className="collapse-arrow">{layersOpen ? '收起 ▾' : '展开 ▸'}</span>
              </button>
              {layersOpen && (stats ? levelCounts.map((item) => (
                <div className="row" key={item.level}>
                  <div>{lang === 'zh' ? `第 ${item.level} 层` : `Layer ${item.level}`}</div>
                  <div className="v" style={item.count > 0 ? undefined : { color: '#9ca3af', fontWeight: 400 }}>{item.count > 0 ? item.count : (lang === 'zh' ? '空位' : 'Empty')}</div>
                </div>
              )) : <div className="info">{lang === 'zh' ? '加载中…' : 'Loading…'}</div>)}
            </div>
          </>
        )}

        {tab === 'levels' && (
          <>
            <div className="hd" style={{ justifyContent: 'center' }}><b style={{ fontSize: 17 }}>{t('levels')}</b></div>
            <div className="level-intro"><div className="intro-art"><ConstellationMark level={Math.max(1, Math.min(7, u.level || 1))} /></div><div className="eyebrow">ARTISTS / DIGITAL COLLECTIVE</div><h2>共聚一束光<br/>合成七星印记</h2><p>七个等级，七枚星核。每一次进阶，都让个人印记与 Artists 艺术家联盟的星图更深地合体。</p><div className="progress-track">{LEVELS.map((l, i) => <span key={l.n} className={i < u.level ? 'reached' : ''} />)}</div><div className="progress-caption">{u.level ? `当前印记 · V${u.level}` : '第一枚星核，等待点亮'} <span>V1 · V7</span></div></div>
            {qualification && <div className="card"><div className="row"><div>{lang === 'zh' ? '团队成员' : 'Team members'}</div><div className="v">{qualification.totalDownlines}</div></div><div className="info">{lang === 'zh' ? '按全部下级成员统计；资格仅供展示。' : 'Counts all downlines; qualification is informational.'}</div></div>}
            {LEVELS.map((l, i) => {
              const item = qualification?.levels?.[i];
              const owned = i + 1 <= u.level;
              const isNext = u.level + 1 === i + 1;
              return (
              <div className={`level-card ${owned ? 'level-card-reached' : ''}`} key={l.n} style={{ '--level-color': ['#ddb47c','#66d8bc','#7cbce8','#c29ae8','#ec9cbd','#77e4e8','#f1d98d'][i] } as React.CSSProperties}>
                <div className="nft-art-panel"><span className="nft-edition">ARTISTS · NO.{String(i + 1).padStart(2, '0')}</span><ConstellationMark level={i + 1} /><span className="nft-fragment">{['启源','聚点','交汇','共振','环流','合一','星盟'][i]}</span></div>
                <div className="level-card-top"><div className="level-card-name"><b>{l.n} <small>星阶印记</small></b><span>{owned ? '已点亮 · 已汇入联盟星图' : '等待星核聚合'}</span></div><div className="level-price">{l.price}<small> USDT</small></div></div>
                <div className="level-card-bottom"><div className="level-progress-copy">{(lang === 'zh' ? TEAM_LAYER_LABELS_ZH : TEAM_LAYER_LABELS_EN)[i]}</div><div className="level-actions"><span>{owned ? (lang === 'zh' ? '已拥有 · 不可重复购买' : 'Owned · locked') : item?.eligible ? '资格已满足' : `需完成前${item?.unlockLayers ?? '—'}层`}</span><button className="langbtn" disabled={!item?.eligible || !isNext} onClick={() => createPurchaseOrder(i + 1)}>{owned ? (lang === 'zh' ? '已点亮' : 'Unlocked') : isNext ? (lang === 'zh' ? '进入此星阶' : 'Enter level') : (lang === 'zh' ? '未解锁' : 'Locked')} {owned ? '✓' : '→'}</button></div></div>
              </div>
            );})}
            <div className="info">{lang === 'zh' ? '订单付款由 BSC 链上交易核验。' : 'Payments are verified from BSC transactions.'}</div>
            {purchaseOrder && <div className="card"><div className="row"><div>{lang === 'zh' ? '订单号' : 'Order'}</div><div className="v">{purchaseOrder.orderNo}</div></div><div className="row"><div>{lang === 'zh' ? '金额' : 'Amount'}</div><div className="v">{purchaseOrder.amount} USDT</div></div><div className="row"><div>{lang === 'zh' ? '收款地址' : 'Recipient'}</div><div className="v" style={{ wordBreak: 'break-all' }}>{purchaseOrder.recipientAddress}</div></div><div className="row"><div>{lang === 'zh' ? '状态' : 'Status'}</div><div className="v">{purchaseOrder.status}</div></div>{purchaseOrder.status === 'pending' && <button className="btn primary" onClick={payPurchaseOrder}>{lang === 'zh' ? '使用钱包支付' : 'Pay with wallet'}</button>}</div>}
            {purchaseHistory.length > 0 && <div className="card"><div className="lbl">{lang === 'zh' ? '购买订单记录' : 'Purchase history'}</div>{purchaseHistory.map((order) => <div className="row" key={order.orderNo}><div>{order.orderNo} · V{order.level}</div><div className="v">{order.amount} USDT · {order.status}</div></div>)}</div>}
          </>
        )}

        {tab === 'mine' && (
          <>
            <div className="hd">
              <div className="pill">{shortAddr(u.walletAddress)}</div>
              <button className="langbtn" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}>{lang === 'zh' ? 'EN' : '中'}</button>
            </div>
            <div className="card">
              <div style={{ fontSize: 14, fontWeight: 600, wordBreak: 'break-all' }}>{u.walletAddress}</div>
              <div className="lbl" style={{ marginTop: 6 }}>{t('userId')}: {u.userNo} · {t('position')}: {u.position === 'A' ? t('positionA') : u.position === 'B' ? t('positionB') : t('root')}</div>
            </div>
            <div className="card">
              <div className="row"><div>{t('myInviteCode')}</div><div className="v gold" style={{ fontSize: 15, letterSpacing: 1 }}>{u.inviteCode || '—'}</div></div>
              <div className="row"><div>{t('walletAddress')}</div><div className="v">{shortAddr(u.walletAddress)}</div></div>
              <div className="row"><div>{t('language')}</div><div className="v">{lang === 'zh' ? '简体中文' : 'English'}</div></div>
              <div className="row"><div>{t('helpCenter')}</div><div className="v">—</div></div>
            </div>
            <button className="btn primary" onClick={() => { navigator.clipboard?.writeText(inviteLink); flash(t('copied')); }}>
              {t('copyInviteLink')}
            </button>
            <div className="info" style={{ wordBreak: 'break-all' }}>{inviteLink}</div>
            <button className="btn" onClick={() => { auth.disconnect(); flash(lang === 'zh' ? '已断开' : 'Disconnected'); }}>{t('disconnect')}</button>
            {isAdmin && <button className="btn primary" onClick={() => { location.hash = 'admin'; }}>{lang === 'zh' ? '进入管理后台' : 'Open admin console'}</button>}
            {isAdmin && <div className="card"><div className="lbl">{lang === 'zh' ? '后台查询' : 'Admin lookup'}</div><input value={adminQuery} onChange={(event) => setAdminQuery(event.target.value)} placeholder={lang === 'zh' ? '用户编号或交易哈希' : 'User ID or transaction hash'} /><button className="btn primary" onClick={searchAdmin}>{lang === 'zh' ? '查询关系与订单' : 'Search relations and orders'}</button>{adminResult && <pre className="admin-result">{JSON.stringify(adminResult, null, 2)}</pre>}</div>}
          </>
        )}

        {tab === 'earnings' && (
          <>
            <div className="hd" style={{ flexDirection: 'column', gap: 2, justifyContent: 'center' }}>
              <b style={{ fontSize: 17 }}>{lang === 'zh' ? '收益' : 'Earnings'}</b>
              <span style={{ fontSize: 11, color: '#9a8f88' }}>{lang === 'zh' ? '账号' : 'Account'} {u.userNo}</span>
            </div>
            <div className="card">
              <div className="lbl">{t('assets')}</div>
              <div className="assets-value">{assetsText}<small>USDT</small></div>
              <div className="kv">
                <div><div className="lbl">{t('available')}</div><b className="mint">{availableText}</b></div>
                <div><div className="lbl">{t('income')}</div><b>{incomeText}</b></div>
                <div><div className="lbl">{t('expense')}</div><b>{expenseText}</b></div>
              </div>
            </div>
            <div className="card">
              <button className="collapse-head" onClick={() => setEarningsOpen((open) => !open)}>
                <span className="lbl">{lang === 'zh' ? '收益明细' : 'Earnings details'}</span>
                <span className="collapse-arrow">{earningsOpen ? (lang === 'zh' ? '收起 ▾' : 'Hide ▾') : (lang === 'zh' ? `展开（${(dueData?.items?.length || 0) + (earningsData?.entries || []).filter((entry: any) => entry.entryType !== 'earning_first_purchase').length}笔）▸` : `Show (${(dueData?.items?.length || 0) + (earningsData?.entries || []).filter((entry: any) => entry.entryType !== 'earning_first_purchase').length}) ▸`)}</span>
              </button>
              {earningsOpen && (
                <>
                  {dueData?.items?.length > 0 ? (
                    <>
                      <div className="row" style={{ marginTop: 8 }}>
                        <div>{lang === 'zh' ? '首购分润合计' : 'First-purchase rebate'}</div>
                        <div className="v gold">{showAmount(Number(dueData.dueTotal) || 0)} USDT</div>
                      </div>
                      {dueData.items.map((item: any, i: number) => (
                        <div className="row" key={`${item.orderNo}-${item.key}-${i}`}>
                          <div>{lang === 'zh' ? '首购分润' : 'First-purchase'} · {item.buyerUserNo} · {lang === 'zh' ? `上${item.depth}` : `L${item.depth}`}</div>
                          <div className="v gold">+{item.amount} USDT</div>
                        </div>
                      ))}
                    </>
                  ) : null}
                  {(earningsData?.entries || []).filter((entry: any) => entry.entryType !== 'earning_first_purchase').map((entry: any, i: number) => (
                    <div className="row" key={entry.id || i}>
                      <div>
                        {entry.entryType === 'earning_upgrade_bonus' ? (lang === 'zh' ? '升级分润' : 'Upgrade bonus') : (entry.entryType || (lang === 'zh' ? '明细' : 'Entry'))}
                        {entry.sourceUserNo ? ` · ${entry.sourceUserNo}` : ''}{entry.depth ? ` · ${lang === 'zh' ? `上${entry.depth}` : `L${entry.depth}`}` : ''}
                      </div>
                      <div className={`v ${Number(entry.amount) >= 0 ? 'gold' : ''}`}>{Number(entry.amount) >= 0 ? '+' : ''}{showAmount(Number(entry.amount))} USDT</div>
                    </div>
                  ))}
                  {!dueData?.items?.length && !(earningsData?.entries || []).length && (
                    <div className="row"><div>{lang === 'zh' ? '暂无收益明细' : 'No earnings entries yet'}</div><div className="v">0 USDT</div></div>
                  )}
                  <div className="info">{lang === 'zh' ? '首购分润按已定稿口径（上1=50U，更深层按等级解锁），支付成功后自动入账；后续所有收益明细都会列在这里。' : 'All earnings entries are listed here; first-purchase rebates are credited automatically after payment.'}</div>
                </>
              )}
            </div>
            <button className="btn primary" onClick={openWithdraw}>{t('withdraw')}</button>
          </>
        )}
      </div>

      <div className="tabbar">
        {[['home', t('home')], ['community', t('community')], ['levels', t('levels')], ['earnings', lang === 'zh' ? '收益' : 'Earnings'], ['mine', t('mine')]].map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <Icon name={k} />{label}
          </button>
        ))}
      </div>

      {modal && (
        <div className="modal-mask" onClick={() => setModal(null)}>
          <div className="modal-sheet" onClick={(event) => event.stopPropagation()}>
            {modal === 'deposit' ? (
              <>
                <div className="modal-head"><b>{t('depositInfo')}</b><button className="modal-close" onClick={() => setModal(null)}>×</button></div>
                {depositConfig ? (
                  <>
                    <div className="copy-row">
                      <div><div className="lbl">{t('network')}</div><div className="copy-val">{depositConfig.networkMode === 'testnet' ? 'BSC Testnet' : 'BSC'} · Chain ID {depositConfig.chainId}</div></div>
                    </div>
                    <div className="copy-row">
                      <div style={{ minWidth: 0 }}><div className="lbl">USDT</div><div className="copy-val">{depositConfig.tokenAddress}</div></div>
                      <button className="copy-btn" onClick={() => { navigator.clipboard?.writeText(depositConfig.tokenAddress); flash(t('copied')); }}>{lang === 'zh' ? '复制' : 'Copy'}</button>
                    </div>
                    <div className="copy-row">
                      <div style={{ minWidth: 0 }}><div className="lbl">{lang === 'zh' ? '收款地址' : 'Deposit address'}</div><div className="copy-val">{depositConfig.recipientAddress}</div></div>
                      <button className="copy-btn" onClick={() => { navigator.clipboard?.writeText(depositConfig.recipientAddress); flash(t('copied')); }}>{lang === 'zh' ? '复制' : 'Copy'}</button>
                    </div>
                    <div className="modal-note">{t('depositNote')}</div>
                  </>
                ) : <div className="info">{lang === 'zh' ? '加载中…' : 'Loading…'}</div>}
              </>
            ) : modal === 'pay' ? (
              <>
                <div className="modal-head"><b>{lang === 'zh' ? '支付 NFT 订单' : 'Pay NFT order'}</b><button className="modal-close" onClick={() => setModal(null)}>×</button></div>
                {purchaseOrder ? (
                  <>
                    <div className="row"><div>{lang === 'zh' ? '订单号' : 'Order'}</div><div className="v">{purchaseOrder.orderNo}</div></div>
                    <div className="row"><div>{lang === 'zh' ? '目标星阶' : 'Target level'}</div><div className="v">{purchaseOrder.level ? 'V' + purchaseOrder.level : '—'}</div></div>
                    <div className="row"><div>{lang === 'zh' ? '应付金额' : 'Amount'}</div><div className="v">{purchaseOrder.amount} USDT</div></div>
                    <div className="row"><div>{lang === 'zh' ? '收款地址' : 'Recipient'}</div><div className="v" style={{ wordBreak: 'break-all' }}>{purchaseOrder.recipientAddress}</div></div>
                    <div className="row"><div>{lang === 'zh' ? '订单状态' : 'Status'}</div><div className="v">{purchaseOrder.status}</div></div>
                    {purchaseOrder.status === 'pending' ? (
                      <button className="btn primary" onClick={payPurchaseOrder}>{lang === 'zh' ? '使用钱包支付' : 'Pay with wallet'}</button>
                    ) : (
                      <div className="modal-note">{lang === 'zh' ? `当前订单状态：${purchaseOrder.status}` : `Current status: ${purchaseOrder.status}`}</div>
                    )}
                    <div className="modal-note">{lang === 'zh' ? '点击后将在钱包中发起 USDT 转账，链上确认后由服务端核验。' : 'Your wallet will send a USDT transfer; the server verifies it on-chain.'}</div>
                  </>
                ) : <div className="info">{lang === 'zh' ? '暂无待支付订单' : 'No pending order'}</div>}
              </>
            ) : (
              <>
                <div className="modal-head"><b>{t('withdrawRequest')}</b><button className="modal-close" onClick={() => setModal(null)}>×</button></div>
                <div className="row"><div>{t('available')}</div><div className="v mint">{availableText} USDT</div></div>
                <input inputMode="decimal" value={withdrawAmount} onChange={(event) => setWithdrawAmount(event.target.value)} placeholder={lang === 'zh' ? '提现金额' : 'Amount'} />
                <input value={withdrawAddress} onChange={(event) => setWithdrawAddress(event.target.value)} placeholder={lang === 'zh' ? '收款钱包地址' : 'Destination wallet'} />
                {withdrawGross > 0 && (
                  <div className="withdraw-fee-note">
                    {lang === 'zh' ? (
                      <>申请 <b>{withdrawGross}</b> U · 平台手续费 5%：<b>{withdrawFee}</b> U · 实际到账 <b className="mint">{withdrawNet}</b> U</>
                    ) : (
                      <>Request <b>{withdrawGross}</b> U · Platform fee 5%: <b>{withdrawFee}</b> U · You receive <b className="mint">{withdrawNet}</b> U</>
                    )}
                  </div>
                )}
                {withdrawBelowMin && <div className="modal-note" style={{ color: '#c0553f' }}>{lang === 'zh' ? `最低提现额度 ${minWithdraw} USDT，请把金额补到 ${minWithdraw} 以上` : `Minimum withdrawal is ${minWithdraw} USDT`}</div>}
                <button className="btn primary" onClick={requestWithdrawal} disabled={!earningsData || Number(earningsData.balances.available) < minWithdraw || !(withdrawGross >= minWithdraw)}>{lang === 'zh' ? '提交提现申请' : 'Submit withdrawal'}</button>
                <div className="modal-note">{lang === 'zh' ? `最低提现 ${minWithdraw} USDT 起。提现手续费固定 5%（归平台），审核通过后按净额链上付款；拒绝则全额退回可提现余额。` : `Minimum withdrawal ${minWithdraw} USDT. A fixed 5% platform fee applies; approved withdrawals are paid net on-chain; rejected requests are fully refunded.`}</div>
              </>
            )}
          </div>
        </div>
      )}
      <Toast msg={toast} />
    </div>
  );
}
