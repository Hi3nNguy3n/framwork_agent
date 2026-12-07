// Chọn CLI chạy agent: Claude, Codex hoặc Gemini. Claude chạy trong serve.mjs (đủ model, connector, mức dùng);
// file này chạy hai CLI còn lại. Agent chỉ được trả lời và (nếu bật) tìm web, không chạy lệnh, không ghi file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const PROVIDERS = {
  claude: { name: 'Claude', bin: 'claude', login: 'claude', note: 'Đầy đủ tính năng: chọn model, connector, Chrome, đồng hồ mức dùng.' },
  codex: { name: 'Codex', bin: 'codex', login: 'codex login', note: 'Trả lời và tìm web. Không có connector. Codex vẫn mở được file ảnh trên máy này.' },
  gemini: { name: 'Gemini', bin: 'gemini', login: 'gemini', note: 'Trả lời và tìm web. Không có connector. Bản thử nghiệm, chưa chạy thử thực tế.' },
};
export const providerOf = cfg => Object.hasOwn(PROVIDERS, cfg.provider) ? cfg.provider : 'claude';
export const installed = (bin, dirs = (process.env.PATH || '').split(path.delimiter)) => dirs.some(d => {
  try { fs.accessSync(path.join(d, bin), fs.constants.X_OK); return true; } catch { return false; }
});
// tên model đi thẳng vào dòng lệnh, nên không được bắt đầu bằng "-"
export const cleanModel = m => /^[A-Za-z0-9][\w.:/-]{0,63}$/.test(String(m || '').trim()) ? String(m).trim() : '';

const CODEX_OFF = ['shell_tool', 'unified_exec', 'apps', 'plugins', 'browser_use', 'browser_use_external', 'in_app_browser', 'computer_use', 'multi_agent', 'hooks', 'image_generation', 'memories'];
export const codexArgs = ({ web, model, out }) => ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules',
  ...CODEX_OFF.flatMap(f => ['--disable', f]), '-c', `web_search="${web ? 'live' : 'disabled'}"`, '--color', 'never', ...(model ? ['-m', model] : []), '-o', out, '-'];

export const geminiArgs = ({ model, policy }) => ['--output-format', 'json', '--admin-policy', policy, '-e', 'none', '--allowed-mcp-server-names', '__none__', '--skip-trust', ...(model ? ['-m', model] : [])];
// cấm mọi công cụ; luật cho phép tìm web có độ ưu tiên cao hơn
export const geminiPolicy = web => '[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 100\n' +
  (web ? '\n[[rule]]\ntoolName = "google_web_search"\ndecision = "allow"\npriority = 200\n' : '');

export function explain(provider, text) {
  const p = PROVIDERS[provider];
  if (/401|unauthorized|invalid_refresh_token|not logged in|sign in|auth(entication)? (method|required|failed)/i.test(text))
    return `${p.name} chưa đăng nhập hoặc phiên đã hết hạn. Mở terminal, chạy: ${provider === 'codex' ? 'codex logout rồi ' : ''}${p.login}`;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  return `${p.name} lỗi: ${(lines.findLast(l => /error/i.test(l)) || lines.at(-1) || 'không rõ').slice(0, 300)}`;
}

function exec(bin, args, { cwd, env, input, timeout }) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${bin} chạy quá ${timeout / 1000} giây`)); }, timeout);
    p.stdout.setEncoding('utf8').on('data', d => { stdout += d; });
    p.stderr.setEncoding('utf8').on('data', d => { stderr += d; });
    p.stdin.on('error', () => {}); // CLI thoát sớm: lỗi thật nằm ở mã thoát
    p.on('error', e => { clearTimeout(timer); reject(new Error(e.code === 'ENOENT' ? `Chưa cài ${bin} CLI` : e.message)); });
    p.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    p.stdin.end(input);
  });
}

/** Một lượt hỏi Codex hoặc Gemini, trong thư mục tạm rỗng. */
export async function askOther(provider, system, user, { web = false, model = '', timeout = 300000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-run-'));
  try {
    const cwd = path.join(dir, 'cwd');
    fs.mkdirSync(cwd);
    const env = { ...process.env }; delete env.CLAUDECODE;
    const file = (name, text) => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
    let text = '';
    if (provider === 'codex') {
      const out = path.join(dir, 'answer.txt');
      const r = await exec('codex', codexArgs({ web, model: cleanModel(model), out }), { cwd, env, timeout, input: `${system}\n\n---\n\n${user}` });
      if (r.code !== 0) throw new Error(explain(provider, r.stderr + r.stdout));
      text = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    } else if (provider === 'gemini') {
      env.GEMINI_SYSTEM_MD = file('system.md', system);
      const r = await exec('gemini', geminiArgs({ model: cleanModel(model), policy: file('policy.toml', geminiPolicy(web)) }), { cwd, env, timeout, input: user });
      let j; try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch { throw new Error(explain(provider, r.stderr + r.stdout)); }
      if (r.code !== 0 || j.error) throw new Error(explain(provider, j.error?.message || r.stderr));
      text = j.response || '';
    } else throw new Error(`Không có nhà cung cấp "${provider}"`);
    if (!text.trim()) throw new Error(`${PROVIDERS[provider].name} không trả lời`);
    return text.trim();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
