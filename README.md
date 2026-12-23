# EDU INTERACTIVE AI ULTIMATE

Nền tảng AI tương tác dành cho giáo viên phổ thông — ứng dụng Windows 10/11 (64-bit) với hệ thống bản quyền tập trung do một chủ sở hữu duy nhất (Super Admin) quản lý.

> **Trạng thái: đủ 7 giai đoạn đã lập trình và kiểm thử tự động** (195 unit/integration test + 9 bộ E2E, 94 bước).
> Đã kiểm thử tải 60–180 học sinh đồng thời và rà soát bảo mật. Bộ cài Windows NSIS + Portable đã build và kiểm tra tĩnh.
> **Chưa thử trên môi trường thật**: dùng thử bằng tay trên Windows 10/11 (cài/gỡ đã kiểm thử tự động trên Windows Server trong CI), Microsoft Word/PowerPoint thật (add-in mới kiểm thử với Office.js giả lập), OpenAI/Gemini thật (chưa có API key), điện thoại học sinh qua Wi-Fi trường.
> Chi tiết và bằng chứng: [PROJECT_STATUS.md](PROJECT_STATUS.md). Ứng dụng hiển thị trung thực trạng thái, không có nút giả.

## Dùng ngay — không cần máy chủ

**Tải bộ cài Windows mới nhất:** https://github.com/luongkhanhtuongthptbtdong-arch/edu-interactive-ai-ultimate/releases/tag/ban-moi-nhat (tự cập nhật sau mỗi lần sửa mã; trang ghi rõ là bản thử nghiệm hay bản dùng thật).

**Giáo viên chỉ cần ứng dụng:** chọn *Dùng ngay trên máy này*, dán mã kích hoạt, tạo phiên. Học sinh bắt cùng Wi-Fi với laptop và quét QR là vào làm bài.
Hướng dẫn 1 trang (gồm phần chủ sở hữu cấp mã): **[docs/GIAO_VIEN_LOP_HOC.md](docs/GIAO_VIEN_LOP_HOC.md)**.

**Bài giảng tương tác (kiểu ClassPoint):** nhập trực tiếp bài PowerPoint (.pptx) hoặc PDF, chèn slide hoạt động (trắc nghiệm, đám mây từ, bình chọn…) hoặc để AI tạo câu hỏi từ nội dung slide, rồi bấm *Trình chiếu + lớp học*. Học sinh quét QR một lần; điện thoại nhận slide đang chiếu và trả lời ở slide hoạt động.

**AI soạn giảng & thiết kế kiểu PowerPoint:** AI soạn cả bài trình chiếu kèm hoạt động (đáp án được kiểm tra, slide nghi sai được đánh dấu); màn hình thiết kế giống PowerPoint (thanh công cụ dạng thẻ, kéo thả hộp chữ/công thức/hình/ảnh, gõ ngay trên slide, hoàn tác); *Trang chủ → Mở lớp – QR* mở lớp và hiện QR ngay; *Cài vào PowerPoint* đưa nút EDU INTERACTIVE vào PowerPoint trên Windows (đăng nhập bằng mã ghép nối 6 số). Hướng dẫn: [docs/GIAO_VIEN_LOP_HOC.md](docs/GIAO_VIEN_LOP_HOC.md) Phần 1c.

Máy chủ riêng ([docs/VPS_SETUP.md](docs/VPS_SETUP.md)) chỉ cần khi muốn học sinh làm bài từ nhà qua Internet, quản lý bản quyền tập trung (thu hồi tức thì) hoặc dùng PowerPoint Add-in.

## Cấu trúc

```
apps/
  desktop/            Electron + React + TypeScript + Tailwind (ứng dụng giáo viên)
  server/             Node.js + Express 5 + TypeScript (API, xác thực, bản quyền, quản trị)
  student-web/        Trang web học sinh vào lớp trực tiếp (Vite + React + KaTeX, máy chủ phục vụ tại /join/)
  powerpoint-addin/   PowerPoint Add-in Office.js (task pane React, máy chủ phục vụ tại /addin/, manifest /addin/manifest.xml)
packages/
  shared/             Schema (zod), kiểu dữ liệu, danh sách phân hệ
  license/            Sinh mã, ký/kiểm tra lease Ed25519 (dùng chung server + desktop)
  database/           Migration PostgreSQL, pool, transaction
  ai-engine/          Gateway OpenAI/Gemini, schema giáo án/câu hỏi/ảnh → bài toán, kiểm tra nhất quán
  math-engine/        Phân tích biểu thức, đồ thị, giải phương trình bằng phân số chính xác
  document-export/    LaTeX → OMML, DOCX, HTML/PDF, tạo đề theo ma trận, giáo án, slide
  scorm/              Đóng gói SCORM 1.2 / 2004 3rd Edition (manifest + XSD chuẩn, trình phát SCO tự chấm)
docs/                 Tài liệu kiến trúc, triển khai, build, bản quyền, hướng dẫn sử dụng
scripts/              Sinh cặp khóa ký bản quyền
tests/e2e/            Kiểm thử E2E ứng dụng Electron thật (+ Moodle thật cho SCORM)
tests/load/           Kiểm thử tải lớp học trực tiếp (REST + WebSocket) trên máy chủ thật
tests/packaging/      Kiểm tra bộ cài Windows (tĩnh, chạy được trên Linux) + cài/gỡ thật trên Windows (CI)
```

