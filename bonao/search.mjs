// Tìm đoạn tài liệu liên quan, hiểu tiếng Việt (có hoặc không dấu).
const CHUNK = 1200;

export function split(text, size = CHUNK) {
  const out = [];
  let cur = '';
  for (const para of String(text).split(/\n\s*\n/)) {
    for (let i = 0; i < para.length; i += size) {
      const piece = para.slice(i, i + size);
      if (cur && cur.length + piece.length > size) { out.push(cur); cur = ''; }
      cur += (cur ? '\n\n' : '') + piece;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export const fold = text => String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

// thêm cặp từ liền nhau vì từ tiếng Việt thường gồm hai âm tiết
export function tokens(text) {
  const words = fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return [...words, ...words.slice(1).map((w, i) => `${words[i]}_${w}`)];
}

/** BM25 trên các đoạn { id, text }. Chỉ trả về đoạn có khớp, điểm cao trước. */
export function rank(query, chunks) {
  const terms = [...new Set(tokens(query))];
  const docs = chunks.map(c => {
    const t = tokens(`${c.id} ${c.text}`);
    const tf = new Map();
    for (const w of t) tf.set(w, (tf.get(w) || 0) + 1);
    return { c, tf, len: t.length };
  });
  const avg = docs.reduce((s, d) => s + d.len, 0) / (docs.length || 1);
  const idf = new Map(terms.map(w => { const n = docs.filter(d => d.tf.has(w)).length; return [w, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))]; }));
  return docs.map(d => {
    let score = 0;
    for (const w of terms) { const f = d.tf.get(w); if (f) score += idf.get(w) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg)); }
    return { c: d.c, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).map(x => x.c);
}

/** Nội dung các ghi chú đã chọn: vừa ngân sách thì đưa hết, không thì lấy các đoạn khớp nhất. */
export function passages(index, names, query, budget = 30000) {
  const docs = names.map(id => ({ id, text: (index.get(id) || '').trim() }));
  let picked = docs;
  if (docs.reduce((s, d) => s + d.text.length, 0) > budget) {
    const chunks = docs.flatMap(d => split(d.text).map((text, i) => ({ id: d.id, i, text })));
    let used = 0;
    picked = [];
    for (const c of rank(query, chunks)) {
      if (used + c.text.length > budget) continue;
      picked.push(c); used += c.text.length;
    }
    picked.sort((a, b) => names.indexOf(a.id) - names.indexOf(b.id) || a.i - b.i);
  }
  return picked.map(p => `--- ${p.id}.md ---\n${p.text}`).join('\n\n');
}
