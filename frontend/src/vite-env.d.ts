/// <reference types="vite/client" />

declare const __API_BASE__: string;
declare const __AUTH_DOMAIN__: string;

interface Window {
  ethereum?: {
    request: (args: { method: string; params?: any[] }) => Promise<any>;
    on?: (event: string, cb: (...args: any[]) => void) => void;
    removeListener?: (event: string, cb: (...args: any[]) => void) => void;
    isMetaMask?: boolean;
    isTokenPocket?: boolean;
    isTrust?: boolean;
  };
}
