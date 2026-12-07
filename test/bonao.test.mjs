import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAdmin } from '../bonao/admin.mjs';
import { passages, rank } from '../bonao/search.mjs';
import { allowed } from '../bonao/guard.mjs';
import { defaults } from '../roster.mjs';
import * as routines from '../routines.mjs';
import * as mcp from '../mcp.mjs';
import { md } from '../src/md.js';
import { onEnter } from '../src/enter.js';
import { codexArgs, geminiPolicy, cleanModel } from '../bonao/providers.mjs';

const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

function setup(t) {
  const dir = tmp(t), brain = path.join(dir, 'brain'), cfg = { name: 'A' };
  const admin = createAdmin({ brain, cfg, agents: defaults(), reload() {}, rebuild: async () => {}, agentsFile: path.join(dir, 'agents.json'), configFile: path.join(dir, 'config.json') });
  return { dir, brain, cfg, admin };
}

test('nạp tài liệu: có liên kết trong mục lục, không trùng tên ghi chú sẵn có', async t => {
  const { brain, cfg, admin } = setup(t);
  await admin.saveProfile({ name: 'Quán Mộc', about: 'Bán cà phê', voice: '', rules: '' });
  assert.equal(cfg.name, 'Quán Mộc');
  assert.equal(admin.profile().about, 'Bán cà phê');
  assert.equal((await admin.addDoc('voice', 'x')).title, 'voice (2)');
  assert.equal((await admin.addDoc('../../Bảng [giá]', 'y')).title, 'Bảng giá');
  assert.match(fs.readFileSync(path.join(brain, '00-Meta', 'index.md'), 'utf8'), /\[\[Bảng giá\]\]/);
});

test('chỉnh agent ghi vào file riêng, về mặc định thì xoá', t => {
  const { dir, admin } = setup(t);
  const id = defaults()[0].id, file = path.join(dir, 'agents.json');
  admin.saveAgent(id, { name: 'LỄ TÂN', brief: 'ngắn gọn' });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).agents[0].brief, 'ngắn gọn');
  admin.saveAgent(id, null);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).agents, []);
});

test('tìm đúng đoạn trong tài liệu dài, gõ không dấu', () => {
  const index = new Map([['So tay', 'Quy định nghỉ phép.\n\n'.repeat(3000) + 'Phí giao hàng nội thành là 25.000 đồng.']]);
  assert.match(passages(index, ['So tay'], 'phi giao hang', 5000), /25\.000/);
  assert.equal(rank('khong-co-gi', [{ id: 'a', text: 'b' }]).length, 0);
});

test('chặn trang web lạ và Host giả', () => {
  const req = (method, headers) => ({ method, socket: { localPort: 4520 }, headers: { host: 'localhost:4520', ...headers } });
  assert.ok(allowed(req('GET', {})));
  assert.ok(allowed(req('POST', { origin: 'http://localhost:4520' })));
  assert.ok(!allowed(req('POST', { origin: 'https://evil.example' })));
  assert.ok(!allowed(req('DELETE', { 'sec-fetch-site': 'cross-site' })));
  assert.ok(!allowed(req('GET', { host: 'evil.example' })));
});

test('lưu routine giữ nguyên team', t => {
  const brain = tmp(t);
  routines.save(brain, [{ id: 'a', dept: 'fin', agent: 'x', title: 't', text: 't', when: {}, needsOk: true, paused: false, team: true }]);
  assert.equal(JSON.parse(fs.readFileSync(routines.file(brain), 'utf8')).routines[0].team, true);
});

test('mở và đóng phòng ban, lưu vào cấu hình', t => {
  const { dir, cfg, admin } = setup(t);
  cfg.departments = [];
  assert.ok(admin.departments().every(d => !d.open));
  admin.setDepartment('sales', true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).departments, ['sales']);
  admin.setDepartment('sales', false);
  assert.deepEqual(cfg.departments, []);
});

test('CLI khác Claude bị khoá: không chạy lệnh, không đọc cấu hình máy, Gemini cấm mọi công cụ', () => {
  const codex = codexArgs({ web: false, model: '', out: '/tmp/x' }).join(' ');
  for (const part of ['--sandbox read-only', '--ignore-user-config', '--disable shell_tool', '--disable unified_exec', 'web_search="disabled"']) assert.ok(codex.includes(part), part);
  assert.ok(codexArgs({ web: true, model: 'm', out: 'o' }).includes('web_search="live"'));
  assert.doesNotMatch(geminiPolicy(false), /allow/);
  assert.equal(geminiPolicy(true).match(/decision = "allow"/g).length, 1);
  assert.equal(cleanModel('--dangerously-bypass-approvals-and-sandbox'), '');
  assert.equal(cleanModel('gpt-5.5'), 'gpt-5.5');
});

test('chỉ chọn được CLI đã cài, lựa chọn lưu vào file cấu hình', t => {
  const dir = tmp(t), cfg = {}, configFile = path.join(dir, 'config.json');
  const admin = createAdmin({ brain: dir, cfg, agents: defaults(), reload() {}, rebuild: async () => {}, configFile, isInstalled: bin => bin !== 'gemini' });
  assert.equal(admin.providers().current, 'claude');
  assert.throws(() => admin.setProvider('gemini'), /chưa cài/);
  assert.throws(() => admin.setProvider('__proto__'), /Không có/);
  assert.throws(() => admin.setProvider('codex', '-c x'), /không hợp lệ/);
  admin.setProvider('codex', 'gpt-5.5');
  assert.deepEqual(JSON.parse(fs.readFileSync(configFile, 'utf8')), { provider: 'codex', providerModels: { codex: 'gpt-5.5' } });
});

