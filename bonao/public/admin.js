// Phần dùng chung. Dữ liệu người dùng luôn chèn bằng textContent, không dùng innerHTML.
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

async function api(url, method = 'GET', body) {
  const res = await fetch(url, { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

let toastTimer;
function toast(message, bad) {
  const t = $('#toast');
  t.textContent = message; t.className = bad ? 'bad' : ''; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 8000 : 3000);
}
const guard = fn => async (...args) => { try { await fn(...args); } catch (e) { toast(e.message, true); } };

const state = { docs: [], editingDoc: null, agent: null };

/* ---------- tab ---------- */
function showTab(name) {
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const m of document.querySelectorAll('main')) m.hidden = m.id !== `tab-${name}`;
}
for (const b of document.querySelectorAll('nav button')) b.onclick = () => showTab(b.dataset.tab);

/* ---------- bộ não ---------- */
const profileForm = $('#profile'), noteForm = $('#note');
profileForm.onsubmit = guard(async e => {
  e.preventDefault();
  await api('/api/admin/profile', 'PUT', Object.fromEntries(new FormData(profileForm)));
  toast('Đã lưu thiết lập');
});

async function loadDocs() {
  state.docs = await api('/api/admin/docs');
  $('#docs').replaceChildren(...(state.docs.length ? state.docs.map(d => el('li', {},
    el('span', {}, d.title, el('small', {}, ` ${d.chars.toLocaleString('vi')} ký tự`)),
    el('button', { onclick: guard(() => editDoc(d)) }, 'Sửa'),
    el('button', { onclick: guard(() => deleteDoc(d)) }, 'Xoá'),
  )) : [el('li', { className: 'hint' }, 'Chưa có tài liệu nào.')]));
}
async function editDoc(d) {
  const { text } = await api(`/api/admin/docs/${encodeURIComponent(d.id)}`);
  state.editingDoc = d.id;
  noteForm.title.value = d.title; noteForm.title.readOnly = true; noteForm.text.value = text;
  $('#note-heading').textContent = 'Đang sửa tài liệu';
  $('#note-save').textContent = 'Lưu thay đổi'; $('#note-cancel').hidden = false;
  noteForm.text.focus();
}
function resetNote() {
  state.editingDoc = null;
  noteForm.reset(); noteForm.title.readOnly = false;
  $('#note-heading').textContent = 'Hoặc dán nội dung';
  $('#note-save').textContent = 'Thêm vào bộ não'; $('#note-cancel').hidden = true;
}
async function deleteDoc(d) {
  if (!confirm(`Xoá tài liệu "${d.title}"?`)) return;
  await api(`/api/admin/docs/${encodeURIComponent(d.id)}`, 'DELETE');
  if (state.editingDoc === d.id) resetNote();
  await loadDocs();
}
$('#note-cancel').onclick = resetNote;
noteForm.onsubmit = guard(async e => {
  e.preventDefault();
  const body = { title: noteForm.title.value, text: noteForm.text.value };
  if (state.editingDoc) await api(`/api/admin/docs/${encodeURIComponent(state.editingDoc)}`, 'PUT', body);
  else await api('/api/admin/docs', 'POST', body);
  resetNote(); await loadDocs(); toast('Đã lưu vào bộ não');
});

const toBase64 = file => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.split(',')[1] || '');
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});
async function upload(files) {
  const failed = [];
  let ok = 0;
  for (const f of files) {
    toast(`Đang đọc ${f.name}…`);
    try { await api('/api/admin/upload', 'POST', { filename: f.name, data: await toBase64(f) }); ok++; }
    catch (e) { failed.push(`${f.name}: ${e.message}`); }
  }
  await loadDocs();
  if (failed.length) toast(failed.join(' · '), true);
  else toast(`Đã thêm ${ok} tài liệu`);
}
$('#files').onchange = guard(async e => { await upload([...e.target.files]); e.target.value = ''; });
const drop = $('#drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = guard(async e => { e.preventDefault(); drop.classList.remove('over'); await upload([...e.dataTransfer.files]); });

/* ---------- AI chạy agent ---------- */
const providerForm = $('#provider');
function showProviders({ current, list }) {
  const pick = p => {
    $('#provider-model').hidden = p.id === 'claude';
    providerForm.elements.model.value = p.model;
  };
  $('#providers').replaceChildren(...list.map(p => el('label', { className: 'choice' },
    el('input', { type: 'radio', name: 'provider', value: p.id, checked: p.id === current, disabled: !p.installed, onchange: () => pick(p) }),
    el('span', {}, el('strong', {}, `${p.name} CLI`), el('small', {}, `${p.installed ? ' · đã cài' : ' · chưa cài'}${p.id === current ? ' · đang dùng' : ''}`),
      el('small', { className: 'block' }, p.note)))));
  pick(list.find(p => p.id === current));
}
providerForm.onsubmit = guard(async e => {
  e.preventDefault();
  showProviders(await api('/api/admin/provider', 'PUT', { provider: providerForm.elements.provider.value, model: providerForm.elements.model.value }));
  $('#provider-result').textContent = '';
  toast('Đã lưu. Tải lại văn phòng để thấy.');
});
$('#provider-test').onclick = guard(async e => {
  const button = e.target, result = $('#provider-result');
  button.disabled = true; result.textContent = 'Đang hỏi AI…';
  try { result.textContent = `Chạy được: ${(await api('/api/admin/provider/test', 'POST', {})).reply}`; }
  catch (err) { result.textContent = err.message; }
  finally { button.disabled = false; }
});

/* ---------- Supabase ---------- */
const sbForm = $('#supabase');
const typedTables = () => sbForm.elements.tables.value.split(',').map(t => t.trim()).filter(Boolean);
function showSupabase(s) {
  sbForm.elements.url.value = s.url;
  sbForm.elements.key.value = '';
  sbForm.elements.key.placeholder = s.hasKey ? 'Đã lưu. Để trống nếu không đổi.' : 'sb_secret_… hoặc sb_publishable_…';
  sbForm.elements.tables.value = s.tables.join(', ');
  $('#supabase-result').textContent = !s.synced ? '' : `Lần lấy gần nhất ${new Date(s.synced.at).toLocaleString('vi')}: ` + s.synced.tables.map(t =>
    `${t.table} ${t.rows} dòng${t.truncated ? ' (chỉ phần đầu)' : ''}${t.hidden.length ? `, bỏ cột ${t.hidden.join(', ')}` : ''}`).join(' · ');
}
const saveSupabase = async () => showSupabase(await api('/api/admin/supabase', 'PUT', Object.fromEntries(new FormData(sbForm))));
// mỗi nút đều lưu những gì đang gõ trước, rồi mới làm việc của nó
const sbAction = (button, work) => { button.onclick = guard(async () => {
  if (!sbForm.reportValidity()) return;
  button.disabled = true;
  try { await saveSupabase(); await work(); } finally { button.disabled = false; }
}); };
sbForm.onsubmit = guard(async e => { e.preventDefault(); await saveSupabase(); toast('Đã lưu kết nối'); });
sbAction($('#supabase-list'), async () => {
  const { tables } = await api('/api/admin/supabase/tables', 'POST', {});
  if (!tables.length) return toast('Không thấy bảng nào', true);
  $('#supabase-found').replaceChildren(...tables.map(name => el('button', { type: 'button', className: typedTables().includes(name) ? 'on' : '', onclick: e => {
    const now = typedTables(), next = now.includes(name) ? now.filter(t => t !== name) : [...now, name];
    sbForm.elements.tables.value = next.join(', ');
    e.target.classList.toggle('on', next.includes(name));
  } }, name)));
});
sbAction($('#supabase-sync'), async () => {
  $('#supabase-result').textContent = 'Đang lấy dữ liệu…';
  try { showSupabase(await api('/api/admin/supabase/sync', 'POST', {})); toast('Đã chép vào bộ não'); }
  catch (e) { $('#supabase-result').textContent = ''; throw e; }
});
$('#supabase-drop').onclick = guard(async () => {
  if (!confirm('Xoá key đã lưu và các bản chép Supabase trong bộ não? Dữ liệu trên Supabase không bị đụng tới.')) return;
  showSupabase(await api('/api/admin/supabase', 'DELETE', {}));
  $('#supabase-found').replaceChildren();
  toast('Đã ngắt kết nối');
});

/* ---------- agent ---------- */
const agentForm = $('#agent');
function fillAgent(a) {
  state.agent = a.id;
  agentForm.hidden = false;
  for (const k of ['name', 'role', 'does', 'brief', 'model']) agentForm.elements[k].value = a[k];
  $('#agent-heading').textContent = `${a.name} · ${a.department}${a.lead ? ' (trưởng nhóm)' : ''}`;
}
async function loadAgents() {
  const [departments, agents] = await Promise.all([api('/api/admin/departments'), api('/api/admin/agents')]);
  $('#agents').replaceChildren(...departments.flatMap(d => {
    const toggle = el('button', { className: d.open ? 'toggle on' : 'toggle', onclick: guard(async () => {
      await api(`/api/admin/departments/${d.id}`, 'PUT', { open: !d.open });
      if (d.open) { agentForm.hidden = true; state.agent = null; $('#agent-heading').textContent = 'Chọn một agent bên trái'; }
      await loadAgents();
      toast(d.open ? `Đã đóng phòng ${d.name}` : `Đã mở phòng ${d.name}. Tải lại văn phòng để thấy.`);
    }) }, d.open ? 'Đóng phòng' : '+ Mở phòng');
    const head = el('div', { className: 'dept' }, el('h3', {}, d.name), toggle);
    if (!d.open) return [head];
    return [head, ...agents.filter(a => a.dept === d.id).map(a => el('button', { onclick: () => fillAgent(a) },
      `${a.lead ? '★ ' : ''}${a.name}`, el('small', {}, a.changed ? ' · đã chỉnh' : '')))];
  }));
}
agentForm.onsubmit = guard(async e => {
  e.preventDefault();
  const body = Object.fromEntries(['name', 'role', 'does', 'brief', 'model'].map(k => [k, agentForm.elements[k].value]));
  fillAgent(await api(`/api/admin/agents/${state.agent}`, 'PUT', body));
  await loadAgents();
  toast('Đã lưu. Mở lại văn phòng để thấy tên mới.');
});
$('#agent-reset').onclick = guard(async () => {
  if (!confirm('Đưa agent này về mặc định?')) return;
  fillAgent(await api(`/api/admin/agents/${state.agent}`, 'DELETE', {}));
  await loadAgents();
});

guard(async () => {
  const profile = await api('/api/admin/profile');
  for (const [k, v] of Object.entries(profile)) profileForm.elements.namedItem(k).value = v;
  showProviders(await api('/api/admin/provider'));
  showSupabase(await api('/api/admin/supabase'));
  await loadDocs();
  await loadAgents();
})();
