#!/usr/bin/env bash
# =====================================================================================================
# EDU INTERACTIVE AI ULTIMATE — cài máy chủ trên VPS Ubuntu 22.04 / 24.04 (x64 hoặc arm64) bằng một lệnh.
#
#   Cài mới:   sudo DOMAIN=edu.truong.vn ADMIN_EMAIL=ban@truong.vn bash install-ubuntu.sh
#   Cập nhật:  sudo bash install-ubuntu.sh update
#
# Script làm:
#   1. Cài Node.js 22 (bản chính thức từ nodejs.org, có kiểm tra SHA-256), PostgreSQL, Caddy (HTTPS tự động Let's Encrypt).
#   2. Tải mã nguồn từ GitHub, build máy chủ + trang học sinh (/join) + PowerPoint Add-in (/addin).
#   3. Sinh NGAY TRÊN MÁY CHỦ: khóa ký bản quyền Ed25519, JWT_SECRET, khóa mã hóa API key AI, mật khẩu CSDL.
#      Khóa riêng không bao giờ rời máy chủ; chỉ khóa CÔNG KHAI được in ra để nhúng vào bộ cài Windows.
#   4. Tạo Super Admin duy nhất, chạy máy chủ bằng systemd (tự khởi động lại), sao lưu CSDL + khóa mỗi ngày.
# Chạy lại an toàn: không sinh lại khóa/mật khẩu đã có (sinh lại sẽ làm mọi bản quyền đã cấp mất hiệu lực).
#
# Biến tùy chọn: ADMIN_PASSWORD (mặc định sinh ngẫu nhiên), ADMIN_NAME, EDU_REPO_URL, EDU_BRANCH (main),
#   EDU_SOURCE_DIR (dùng mã nguồn có sẵn thay vì tải từ GitHub — dùng cho kiểm thử), ALLOW_SELF_REGISTRATION (true).
# =====================================================================================================
set -euo pipefail

EDU_REPO_URL="${EDU_REPO_URL:-https://github.com/luongkhanhtuongthptbtdong-arch/edu-interactive-ai-ultimate.git}"
EDU_BRANCH="${EDU_BRANCH:-main}"
BASE=/opt/edu-interactive
APP="$BASE/app"
ETC=/etc/edu-interactive
ENV_FILE="$ETC/server.env"
KEY_FILE="$ETC/license-signing-private.pem"
PUB_FILE="$ETC/license-public-key.pem"
BACKUP_DIR=/var/backups/edu-interactive
SERVICE=edu-server
NODE_MAJOR=22

say() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mLỖI: %s\033[0m\n' "$*" >&2; exit 1; }
as_edu() { sudo -u edu -H env PATH="/usr/local/bin:/usr/bin:/bin" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 "$@"; }
rand_hex() { openssl rand -hex "$1"; }

[ "$(id -u)" -eq 0 ] || die "Hãy chạy bằng quyền root: sudo bash $0"
. /etc/os-release
[ "${ID:-}" = ubuntu ] || die "Script này dành cho Ubuntu 22.04/24.04 (máy này: ${PRETTY_NAME:-không rõ})."
MODE="${1:-install}"

install_packages() {
  say "Cài gói hệ thống (PostgreSQL, Caddy, git...)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -y -q ca-certificates curl gnupg git openssl xz-utils postgresql debian-keyring debian-archive-keyring apt-transport-https sudo
  if ! command -v caddy >/dev/null; then
    # Kho chính thức của Caddy (https://caddyserver.com/docs/install#debian-ubuntu-raspbian)
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -q
    apt-get install -y -q caddy
  fi
  systemctl enable --now postgresql
}

install_node() {
  if command -v /usr/local/bin/node >/dev/null && grep -q "^v$NODE_MAJOR\." <<<"$(/usr/local/bin/node -v)"; then return; fi
  say "Cài Node.js $NODE_MAJOR (nodejs.org, kiểm tra SHA-256)"
  local arch; case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) die "Kiến trúc CPU không hỗ trợ: $(uname -m)" ;; esac
  local tmp; tmp="$(mktemp -d)"
  curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  local file; file="$(grep -o "node-v$NODE_MAJOR\.[0-9.]*-linux-$arch\.tar\.xz" "$tmp/SHASUMS256.txt" | head -1)"
  [ -n "$file" ] || die "Không tìm thấy bản Node.js $NODE_MAJOR cho linux-$arch"
  curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c -) || die "Sai SHA-256 khi tải Node.js"
  rm -rf "/opt/node$NODE_MAJOR" && mkdir -p "/opt/node$NODE_MAJOR"
  tar -xJf "$tmp/$file" -C "/opt/node$NODE_MAJOR" --strip-components=1
  for b in node npm npx corepack; do ln -sf "/opt/node$NODE_MAJOR/bin/$b" "/usr/local/bin/$b"; done
  rm -rf "$tmp"
  /usr/local/bin/node -v
}

