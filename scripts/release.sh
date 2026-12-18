#!/usr/bin/env bash
# Xuất toàn bộ sản phẩm phát hành vào release/<phiên bản>/ (thư mục release/ không đưa vào git).
#
#   bash scripts/release.sh            # trên Linux (bộ cài Windows build không cần Wine)
#
# Kết quả:
#   windows/   Bộ cài NSIS Setup x64 + bản Portable (đã chạy 23 kiểm tra tĩnh)
#   server/    Gói triển khai máy chủ: API + trang học sinh (/join) + PowerPoint Add-in (/addin), không kèm node_modules
#   source/    Mã nguồn (git archive của commit hiện tại — không có secrets/, .env, node_modules)
#   docs/      Tài liệu: bản Markdown + một tệp HTML/PDF gộp
#   SHA256SUMS.txt, README.txt
# Cần: pnpm, node ≥ 20.19, git, zip, 7z + python3 pefile (kiểm tra bộ cài), pandoc (tài liệu HTML), Chromium Playwright (PDF).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
VERSION="$(node -p "require('./package.json').version")"
OUT="$ROOT/release/$VERSION"
COMMIT="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain)" ]; then echo "Cây làm việc còn thay đổi chưa commit — hãy commit trước khi xuất bản phát hành." >&2; exit 1; fi
rm -rf "$OUT"; mkdir -p "$OUT"/{windows,server,source,docs}

echo "== 1. Build toàn bộ"
pnpm build

