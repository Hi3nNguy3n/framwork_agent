# Thay đổi so với bản gốc

Agents Office là sản phẩm của Sahni.ai (https://github.com/ajsahni/agents-office).
Bản này đã được **Nguyen Minh Hien** sửa (12/2026). Giữ nguyên tên, logo và [LICENSE](LICENSE).
Chỉ dùng cá nhân hoặc nội bộ: không bán, không đổi thương hiệu, không ghép vào sản phẩm khác.

## Thêm
- Trang quản trị `/admin`: thiết lập bộ não, nạp PDF/DOCX/văn bản, đổi tên và chỉ dẫn cho 35 agent.
- Tìm tài liệu theo đoạn, hiểu tiếng Việt; đọc được tài liệu dài.
- Agent trả lời theo ngôn ngữ của người giao việc.
- `sampleSkills: false` tắt các skill mẫu của công ty giả đi kèm repo.

- Văn phòng có thể bắt đầu chỉ với bộ não; mở từng phòng ban trong trang quản trị (`departments` trong cấu hình).

- `demo: false` tắt task, số liệu và hoạt cảnh giả của công ty mẫu.

## Bảo mật
- Chỉ nghe `127.0.0.1`; từ chối yêu cầu từ trang web khác.
- Agent không nạp cài đặt (quyền, hook) của Claude Code trên máy.
- Khi chưa cho phép connector nào: không MCP, không công cụ nào ngoài tìm web.

## Sửa lỗi
- Lưu routine không còn làm mất `team: true`.

## Chạy

```bash
npm install && npm run build && npm start
```

Cấu hình riêng nằm ở `office.config.local.json` (không đưa vào git). Muốn agent dùng
connector, thay `"__none__"` trong `mcp.allow` bằng tên server, ví dụ `"Google Drive"`.
Việc "chờ duyệt" trước khi gửi chỉ là lời dặn trong prompt, không bị code chặn.

## Chọn CLI chạy agent: Claude, Codex hoặc Gemini (07/12/2026)

- Chọn trong trang Quản trị, áp dụng ngay, lưu vào `office.config.local.json` (`provider`, `providerModels`). Mặc định là Claude. Mã ở `bonao/providers.mjs`.
- Codex và Gemini chỉ trả lời và tìm web: không có connector, Chrome, chọn model theo task hay đồng hồ mức dùng.
- Codex: sandbox chỉ đọc, tắt công cụ chạy lệnh, không đọc cấu hình riêng của máy. Đã kiểm bằng máy chủ model giả (codex 0.132.0): không còn shell, lệnh ghi file bị từ chối. Nó vẫn mở được file ảnh trên máy. Chưa chạy với model thật.
- Gemini: chính sách cấm mọi công cụ trừ tìm web. Chưa chạy thử lần nào vì máy phát triển chưa cài Gemini CLI.

## Lấy dữ liệu từ Supabase (07/12/2026)

- Trang Quản trị: điền Project URL, key và tên bảng. Máy chủ chỉ gửi yêu cầu đọc (GET), chép mỗi bảng thành một ghi chú trong `<brain>/95-Supabase/`. Mã ở `bonao/supabase.mjs`.
- Là bản chép tại thời điểm bấm lấy, không tự cập nhật. Tối đa 30 bảng, 2.000 dòng mỗi bảng, chỉ schema `public`. Cột trông như mật khẩu hay khoá bị bỏ.
- Key lưu ở `supabase.local.json` (không vào git, chỉ chủ máy đọc được), không gửi ra trình duyệt hay AI.

## Connector chỉ đọc, mở Gmail (07/12/2026)

- `"mcp": { "allow": ["Gmail"], "readOnly": { "Gmail": ["search_threads", "get_thread", "get_message", "list_labels"] } }` trong `office.config.local.json`.
- Khi có `readOnly`: agent chỉ gọi được đúng các lệnh liệt kê, mọi connector khác và `WebFetch` bị tắt. Cờ quyền dựng ở `permissionArgs()` trong `mcp.mjs`.

## Khung chat (07/12/2026)

- Câu trả lời hiện thẳng trong chat, định dạng Markdown (`src/md.js`).
- Enter khi bộ gõ đang ghép chữ không còn gửi đôi (`src/enter.js`).

## Tên hiển thị (07/12/2026)

- Logo và dòng giấy phép trên màn hình đổi từ `sahni.ai_` sang "Hien Nguyen". Theo chủ dự án, Sahni.ai đã đồng ý cho thay; giữ văn bản đồng ý đó cùng dự án.
- Phần mềm gốc là Agents Office của Sahni.ai. File `LICENSE` và dòng `Required Notice:` giữ nguyên.