fetch_source() {
  id edu >/dev/null 2>&1 || useradd --system --home-dir "$BASE" --create-home --shell /usr/sbin/nologin edu
  mkdir -p "$BASE" && chown edu:edu "$BASE"
  if [ -n "${EDU_SOURCE_DIR:-}" ]; then
    say "Chép mã nguồn từ $EDU_SOURCE_DIR"
    rm -rf "$APP" && mkdir -p "$APP"
    (cd "$EDU_SOURCE_DIR" && git ls-files -z | xargs -0 tar -cf - ) | tar -xf - -C "$APP"
    chown -R edu:edu "$APP"
  elif [ -d "$APP/.git" ]; then
    say "Cập nhật mã nguồn ($EDU_BRANCH)"
    as_edu git -C "$APP" fetch --depth 1 origin "$EDU_BRANCH"
    as_edu git -C "$APP" reset --hard FETCH_HEAD
  else
    say "Tải mã nguồn từ $EDU_REPO_URL"
    as_edu git clone --depth 1 --branch "$EDU_BRANCH" "$EDU_REPO_URL" "$APP"
  fi
}

build_app() {
  say "Build máy chủ, trang học sinh, PowerPoint Add-in"
  /usr/local/bin/corepack enable
  # Chỉ cài phụ thuộc của 3 thành phần chạy trên máy chủ (không tải Electron/Desktop).
  (cd "$APP" && as_edu corepack pnpm install --frozen-lockfile \
    --filter '@edu/server...' --filter '@edu/student-web...' --filter '@edu/powerpoint-addin...')
  (cd "$APP" && as_edu corepack pnpm --filter @edu/server --filter @edu/student-web --filter @edu/powerpoint-addin run build)
}

create_secrets() {
  mkdir -p "$ETC" && chmod 750 "$ETC" && chgrp edu "$ETC"
  if [ ! -f "$KEY_FILE" ]; then
    say "Sinh khóa ký bản quyền Ed25519 (chỉ lưu trên máy chủ này)"
    openssl genpkey -algorithm ed25519 -out "$KEY_FILE"
  fi
  openssl pkey -in "$KEY_FILE" -pubout -out "$PUB_FILE"
  chown root:edu "$KEY_FILE" "$PUB_FILE" && chmod 640 "$KEY_FILE" && chmod 644 "$PUB_FILE"

  if [ -f "$ENV_FILE" ]; then
    say "Giữ nguyên cấu hình đã có ($ENV_FILE)"
    return
  fi
  [ -n "${DOMAIN:-}" ] || die "Thiếu DOMAIN (tên miền đã trỏ về máy chủ này), ví dụ: DOMAIN=edu.truong.vn"
  [[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$ ]] ||
    die "DOMAIN không hợp lệ: '$DOMAIN' (chỉ ghi tên miền, chữ thường, không có https:// hay dấu /)"
  if [ "$DOMAIN" != localhost ] && command -v getent >/dev/null && ! getent hosts "$DOMAIN" >/dev/null; then
    echo "CẢNH BÁO: tên miền $DOMAIN chưa phân giải được. Hãy trỏ bản ghi A về IP máy chủ này, nếu không Caddy không xin được chứng chỉ HTTPS."
  fi
  say "Tạo CSDL và cấu hình máy chủ"
  local dbpass; dbpass="$(rand_hex 24)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'edu_app') THEN CREATE ROLE edu_app LOGIN PASSWORD '$dbpass';
  ELSE ALTER ROLE edu_app PASSWORD '$dbpass'; END IF;
END \$\$;
SQL
  grep -q 1 <<<"$(sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='edu_interactive'")" ||
    sudo -u postgres createdb -O edu_app -E UTF8 edu_interactive
  umask 027
  cat > "$ENV_FILE" <<EOF
