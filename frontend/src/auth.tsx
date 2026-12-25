import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { BrowserProvider, getAddress } from 'ethers';
import { API_BASE, BSC_CHAIN_ID, BSC_CHAIN_ID_HEX, BSC_NETWORK } from './config';

export type UserInfo = {
  id: string;
  userNo: string;
  walletAddress: string;
  status: string;
  level: number;
  inviteCode: string | null;
  inviterId: string | null;
  position: string | null;
  isFounder?: boolean;
  createdAt: string;
};

type AuthState = {
  address: string;
  chainId: number | null;
  user: UserInfo | null;
  connecting: boolean;
  wrongNetwork: boolean;
  error: string;
  connect: () => Promise<void>;
  refresh: () => Promise<UserInfo | null>;
  switchNetwork: () => Promise<void>;
  disconnect: () => void;
};

const AuthContext = createContext<AuthState>(null as any);

export async function api(path: string, options?: RequestInit) {
  const res = await fetch(API_BASE + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'request failed');
  return data;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState('');
  const [chainId, setChainId] = useState<number | null>(null);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [wrongNetwork, setWrongNetwork] = useState(false);
  const [error, setError] = useState('');
  const connectPending = useRef(false);
  const userRef = useRef<UserInfo | null>(null);
  useEffect(() => { userRef.current = user; }, [user]);

  const eth = () => (window as any).ethereum;

  // 用 JWT 识别已有账户
  const restore = async () => {
    const token = localStorage.getItem('artist_token');
    if (!token) return;
    try {
      const me = await api('/auth/me', { headers: { Authorization: 'Bearer ' + token } });
      setUser(me);
      setAddress(me.walletAddress);
      sessionStorage.removeItem('artist_dev_boot');
    } catch {
      localStorage.removeItem('artist_token');
    }
  };

  // 重新拉取最新用户信息（尤其升级后的 level），用于支付成功/进入等级页后立即点亮
  const refresh = async (): Promise<UserInfo | null> => {
    const token = localStorage.getItem('artist_token');
    if (!token) return null;
    try {
      const me = await api('/auth/me', { headers: { Authorization: 'Bearer ' + token } });
      setUser(me);
      setAddress(me.walletAddress);
      return me;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    restore();
    const provider = eth();
    if (!provider?.on) return;
    const onAccounts = (accounts: string[]) => {
      // 钱包锁定/暂时没有授权账户时保持现有登录态，避免支付过程中被踢回落地页
      if (!accounts.length) return;
      setAddress(accounts[0]);
      const current = userRef.current;
      // 切到的正好是当前登录账号的钱包：保持登录（支付前切换/解锁钱包很常见）
      if (current && String(current.walletAddress).toLowerCase() === accounts[0].toLowerCase()) return;
      // 切到其它账号才需要重新登录
      setUser(null);
      localStorage.removeItem('artist_token');
    };
    const onChain = (hex: string) => {
      const id = parseInt(hex, 16);
      setChainId(id);
      setWrongNetwork(id !== BSC_CHAIN_ID);
    };
    provider.on('accountsChanged', onAccounts);
    provider.on('chainChanged', onChain);
    return () => {
      provider.removeListener?.('accountsChanged', onAccounts);
      provider.removeListener?.('chainChanged', onChain);
    };
  }, []);

  const connect = async () => {
    if (connectPending.current) return;
    connectPending.current = true;
    setConnecting(true);
    setError('');
    try {
      const provider = eth();
      if (!provider) {
        setError('no_wallet');
        return;
      }
      let accounts = await provider.request({ method: 'eth_accounts' }).catch(() => []);
      if (!accounts || !accounts.length) accounts = await provider.request({ method: 'eth_requestAccounts' });
      const addr = getAddress(accounts[0]);
      setAddress(addr);

      const hex = await provider.request({ method: 'eth_chainId' });
      const id = parseInt(hex, 16);
      setChainId(id);
      if (id !== BSC_CHAIN_ID) {
        setWrongNetwork(true);
        return;
      }
      setWrongNetwork(false);

      // EIP-4361 签名登录：先取 nonce，再让钱包签名服务端返回的完整消息
      const nonceResp = await api('/auth/nonce', {
        method: 'POST',
        body: JSON.stringify({ address: addr }),
      });
      const webProvider = new BrowserProvider(provider);
      const signer = await webProvider.getSigner();
      const signature = await signer.signMessage(nonceResp.message);
      // 邀请码来自邀请链接 ?ref=CODE；仅首次建号时由服务端绑定
      const ref = new URLSearchParams(location.search).get('ref') || undefined;
      const loginResp = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ address: addr, signature, nonce: nonceResp.nonce, ref }),
      });
      localStorage.setItem('artist_token', loginResp.accessToken);
      setUser(loginResp.user);
    } catch (e: any) {
      const msg = String(e?.message || 'connect_failed');
      setError(msg.toLowerCase().includes('already pending')
        ? '钱包里有未处理的授权请求：请先打开钱包关闭旧弹窗，再重新连接'
        : msg);
    } finally {
      connectPending.current = false;
      setConnecting(false);
    }
  };

  const switchNetwork = async () => {
    const provider = eth();
    if (!provider) return;
    try {
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: BSC_CHAIN_ID_HEX }] });
      setWrongNetwork(false);
      setChainId(BSC_CHAIN_ID);
    } catch (e: any) {
      // 4902 = 链未添加，尝试添加
      if (e?.code === 4902) {
        await provider.request({ method: 'wallet_addEthereumChain', params: [BSC_NETWORK] });
        setWrongNetwork(false);
        setChainId(BSC_CHAIN_ID);
      } else {
        setError(e?.message || 'switch_failed');
      }
    }
  };

  const disconnect = () => {
    setAddress('');
    setUser(null);
    setChainId(null);
    localStorage.removeItem('artist_token');
  };

  return (
    <AuthContext.Provider value={{ address, chainId, user, connecting, wrongNetwork, error, connect, refresh, switchNetwork, disconnect }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
