// 启动时自动加载项目根目录 .env（不覆盖已有环境变量）。
// 必须作为 server.js 的第一个 import，保证在读取 process.env 的模块之前执行。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 优先 cwd（npm start 总是项目根），兜底 src/ 的上级目录（项目根）
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const candidates = [path.join(process.cwd(), '.env'), path.join(ROOT, '.env')];
const ENV_PATH = candidates.find((p) => fs.existsSync(p));

function parseEnvLine(line) {
  const s = line.trim();
  if (!s || s.startsWith('#')) return null;
  const m = s.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) return null;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
    if (v.includes('\\n')) v = v.replace(/\\n/g, '\n');
  } else {
    v = v.replace(/\s+#.*$/, ''); // 行尾注释
  }
  return [m[1], v];
}

try {
  if (ENV_PATH) {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
      const kv = parseEnvLine(line);
      if (kv && process.env[kv[0]] === undefined) process.env[kv[0]] = kv[1];
    }
  }
} catch { /* .env 解析失败不阻塞启动 */ }