# Sinh bởi deploy/install-ubuntu.sh ngày $(date -I). KHÔNG chia sẻ tệp này. Sao lưu cùng CSDL.
NODE_ENV=production
PORT=8787
HOST=127.0.0.1
TRUST_PROXY=loopback
DATABASE_URL=postgres://edu_app:$dbpass@127.0.0.1:5432/edu_interactive
JWT_SECRET=$(rand_hex 48)
LICENSE_SIGNING_PRIVATE_KEY_FILE=$KEY_FILE
LICENSE_OFFLINE_GRACE_DAYS=7
AI_KEYS_ENCRYPTION_KEY=$(openssl rand -base64 32)
PUBLIC_BASE_URL=https://$DOMAIN
ADDIN_ID=$(cat /proc/sys/kernel/random/uuid)
ALLOW_SELF_REGISTRATION=${ALLOW_SELF_REGISTRATION:-true}
STUDENT_DATA_RETENTION_DAYS=365
LIVE_SESSION_MAX_HOURS=12
RATE_LIMIT_PER_MIN=300
LIVE_JOIN_LIMIT_PER_IP=400
EOF
  umask 022
  chown root:edu "$ENV_FILE" && chmod 640 "$ENV_FILE"
}

install_service() {
  say "Cài dịch vụ systemd $SERVICE"
  cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=EDU INTERACTIVE AI ULTIMATE server
After=network-online.target postgresql.service
Wants=network-online.target postgresql.service

[Service]
User=edu
Group=edu
WorkingDirectory=$APP/apps/server
ExecStart=/usr/local/bin/node --env-file=$ENV_FILE dist/index.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ProtectKernelTunables=true
ProtectControlGroups=true
RestrictSUIDSGID=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable "$SERVICE" >/dev/null
  systemctl restart "$SERVICE"
  for _ in $(seq 1 60); do curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1 && return; sleep 1; done
  journalctl -u "$SERVICE" -n 40 --no-pager || true
  die "Máy chủ không khởi động được (xem nhật ký phía trên)."
}

create_admin() {
  local count; count="$(sudo -u postgres psql -tAd edu_interactive -c "SELECT count(*) FROM users WHERE role='super_admin'")"
  if [ "$count" != 0 ]; then say "Đã có Super Admin — bỏ qua"; return; fi
  [ -n "${ADMIN_EMAIL:-}" ] || die "Thiếu ADMIN_EMAIL (email đăng nhập của Super Admin)"
  ADMIN_GENERATED=""
  if [ -z "${ADMIN_PASSWORD:-}" ]; then ADMIN_PASSWORD="Edu$(rand_hex 8)$(( RANDOM % 90 + 10 ))"; ADMIN_GENERATED=1; fi
  say "Tạo Super Admin $ADMIN_EMAIL"
  (cd "$APP/apps/server" && sudo -u edu env SUPER_ADMIN_EMAIL="$ADMIN_EMAIL" SUPER_ADMIN_PASSWORD="$ADMIN_PASSWORD" \
    SUPER_ADMIN_NAME="${ADMIN_NAME:-Chủ sở hữu}" /usr/local/bin/node --env-file="$ENV_FILE" dist/create-super-admin.js)
}

