// Rút chữ từ file người dùng tải lên.
import { httpError } from './errors.mjs';

const PLAIN = ['md', 'txt', 'csv', 'json', 'yaml', 'yml', 'html'];
export const ACCEPTED = [...PLAIN, 'pdf', 'docx'];

export async function extractText(filename, buffer) {
  const ext = String(filename).split('.').pop().toLowerCase();
  if (!ACCEPTED.includes(ext)) throw httpError(400, `Chưa hỗ trợ file .${ext}. Dùng: ${ACCEPTED.join(', ')}`);
  if (PLAIN.includes(ext)) return buffer.toString('utf8').replace(/^﻿/, '');
  let text;
  try {
    if (ext === 'docx') {
      const { default: mammoth } = await import('mammoth');
      text = (await mammoth.extractRawText({ buffer })).value;
    } else {
      const { extractText: pdfText, getDocumentProxy } = await import('unpdf');
      const { text: pages } = await pdfText(await getDocumentProxy(new Uint8Array(buffer)));
      text = pages.join('\n\n');
    }
  } catch (e) { throw httpError(400, `Không đọc được file .${ext}: ${e.message}`); }
  if (!text.trim()) throw httpError(400, 'File không có chữ để đọc (PDF dạng ảnh scan chưa hỗ trợ)');
  return text;
}
