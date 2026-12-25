// 线上首次启动用：连上空数据库时自动建表；库里已有表则什么都不做。
// 只在 DATABASE_URL 存在时生效（本地嵌入式 PG 开发不受影响）。
// 用法：node backend/scripts/ensure-schema.js（需要先 npm run build 出 dist）
require('reflect-metadata');
const path = require('path');
const { DataSource } = require('typeorm');

const url = process.env.DATABASE_URL;
if (!url) {
  console.log('[ensure-schema] 未设置 DATABASE_URL，跳过');
  process.exit(0);
}

const distDir = path.join(__dirname, '..', 'dist');
function loadEntities(file) {
  const mod = require(path.join(distDir, 'entities', file));
  return Object.values(mod).filter((v) => typeof v === 'function');
}
const entities = [
  ...loadEntities('user.entity.js'),
  ...loadEntities('login-nonce.entity.js'),
  ...loadEntities('purchase-order.entity.js'),
  ...loadEntities('earnings.entity.js'),
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ds = new DataSource({
      type: 'postgres',
      url,
      ssl: { rejectUnauthorized: false },
      entities,
      synchronize: false,
      logging: false,
    });
    try {
      await ds.initialize();
      const rows = await ds.query("select to_regclass('public.users') as t");
      if (rows[0] && rows[0].t) {
        console.log('[ensure-schema] 已存在数据表，跳过建表');
      } else {
        console.log('[ensure-schema] 空数据库，开始建表...');
        await ds.synchronize(false);
        console.log('[ensure-schema] 建表完成');
      }
      await ds.destroy();
      return;
    } catch (e) {
      lastErr = e;
      try { await ds.destroy(); } catch {}
      console.error(`[ensure-schema] 第 ${attempt} 次连接失败: ${e.message}`);
      if (attempt < 3) await sleep(3000);
    }
  }
  throw lastErr;
}

main().catch((e) => {
  console.error('[ensure-schema] 失败:', e.message);
  process.exit(1);
});