configure_caddy() {
  local domain; domain="$(sed -n 's#^PUBLIC_BASE_URL=https://##p' "$ENV_FILE")"
  say "Cấu hình HTTPS (Caddy) cho $domain"
  local email_line=""; [ -n "${ADMIN_EMAIL:-}" ] && email_line="email $ADMIN_EMAIL"
  cat > /etc/caddy/Caddyfile <<EOF
# Sinh bởi deploy/install-ubuntu.sh — Caddy tự xin và gia hạn chứng chỉ Let's Encrypt.
{
	$email_line
}
$domain {
	encode gzip
	reverse_proxy 127.0.0.1:8787
}
EOF
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
  systemctl enable caddy >/dev/null
  systemctl reload-or-restart caddy
  if command -v ufw >/dev/null && grep -q "Status: active" <<<"$(ufw status)"; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
  # Ảnh Ubuntu của Oracle Cloud có sẵn luật iptables REJECT chặn mọi cổng trừ 22 (lưu bằng netfilter-persistent):
  # mở 80/443 phía trên luật REJECT và lưu lại. Vẫn phải mở 80/443 trong Security List của Oracle (xem docs/FREE_SETUP.md).
  if command -v iptables >/dev/null && grep -q "REJECT" <<<"$(iptables -S INPUT 2>/dev/null)"; then
    for port in 80 443; do
      iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null ||
        iptables -I INPUT 1 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
    done
    command -v netfilter-persistent >/dev/null && netfilter-persistent save >/dev/null 2>&1 || true
    echo "Đã mở cổng 80/443 trong iptables của máy."
  fi
}

install_backup() {
  say "Sao lưu hằng ngày vào $BACKUP_DIR (giữ 14 ngày)"
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  cat > /etc/cron.daily/edu-interactive-backup <<EOF
#!/bin/sh
# Sao lưu CSDL + cấu hình/khóa (cần cả hai để khôi phục). Hãy chép thư mục này ra ngoài máy chủ định kỳ.
set -e
d=\$(date +%Y%m%d)
sudo -u postgres pg_dump -Fc edu_interactive > $BACKUP_DIR/db-\$d.dump
tar -czf $BACKUP_DIR/config-\$d.tar.gz -C / etc/edu-interactive
chmod 600 $BACKUP_DIR/*-\$d.*
find $BACKUP_DIR -type f -mtime +14 -delete
EOF
  chmod 755 /etc/cron.daily/edu-interactive-backup
}

summary() {
  local url; url="$(sed -n 's#^PUBLIC_BASE_URL=##p' "$ENV_FILE")"
  cat <<EOF

=====================================================================================
 ĐÃ CÀI XONG MÁY CHỦ EDU INTERACTIVE AI ULTIMATE
=====================================================================================
 Địa chỉ máy chủ : $url
 Kiểm tra        : $url/api/health
 Trang học sinh  : $url/join/
EOF
  if [ -n "${ADMIN_GENERATED:-}" ]; then
    cat <<EOF
 Super Admin     : $ADMIN_EMAIL
 Mật khẩu (sinh ngẫu nhiên, CHỈ HIỆN MỘT LẦN — hãy ghi lại ngay): $ADMIN_PASSWORD
EOF
  fi
  cat <<EOF

 BƯỚC TIẾP THEO — tạo bộ cài Windows dành riêng cho máy chủ này (trên GitHub):
   Settings → Secrets and variables → Actions
   1) Tab "Secrets"  → New repository secret  → Name: LICENSE_PUBLIC_KEYS_PEM, Value: toàn bộ khối dưới đây
   2) Tab "Variables"→ New repository variable→ Name: EDU_SERVER_URL,          Value: $url
   Rồi Actions → CI → Run workflow (hoặc tạo Release) để lấy bộ cài mới.

----- KHÓA CÔNG KHAI (được phép chia sẻ) -----
$(cat "$PUB_FILE")
----------------------------------------------
 Khóa RIÊNG nằm ở $KEY_FILE — KHÔNG gửi cho ai, chỉ sao lưu.
 Sao lưu tự động: $BACKUP_DIR (hãy chép ra ngoài máy chủ định kỳ).
 Cập nhật phiên bản mới: sudo bash $APP/deploy/install-ubuntu.sh update
=====================================================================================
EOF
}

case "$MODE" in
  install)
    install_packages
    install_node
    fetch_source
    build_app
    create_secrets
    install_service
    create_admin
    configure_caddy
    install_backup
    summary
    ;;
  update)
    [ -f "$ENV_FILE" ] || die "Chưa cài đặt. Chạy: sudo DOMAIN=... ADMIN_EMAIL=... bash $0"
    install_node
    fetch_source
    build_app
    install_service
    say "Đã cập nhật và khởi động lại máy chủ: $(curl -fsS http://127.0.0.1:8787/api/health)"
    ;;
  *) die "Lệnh không hợp lệ: $MODE (dùng: install | update)" ;;
esac
