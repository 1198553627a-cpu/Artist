// 修复 @embedded-postgres/windows-x64 的 ESM bug：
// 该包 dist/index.js 用了 __dirname 但被当 ESM 加载，导致 ReferenceError。
// 这里补上基于 import.meta.url 的 __dirname 定义。npm install 后运行一次即可。
import fs from 'fs';
import path from 'path';

const target = path.resolve('node_modules/@embedded-postgres/windows-x64/dist/index.js');
const fixed = `import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const pg_ctl = path.resolve(__dirname, '..', 'native', 'bin', 'pg_ctl.exe');
export const initdb = path.resolve(__dirname, '..', 'native', 'bin', 'initdb.exe');
export const postgres = path.resolve(__dirname, '..', 'native', 'bin', 'postgres.exe');
`;

try {
  if (!fs.existsSync(target)) {
    console.log('跳过：windows-x64 二进制包未安装');
    process.exit(0);
  }
  fs.writeFileSync(target, fixed, 'utf8');
  console.log('已修复 embedded-postgres windows-x64 ESM __dirname 问题');
} catch (e) {
  console.error('补丁失败:', e.message);
  process.exit(1);
}