echo "== 2. Bộ cài Windows"
(cd apps/desktop && rm -rf release && node scripts/dist-win-linux.cjs)
python3 tests/packaging/verify-win-installer.py apps/desktop/release
cp apps/desktop/release/*-Setup-x64.exe apps/desktop/release/*-portable.exe "$OUT/windows/"

echo "== 3. Gói máy chủ"
STAGE="$(mktemp -d)/edu-server-$VERSION"
mkdir -p "$STAGE"/{server,student-web,powerpoint-addin}
# Bố cục giữ đúng đường dẫn mặc định máy chủ tự tìm: server/dist/../../student-web/dist
cp -r apps/server/dist "$STAGE/server/dist" && find "$STAGE/server/dist" -name '*.map' -delete
cp apps/server/.env.example "$STAGE/server/.env.example"
cp -r apps/student-web/dist "$STAGE/student-web/dist"
cp -r apps/powerpoint-addin/dist "$STAGE/powerpoint-addin/dist"
node -e '
  const fs = require("fs");
  const src = require("./apps/server/package.json");
  const deps = {};
  for (const name of Object.keys(src.dependencies).filter((n) => !n.startsWith("@edu/"))) {
    deps[name] = JSON.parse(fs.readFileSync("apps/server/node_modules/" + name + "/package.json", "utf8")).version;
  }
  const pkg = { name: "edu-interactive-server", version: src.version, private: true, type: "module",
    engines: { node: ">=20.19" },
    scripts: { start: "node --env-file=.env dist/index.js", migrate: "node --env-file=.env dist/migrate.js",
      "create-super-admin": "node --env-file=.env dist/create-super-admin.js" },
    dependencies: deps };
  fs.writeFileSync(process.argv[1] + "/server/package.json", JSON.stringify(pkg, null, 2) + "\n");
' "$STAGE"
(cd "$STAGE/server" && npm install --omit=dev --ignore-scripts --package-lock-only --no-audit --no-fund >/dev/null)
cp docs/DEPLOYMENT.md "$STAGE/DEPLOYMENT.md"
cat > "$STAGE/README.txt" <<EOF
EDU INTERACTIVE AI ULTIMATE — máy chủ $VERSION (commit $COMMIT)

Yêu cầu: Linux x64, Node.js >= 20.19 (khuyến nghị 22), PostgreSQL 14+, tên miền + HTTPS khi ra Internet.

  cd server
  npm ci --omit=dev                     # cài thư viện (JavaScript/WebAssembly thuần, không cần biên dịch)
  cp .env.example .env                  # điền DATABASE_URL, JWT_SECRET, khóa ký bản quyền, AI_KEYS_ENCRYPTION_KEY, PUBLIC_BASE_URL
  npm run migrate                       # (máy chủ cũng tự migrate khi khởi động)
  SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... npm run create-super-admin
  npm start                             # API + /join (học sinh) + /addin (PowerPoint Add-in)

Chi tiết (systemd, HTTPS, sao lưu, khóa bản quyền sản xuất, danh sách kiểm tra phát hành): DEPLOYMENT.md
Khóa ký bản quyền KHÔNG có trong gói này: tự sinh bằng "pnpm keys:generate" từ mã nguồn, rồi build lại ứng dụng Desktop với khóa công khai mới.
EOF
tar -C "$(dirname "$STAGE")" -czf "$OUT/server/edu-server-$VERSION-linux.tar.gz" "$(basename "$STAGE")"

echo "== 4. Mã nguồn"
git archive --format=zip --prefix="edu-interactive-$VERSION/" -o "$OUT/source/edu-interactive-$VERSION-src.zip" HEAD

echo "== 5. Tài liệu"
cp README.md CHANGELOG.md PROJECT_STATUS.md "$OUT/docs/"
cp docs/*.md "$OUT/docs/"
DOCS=(README.md docs/USER_GUIDE.md docs/DEPLOYMENT.md docs/WINDOWS_BUILD.md docs/LICENSING.md docs/DATA_POLICY.md \
      docs/SECURITY.md docs/LOAD_TEST.md docs/ARCHITECTURE.md PROJECT_STATUS.md CHANGELOG.md)
# Tiêu đề qua tệp YAML UTF-8: pandoc giải mã tham số dòng lệnh theo locale (locale C ⇒ hỏng tiếng Việt).
META="$(mktemp --suffix=.yaml)"
printf 'title: "EDU INTERACTIVE AI ULTIMATE %s — Tài liệu"\nlang: vi\n' "$VERSION" > "$META"
pandoc "${DOCS[@]}" --standalone --toc --toc-depth=2 --shift-heading-level-by=0 \
  --metadata-file "$META" \
  --css "data:text/css;base64,$(base64 -w0 scripts/release-docs.css)" \
  -o "$OUT/docs/EDU-Interactive-AI-Ultimate-$VERSION-TaiLieu.html"
node scripts/html-to-pdf.cjs "$OUT/docs/EDU-Interactive-AI-Ultimate-$VERSION-TaiLieu.html" "$OUT/docs/EDU-Interactive-AI-Ultimate-$VERSION-TaiLieu.pdf"

echo "== 6. README + SHA256SUMS"
cat > "$OUT/README.txt" <<EOF
EDU INTERACTIVE AI ULTIMATE $VERSION — bản xuất ngày $(date +%d/%m/%Y), commit $COMMIT

windows/  Bộ cài Windows 10/11 x64 (NSIS) và bản Portable — CHƯA KÝ SỐ; cài/gỡ đã kiểm thử tự động trên Windows (CI), chưa thử tay trên Windows 10/11
server/   Gói triển khai máy chủ (API + trang học sinh + PowerPoint Add-in) — xem README.txt bên trong
source/   Toàn bộ mã nguồn (không gồm khóa bí mật)
docs/     Tài liệu (HTML/PDF gộp + từng tệp Markdown)

Ứng dụng Desktop trong bản này nhúng khóa công khai bản quyền PHÁT TRIỂN và mặc định kết nối http://localhost:8787.
Để dùng thật: triển khai máy chủ với khóa sản xuất, rồi build lại bộ cài (docs/DEPLOYMENT.md mục 13).
Trạng thái kiểm thử và các điều chưa kiểm chứng: docs/PROJECT_STATUS.md, docs/SECURITY.md.
Kiểm tra toàn vẹn: sha256sum -c SHA256SUMS.txt
EOF
(cd "$OUT" && find . -type f ! -name SHA256SUMS.txt | sort | xargs sha256sum > SHA256SUMS.txt)
echo; echo "Đã xuất vào $OUT:"; (cd "$OUT" && find . -type f | sort | xargs ls -lh | awk '{print "  " $5 "\t" $9}')
