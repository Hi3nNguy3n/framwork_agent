// Chỉ nhận yêu cầu từ chính trang chạy trên máy này.
// Chặn trang web lạ gọi API (Origin / Sec-Fetch-Site) và DNS rebinding (Host).
export function allowed(req) {
  const port = req.socket.localPort;
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!hosts.includes(req.headers.host)) return false;
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const { origin } = req.headers;
  if (origin && !hosts.some(h => origin === `http://${h}`)) return false;
  return req.headers['sec-fetch-site'] !== 'cross-site';
}