## Bắt đầu nhanh (môi trường phát triển)

Yêu cầu: Node.js ≥ 20.19 (khuyến nghị 22), pnpm 10, PostgreSQL 14+.

```bash
pnpm install
pnpm keys:generate                     # tạo secrets/license-signing-private.pem + khóa công khai cho desktop
cp apps/server/.env.example apps/server/.env   # điền DATABASE_URL, JWT_SECRET, LICENSE_SIGNING_PRIVATE_KEY_FILE
pnpm db:migrate                        # (server cũng tự migrate khi khởi động)
SUPER_ADMIN_EMAIL=you@example.com SUPER_ADMIN_PASSWORD='MatKhauManh2026' pnpm db:seed
pnpm dev:server                        # http://localhost:8787
pnpm dev:desktop                       # mở ứng dụng Electron (Vite HMR)
```

## Kiểm tra chất lượng

```bash
pnpm typecheck      # tsc cho mọi package
pnpm lint           # ESLint
pnpm build          # build server + desktop (kèm worker OCR + lõi WASM vào apps/desktop/ocr-dist, CSS KaTeX nhúng phông vào export-dist)
pnpm test           # Vitest: unit + tích hợp API trên PostgreSQL thật (CSDL test: TEST_DATABASE_URL)
pnpm test:e2e:desktop   # E2E Electron (cần server đang chạy + Super Admin; Linux dùng xvfb-run)
pnpm test:e2e:ai        # E2E AI + pnpm test:e2e:phase3 / phase4 / phase5 — server chạy với OPENAI_BASE_URL=http://127.0.0.1:8799/v1
                        #   và máy AI giả lập: node tests/e2e/mock-ai-server.mjs 8799 (CHỈ dùng kiểm thử)
# phase5 cần đã build apps/student-web (pnpm build) để máy chủ phục vụ /join/.
pnpm test:e2e:phase6    # Desktop → gói SCORM + kiểm XSD; đặt MOODLE_URL/MOODLE_DIR để thử luôn trên Moodle thật (docs/DEPLOYMENT.md mục 11)
pnpm test:e2e:addin     # Task pane PowerPoint với Office.js GIẢ LẬP (cần build apps/powerpoint-addin) — chưa phải PowerPoint thật
# Mỗi lần chạy E2E đăng nhập nhiều lần: giới hạn 50 lần xác thực/15 phút/IP — chạy liên tiếp nhiều bộ thì khởi động lại server dev giữa các bộ.
pnpm test:load -- --students 60   # kiểm thử tải trên máy chủ đang chạy (docs/LOAD_TEST.md)
pnpm test:packaging:win           # kiểm tra bộ cài trong apps/desktop/release (cần 7z + pefile)
# Tuỳ chọn: cài LibreOffice (soffice) để test DOCX chạy kiểm tra mở tệp thật; poppler-utils (pdftotext/pdfinfo) cho E2E Giai đoạn 4.
```

## Tài liệu

- [Kiến trúc](docs/ARCHITECTURE.md)
- [Mô hình bản quyền & bảo mật](docs/LICENSING.md)
- **[Đưa vào sử dụng thật: VPS một lệnh + bộ cài Windows riêng](docs/VPS_SETUP.md)** · **[Phương án miễn phí 0 đồng (Oracle Cloud + DuckDNS)](docs/FREE_SETUP.md)**
- [Triển khai máy chủ (chi tiết)](docs/DEPLOYMENT.md)
- [Build Windows (NSIS + Portable)](docs/WINDOWS_BUILD.md)
- [Hướng dẫn sử dụng](docs/USER_GUIDE.md)
- [Chính sách dữ liệu học sinh](docs/DATA_POLICY.md)
- [Rà soát bảo mật](docs/SECURITY.md)
- [Kiểm thử tải](docs/LOAD_TEST.md)
- [Nhật ký thay đổi](CHANGELOG.md)
- [Trạng thái dự án](PROJECT_STATUS.md)
