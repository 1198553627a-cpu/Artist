import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5181,
  },
  // 后端 API 地址：开发环境直连本机 8787；线上同域部署留空（走相对路径）
  define: {
    __API_BASE__: JSON.stringify(env.VITE_API_BASE ?? 'http://localhost:8787'),
    __AUTH_DOMAIN__: JSON.stringify(env.VITE_AUTH_DOMAIN || 'localhost'),
  },
  };
});
