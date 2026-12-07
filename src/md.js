// Bản đã sửa: hiển thị Markdown của agent trong khung chat. Luôn escape trước, chỉ tự thêm thẻ của mình.
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => esc(s).split(/(`[^`]+`)/).map((part, i) => i % 2 ? `<code>${part.slice(1, -1)}</code>` : part
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g, '$1<i>$2</i>')
  .replace(/\[\[([^\]]+)\]\]/g, '$1')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')).join('');
const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
const ITEM = /^(\s*)(?:([-*•])|(\d+)[.)])\s+(.*)$/;

export function md(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  let para = [], list = null;
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    if (list) out.push(`<${list.tag}${list.start > 1 ? ` start="${list.start}"` : ''}>${list.items.join('')}</${list.tag}>`);
    para = []; list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^\s*```/.test(line)) {
      flush();
      const code = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      out.push(`<pre>${esc(code.join('\n'))}</pre>`);
    } else if (line.trim().startsWith('|') && /^[\s|:-]+-[\s|:-]*$/.test(lines[i + 1] || '')) {
      flush();
      const row = (l, tag) => `<tr>${cells(l).map(c => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      let rows = row(line, 'th');
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows += row(lines[i], 'td');
      i--;
      out.push(`<div class="md-table"><table>${rows}</table></div>`);
    } else if ((m = line.match(/^#{1,6}\s+(.*)$/))) { flush(); out.push(`<h4>${inline(m[1])}</h4>`); }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push('<hr>'); }
    else if ((m = line.match(ITEM))) {
      const nested = m[1].length > 1, tag = m[3] ? 'ol' : 'ul';
      if (para.length || (list && !nested && list.tag !== tag)) flush();
      list ||= { tag, start: +m[3] || 1, items: [] };
      list.items.push(`<li${nested ? ' class="sub"' : ''}>${inline(m[4])}</li>`);
    } else if (!line.trim()) {
      // dòng trống giữa hai mục của cùng một danh sách thì giữ danh sách
      if (!(list && ITEM.test(lines[i + 1] || ''))) flush();
    } else if (list && /^\s+/.test(line)) list.items[list.items.length - 1] = list.items.at(-1).replace(/<\/li>$/, `<br>${inline(line.trim())}</li>`);
    else { if (list) flush(); para.push(line.replace(/^>\s?/, '')); }
  }
  flush();
  return out.join('');
}
