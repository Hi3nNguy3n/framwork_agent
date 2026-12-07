// Bản đã sửa: phòng ban nào đã "mở". Máy chủ chèn danh sách vào trang; không có thì mở tất cả.
import { DEPT_KEYS } from './data.js';

const wanted = typeof window !== 'undefined' ? window.__OPEN_DEPTS : undefined;
export const OPEN = Array.isArray(wanted) ? DEPT_KEYS.filter(k => wanted.includes(k)) : DEPT_KEYS;
// demo: false trong cấu hình → không diễn task, số liệu hay hoạt cảnh giả
export const QUIET = typeof window !== 'undefined' && window.__QUIET === true;
export const isOpen = k => k === 'brain' || OPEN.includes(k);
if (typeof document !== 'undefined' && !OPEN.length) document.body.classList.add('noDepts');
// Codex or Gemini: Claude's model and effort pickers do not apply
if (typeof document !== 'undefined' && window.__PROVIDER && window.__PROVIDER !== 'claude') document.body.classList.add('otherAI');