test('Supabase: chỉ đọc, bỏ cột mật khẩu, key không lộ ra và không đi sang địa chỉ khác', async t => {
  const dir = tmp(t), brain = path.join(dir, 'brain'), file = path.join(dir, 'sb.json'), calls = [];
  const rows = [{ ten: 'Cà phê', gia: 25000, password_hash: 'x', ghi_chu: '[[voice]]' }];
  const fetcher = async (url, opts) => { calls.push([url, opts]); return Response.json(url.includes('offset=0') ? rows : []); };
  const admin = createAdmin({ brain, cfg: {}, agents: defaults(), reload() {}, rebuild: async () => {}, supabaseFile: file, fetcher });
  const key = 'sb_secret_0123456789';
  const state = admin.setSupabase({ url: 'https://supabase.com/dashboard/project/abcd', key, tables: 'san_pham' });
  assert.equal(state.url, 'https://abcd.supabase.co');
  assert.ok(!JSON.stringify(state).includes(key));
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.throws(() => admin.setSupabase({ url: 'https://evil.example', key: '', tables: '' }), /nhập key/);
  assert.throws(() => admin.setSupabase({ url: 'http://evil.example', key }), /https/);
  assert.throws(() => admin.setSupabase({ url: state.url, tables: '../x' }), /Tên bảng/);

  await admin.syncSupabase();
  const note = fs.readFileSync(path.join(brain, '95-Supabase', 'supabase-san_pham.md'), 'utf8');
  assert.match(note, /ten: Cà phê \| gia: 25000 \| ghi_chu: voice/);
  assert.doesNotMatch(note, /password_hash/);
  assert.match(fs.readFileSync(path.join(brain, '00-Meta', 'index.md'), 'utf8'), /\[\[supabase-san_pham\]\]/);
  assert.ok(calls.every(([url, o]) => url.startsWith('https://abcd.supabase.co/rest/v1/') && !o.method && !o.headers.authorization && o.redirect === 'error'));

  await admin.dropSupabase();
  assert.ok(!fs.existsSync(file) && !fs.existsSync(path.join(brain, '95-Supabase', 'supabase-san_pham.md')));
});

test('Gmail chỉ đọc: chỉ cấp lệnh đọc, chặn lệnh gửi, connector khác và WebFetch', () => {
  mcp.configure({ mcp: { allow: ['Gmail'], readOnly: { Gmail: ['search_threads', 'get_thread'] } }, tools: { web: true, browser: false } });
  mcp.fromInit({ mcp_servers: [{ name: 'claude.ai Gmail', status: 'connected' }, { name: 'claude.ai Slack', status: 'connected' }], tools: [] });
  const args = mcp.permissionArgs(true);
  const value = flag => args[args.indexOf(flag) + 1].split(',');
  assert.deepEqual(value('--allowedTools'), ['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread', 'WebSearch']);
  for (const t of ['mcp__claude_ai_Gmail__send_message', 'mcp__claude_ai_Gmail__trash_thread', 'mcp__claude_ai_Slack', 'WebFetch', 'Bash']) assert.ok(value('--disallowedTools').includes(t), t);
  assert.deepEqual(value('--tools'), ['WebSearch']);
  assert.ok(!mcp.permissionArgs(false).includes('--allowedTools'));
  assert.ok(mcp.permissionArgs(false).includes('--strict-mcp-config'));
});

test('Markdown trong chat: danh sách, bảng, in đậm; không chèn được HTML', () => {
  assert.equal(md('Có:\n\n- **A:** x\n- b\n\n1. một'), '<p>Có:</p><ul><li><b>A:</b> x</li><li>b</li></ul><ol><li>một</li></ol>');
  assert.match(md('| a | b |\n|---|---|\n| 1 | 2 |'), /<th>a<\/th><th>b<\/th><\/tr><tr><td>1<\/td>/);
  assert.doesNotMatch(md('<img src=x onerror=alert(1)> `<b>` | <script>'), /<img|<script/);
  assert.equal(md('`a**b**` 2 * 3 * 4'), '<p><code>a**b**</code> 2 * 3 * 4</p>');
});

test('Enter khi đang gõ dấu: bộ gõ chèn lại chữ cuối theo thứ tự nào cũng chỉ gửi một lần', async () => {
  const wait = () => new Promise(r => setTimeout(r, 90));
  const box = () => { const b = { value: '', sent: [], addEventListener: (_, fn) => { b.end = fn; } }; return b; };
  const press = (b, isComposing) => onEnter({ target: b, isComposing }, () => { if (b.value.trim()) b.sent.push(b.value.trim()); b.value = ''; });
  // đang ghép → ghép xong → Enter thứ hai (Chrome trên Mac)
  let b = box(); b.value = 'kiến thức gì'; press(b, true); b.end(); press(b, false); await wait();
  assert.deepEqual(b.sent, ['kiến thức gì']);
  // gửi trước, bộ gõ chèn lại chữ cuối, rồi Enter nữa
  b = box(); b.value = 'kiến thức gì'; press(b, false); b.value = 'gì'; press(b, false); await wait();
  assert.deepEqual([b.sent, b.value], [['kiến thức gì'], '']);
  // chèn lại mà không có Enter: ô phải trống
  b = box(); b.value = 'kiến thức gì'; press(b, false); b.value = 'gì'; await wait();
  assert.equal(b.value, '');
  // gửi không được, chữ còn trong ô: không được xoá mất
  b = box(); b.value = 'giữ nguyên'; onEnter({ target: b }, () => {}); await wait();
  assert.equal(b.value, 'giữ nguyên');
});
