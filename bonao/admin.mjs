// Trang quản trị: thiết lập bộ não, nạp tài liệu, chỉnh 35 chỗ ngồi.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../config.mjs';
import { LOCAL, defaults } from '../roster.mjs';
import { readVault } from '../graph-build.mjs';
import { DEPTS, DEPT_KEYS } from '../src/data.js';
import { extractText } from './extract.mjs';
import { httpError } from './errors.mjs';
import { PROVIDERS, providerOf, installed, cleanModel } from './providers.mjs';
import * as supabase from './supabase.mjs';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PAGES = { '/admin': ['admin.html', 'text/html'], '/admin/admin.js': ['admin.js', 'text/javascript'], '/admin/admin.css': ['admin.css', 'text/css'] };
const DOCS = '90-Tai-lieu';
// ba ghi chú mà mọi agent đều đọc
const PROFILE = {
  about: ['10-Business/business-model.md', 'Doanh nghiệp'],
  voice: ['20-Brand/voice.md', 'Giọng văn'],
  rules: ['CLAUDE.md', 'Quy tắc bắt buộc'],
};
const AGENT_FIELDS = ['name', 'role', 'does', 'brief', 'model'];

const readText = p => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
const readJSON = (p, fallback) => { const t = readText(p); if (!t) return fallback; try { return JSON.parse(t); } catch { throw httpError(500, `${path.basename(p)} không phải JSON hợp lệ, sửa file trước`); } };
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

