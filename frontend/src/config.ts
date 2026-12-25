export const API_BASE = __API_BASE__;
export const AUTH_DOMAIN = __AUTH_DOMAIN__;

// Set VITE_CHAIN_ID=97 only in a separate BSC testnet frontend build.
export const BSC_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || '56');
export const BSC_CHAIN_ID_HEX = '0x' + BSC_CHAIN_ID.toString(16);
const isTestnet = BSC_CHAIN_ID === 97;

export const BSC_NETWORK = {
  chainId: BSC_CHAIN_ID_HEX,
  chainName: isTestnet ? 'BNB Smart Chain Testnet' : 'BNB Smart Chain Mainnet',
  nativeCurrency: { name: isTestnet ? 'Test BNB' : 'BNB', symbol: isTestnet ? 'tBNB' : 'BNB', decimals: 18 },
  rpcUrls: [isTestnet ? 'https://bsc-testnet-dataseed.bnbchain.org' : 'https://bsc-dataseed.bnbchain.org'],
  blockExplorerUrls: [isTestnet ? 'https://testnet.bscscan.com' : 'https://bscscan.com'],
};

export function shortAddr(addr?: string): string {
  if (!addr) return '';
  return addr.slice(0, 6) + '…' + addr.slice(-4);
}
