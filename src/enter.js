// Bản đã sửa: bộ gõ (tiếng Việt…) còn đang ghép chữ cuối khi nhấn Enter có thể chèn lại chữ đó vào ô vừa
// xoá, thành tin nhắn thứ hai. Thứ tự sự kiện mỗi bộ gõ và trình duyệt một khác, nên làm hai việc:
// chờ ghép xong mới gửi, và bỏ phần "đuôi" của câu vừa gửi nếu nó quay lại.
const isTail = (part, whole) => part && part.length < whole.length && whole.endsWith(part);

export function onEnter(e, send) {
  const input = e.target;
  const go = () => {
    const text = input.value.trim(), last = input.lastSent;
    if (last && Date.now() - last.at < 1500 && isTail(text, last.text)) { input.value = ''; return; }
    if (text) input.lastSent = { text, at: Date.now() };
    send();
    setTimeout(() => { if (isTail(input.value.trim(), text)) input.value = ''; }, 60);
  };
  if (!e.isComposing) return go();
  input.addEventListener('compositionend', () => setTimeout(go), { once: true });
}