export function createAdmin({ brain, cfg, agents, reload, rebuild, tryRun, isInstalled = installed, fetcher = fetch, supabaseFile = path.join(ROOT, 'supabase.local.json'), agentsFile = LOCAL, configFile = path.join(ROOT, 'office.config.local.json') }) {
  const docsDir = path.join(brain, DOCS);
  const docPath = id => {
    if (typeof id !== 'string' || id !== path.basename(id) || id.startsWith('.') || !id.endsWith('.md')) throw httpError(400, 'Tên tài liệu không hợp lệ');
    return path.join(docsDir, id);
  };

  function profile() {
    const out = { name: cfg.name };
    for (const [key, [file]] of Object.entries(PROFILE)) out[key] = readText(path.join(brain, file)).replace(/^#[^\n]*\n+/, '').trim();
    return out;
  }
  function saveProfile(input) {
    const name = String(input.name || '').trim().slice(0, 80);
    if (name) {
      write(configFile, JSON.stringify({ ...readJSON(configFile, {}), name }, null, 2) + '\n');
      cfg.name = name;
    }
    for (const [key, [file, title]] of Object.entries(PROFILE)) {
      const text = String(input[key] || '').trim().slice(0, 4000);
      write(path.join(brain, file), `# ${title}\n\n${text}\n`);
    }
    return rebuild();
  }

  const list = () => !fs.existsSync(docsDir) ? [] : fs.readdirSync(docsDir).filter(f => f.endsWith('.md') && !f.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, 'vi')).map(f => ({ id: f, title: f.slice(0, -3), chars: readText(path.join(docsDir, f)).length }));

  // Brain 3D chỉ vẽ ghi chú có [[liên kết]], nên mục lục trỏ tới từng tài liệu.
  function writeIndex() {
    const tables = (readJSON(supabaseFile, {}).synced?.tables || []).map(t => supabase.noteName(t.table));
    const links = [...list().map(d => d.title), ...tables].map(n => `- [[${n}]]`).join('\n');
    write(path.join(brain, '00-Meta', 'index.md'), `# Mục lục\n\n- [[business-model]]\n- [[voice]]\n${links}\n`);
    return rebuild();
  }

  async function addDoc(title, text) {
    const body = String(text || '').trim();
    if (!body) throw httpError(400, 'Tài liệu không có nội dung');
    const base = String(title || '').normalize('NFC').replace(/[\\/:*?"<>|#^[\]\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+/, '').trim().slice(0, 60) || 'Tài liệu';
    // ghi chú được tra theo tên, nên tên phải khác mọi ghi chú đang có
    const taken = new Set([...readVault(brain).notes.keys()].map(n => n.toLowerCase()));
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()) || fs.existsSync(path.join(docsDir, `${name}.md`)); n++) name = `${base} (${n})`;
    write(path.join(docsDir, `${name}.md`), body + '\n');
    await writeIndex();
    return { id: `${name}.md`, title: name, chars: body.length };
  }
  const readDoc = id => { const t = readText(docPath(id)); if (!t) throw httpError(404, 'Không có tài liệu này'); return t; };

  function agentList() {
    reload();
    const base = defaults();
    return agents.map(a => ({ id: a.id, dept: a.department, department: DEPTS[a.department].name, lead: a.lead, ...Object.fromEntries(AGENT_FIELDS.map(k => [k, a[k] || ''])),
      changed: AGENT_FIELDS.some(k => (a[k] || '') !== (base.find(d => d.id === a.id)[k] || '')) }));
  }
  function saveAgent(id, input) {
    if (!agents.some(a => a.id === id)) throw httpError(404, 'Không có agent này');
    const doc = readJSON(agentsFile, { agents: [] });
    const rest = (doc.agents || []).filter(a => a.id !== id);
    if (input) {
      const prev = (doc.agents || []).find(a => a.id === id) || {};
      const entry = { ...prev, id };
      for (const k of AGENT_FIELDS) if (typeof input[k] === 'string') entry[k] = input[k].trim();
      if (!entry.name) delete entry.name;
      rest.push(entry);
    }
    write(agentsFile, JSON.stringify({ ...doc, agents: rest }, null, 2) + '\n');
    reload();
    return agentList().find(a => a.id === id);
  }

  function departments() {
    const open = Array.isArray(cfg.departments) ? cfg.departments : DEPT_KEYS;
    return DEPT_KEYS.map(id => ({ id, name: DEPTS[id].name, open: open.includes(id) }));
  }
  function setDepartment(id, open) {
    if (!DEPT_KEYS.includes(id)) throw httpError(404, 'Không có phòng ban này');
    const next = departments().filter(d => d.id === id ? open === true : d.open).map(d => d.id);
    write(configFile, JSON.stringify({ ...readJSON(configFile, {}), departments: next }, null, 2) + '\n');
    cfg.departments = next;
    return departments();
  }

  const providers = () => ({ current: providerOf(cfg), list: Object.entries(PROVIDERS).map(([id, p]) =>
    ({ id, name: p.name, note: p.note, login: p.login, installed: isInstalled(p.bin), model: cfg.providerModels?.[id] || '' })) });
  function setProvider(id, model) {
    if (!Object.hasOwn(PROVIDERS, id)) throw httpError(404, 'Không có nhà cung cấp này');
    if (!isInstalled(PROVIDERS[id].bin)) throw httpError(400, `Máy này chưa cài ${PROVIDERS[id].name} CLI`);
    const patch = { provider: id };
    if (id !== 'claude') {
      const m = String(model || '').trim();
      if (m && !cleanModel(m)) throw httpError(400, 'Tên model không hợp lệ');
      patch.providerModels = { ...cfg.providerModels, [id]: m };
    }
    write(configFile, JSON.stringify({ ...readJSON(configFile, {}), ...patch }, null, 2) + '\n');
    Object.assign(cfg, patch);
    return providers();
  }

  // key không bao giờ được gửi ngược ra trình duyệt
  const supabaseState = () => { const s = readJSON(supabaseFile, {}); return { url: s.url || '', hasKey: !!s.key, tables: s.tables || [], synced: s.synced || null }; };
  const saveSupabase = s => { write(supabaseFile, JSON.stringify(s, null, 2) + '\n'); fs.chmodSync(supabaseFile, 0o600); };
  function connection() {
    const s = readJSON(supabaseFile, {});
    if (!s.url || !s.key) throw httpError(400, 'Hãy lưu Project URL và key trước');
    return s;
  }
  function setSupabase(input) {
    const prev = readJSON(supabaseFile, {});
    const url = supabase.cleanUrl(input.url);
    let key = String(input.key || '').trim();
    // đổi địa chỉ thì phải nhập lại key, để key cũ không bị gửi sang máy chủ khác
    if (!key && prev.url === url) key = prev.key;
    if (!key) throw httpError(400, 'Hãy nhập key');
    if (!/^[\x21-\x7e]{10,2000}$/.test(key)) throw httpError(400, 'Key không đúng định dạng');
    if (key.startsWith('sbp_')) throw httpError(400, 'Đây là access token của cả tài khoản. Hãy dùng key của project (Settings → API Keys).');
    saveSupabase({ ...prev, url, key, tables: supabase.cleanTables(input.tables) });
    return supabaseState();
  }
  async function syncSupabase() {
    const s = connection();
    if (!s.tables.length) throw httpError(400, 'Hãy ghi tên ít nhất một bảng rồi lưu');
    const tables = await supabase.sync(brain, s, s.tables, { fetcher });
    saveSupabase({ ...s, synced: { at: new Date().toISOString(), tables } });
    await writeIndex();
    return supabaseState();
  }
  async function dropSupabase() {
    supabase.remove(brain);
    fs.rmSync(supabaseFile, { force: true });
    await writeIndex();
    return supabaseState();
  }

  const routes = [
    ['GET', /^\/api\/admin\/supabase$/, () => supabaseState()],
    ['PUT', /^\/api\/admin\/supabase$/, (_, b) => setSupabase(b)],
    ['DELETE', /^\/api\/admin\/supabase$/, () => dropSupabase()],
    ['POST', /^\/api\/admin\/supabase\/tables$/, async () => ({ tables: await supabase.listTables(connection(), fetcher) })],
    ['POST', /^\/api\/admin\/supabase\/sync$/, () => syncSupabase()],
    ['GET', /^\/api\/admin\/provider$/, () => providers()],
    ['PUT', /^\/api\/admin\/provider$/, (_, b) => setProvider(b.provider, b.model)],
    ['POST', /^\/api\/admin\/provider\/test$/, async () => {
      try { return { reply: (await tryRun()).slice(0, 300) }; } catch (e) { throw httpError(502, e.message); }
    }],
    ['GET', /^\/api\/admin\/departments$/, () => departments()],
    ['PUT', /^\/api\/admin\/departments\/(\w+)$/, (id, b) => setDepartment(id, b.open)],
    ['GET', /^\/api\/admin\/profile$/, () => profile()],
    ['PUT', /^\/api\/admin\/profile$/, async (_, b) => { await saveProfile(b); return profile(); }],
    ['GET', /^\/api\/admin\/docs$/, () => list()],
    ['POST', /^\/api\/admin\/docs$/, (_, b) => addDoc(b.title, b.text)],
    ['POST', /^\/api\/admin\/upload$/, async (_, b) => {
      const name = String(b.filename || '');
      return addDoc(name.replace(/\.[^.]+$/, ''), await extractText(name, Buffer.from(String(b.data || ''), 'base64')));
    }],
    ['GET', /^\/api\/admin\/docs\/([^/]+)$/, id => ({ id, text: readDoc(id) })],
    ['PUT', /^\/api\/admin\/docs\/([^/]+)$/, async (id, b) => {
      readDoc(id);
      const text = String(b.text || '').trim();
      if (!text) throw httpError(400, 'Tài liệu không có nội dung');
      write(docPath(id), text + '\n');
      await rebuild();
    }],
    ['DELETE', /^\/api\/admin\/docs\/([^/]+)$/, async id => { readDoc(id); fs.unlinkSync(docPath(id)); await writeIndex(); }],
    ['GET', /^\/api\/admin\/agents$/, () => agentList()],
    ['PUT', /^\/api\/admin\/agents\/([\w-]+)$/, (id, b) => saveAgent(id, b)],
    ['DELETE', /^\/api\/admin\/agents\/([\w-]+)$/, id => saveAgent(id, null)],
  ];

  /** true nếu yêu cầu thuộc trang quản trị và đã được trả lời. */
  async function handle(req, res, pathname, readBody) {
    const send = (status, type, body) => { res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }); res.end(body); };
    if (req.method === 'GET' && PAGES[pathname]) {
      const [file, type] = PAGES[pathname];
      send(200, type, fs.readFileSync(path.join(PUBLIC, file)));
      return true;
    }
    if (!pathname.startsWith('/api/admin/')) return false;
    try {
      const route = routes.find(([method, pattern]) => method === req.method && pattern.test(pathname));
      if (!route) throw httpError(404, 'Không tìm thấy');
      if (req.method !== 'GET' && !/^application\/json\b/.test(req.headers['content-type'] || '')) throw httpError(415, 'Chỉ nhận application/json');
      const id = route[1].exec(pathname)[1];
      const out = await route[2](id && decodeURIComponent(id), req.method === 'GET' ? {} : await readBody(req));
      send(200, 'application/json', JSON.stringify(out ?? { ok: true }));
    } catch (e) {
      if (!e.status) console.error(e);
      send(e.status || 500, 'application/json', JSON.stringify({ error: e.message }));
    }
    return true;
  }

  return { handle, profile, saveProfile, list, addDoc, agentList, saveAgent, departments, setDepartment, providers, setProvider, supabaseState, setSupabase, syncSupabase, dropSupabase };
}

