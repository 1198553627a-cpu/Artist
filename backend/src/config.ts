export default () => ({
  port: parseInt(process.env.PORT || '8787', 10),
  db: {
    // 线上托管数据库（Neon 等）直接给一条 DATABASE_URL，优先于下面的分项配置
    url: process.env.DATABASE_URL || '',
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'artist',
    synchronize: process.env.DB_SYNCHRONIZE || 'true',
  },
  auth: {
    jwtSecret: process.env.JWT_SECRET || 'artist-dev-secret-change-me',
    // 签名登录绑定的域名，防重放的关键。生产环境必须改成真实域名。
    domain: process.env.AUTH_DOMAIN || 'localhost',
    // 签名消息里给钱包展示的网址；线上用 https://xxx.onrender.com
    uri: process.env.AUTH_URI || '',
    chainId: parseInt(process.env.CHAIN_ID || '56', 10),
    nonceTtlSeconds: parseInt(process.env.NONCE_TTL || '300', 10),
    jwtTtlSeconds: parseInt(process.env.JWT_TTL || '86400', 10),
  },
  purchase: {
    networkMode: process.env.BSC_NETWORK_MODE || 'mainnet',
    chainId: parseInt(process.env.PAYMENT_CHAIN_ID || '56', 10),
    recipientAddress: process.env.PAYMENT_RECIPIENT_ADDRESS || '',
    payoutAddress: process.env.PLATFORM_PAYOUT_ADDRESS || '',
    usdtAddress: process.env.BSC_USDT_ADDRESS || '',
    rpcUrl: process.env.BSC_RPC_URL || '',
    usdtDecimals: parseInt(process.env.BSC_USDT_DECIMALS || '18', 10),
    confirmations: parseInt(process.env.PAYMENT_CONFIRMATIONS || '12', 10),
    orderTtlMinutes: parseInt(process.env.PURCHASE_ORDER_TTL_MINUTES || '30', 10),
  },
  admin: {
    walletAddresses: (process.env.ADMIN_WALLET_ADDRESSES || '').split(',').map((address) => address.trim().toLowerCase()).filter(Boolean),
  },
  earnings: {
    automationEnabled: process.env.EARNINGS_AUTOMATION_ENABLED || 'false',
  },
});
