#!/usr/bin/env python3
"""Kiểm tra tĩnh bộ cài Windows (NSIS + Portable) do electron-builder tạo — chạy được trên Linux, không cần Windows.

Không thay cho việc cài thử trên Windows thật (xem docs/WINDOWS_BUILD.md); chỉ xác nhận cấu trúc gói:
  - Setup.exe là NSIS-3 Unicode, có trình gỡ cài đặt và gói ứng dụng x64.
  - EXE ứng dụng là PE32+ x64, có biểu tượng riêng (đủ cỡ 16…256) và thông tin phiên bản đúng.
  - Có đủ tài nguyên chạy ngoại tuyến (sql.js WASM, OCR, KaTeX, SCORM) và khóa CÔNG KHAI.
  - KHÔNG chứa khóa riêng, tệp .env, mã nguồn TypeScript, source map.

Cần: 7z (p7zip-full), python3 + pefile.   python3 tests/packaging/verify-win-installer.py apps/desktop/release
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

import pefile

release = sys.argv[1] if len(sys.argv) > 1 else "apps/desktop/release"
fails = []


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


SEVEN_ZIP = shutil.which("7z") or next((p for p in (r"C:\Program Files\7-Zip\7z.exe",) if os.path.exists(p)), "7z")


def sevenzip(*args):
    out = subprocess.run([SEVEN_ZIP, *args], check=True, capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
    # 7-Zip trên Windows liệt kê đường dẫn bằng "\\", trên Linux bằng "/": chuẩn hóa để so khớp giống nhau.
    return out.replace("\\", "/") if args and args[0] == "l" else out


def find(pattern):
    hits = [f for f in os.listdir(release) if re.fullmatch(pattern, f)]
    check(len(hits) == 1, f"có đúng 1 tệp {pattern} (thấy {hits})")
    return os.path.join(release, hits[0]) if hits else None


setup = find(r"EDU-Interactive-AI-Ultimate-.+-Setup-x64\.exe")
portable = find(r"EDU-Interactive-AI-Ultimate-.+-portable\.exe")
if fails:
    sys.exit(1)

work = tempfile.mkdtemp(prefix="edu-wincheck-")
listing = sevenzip("l", setup)
check("Type = Nsis" in listing and "NSIS-3 Unicode" in listing, "Setup.exe là bộ cài NSIS-3 Unicode")
check("Uninstall EDU INTERACTIVE AI ULTIMATE.exe" in listing, "Setup.exe chứa trình gỡ cài đặt")
check("$PLUGINSDIR/app-64.7z" in listing, "Setup.exe chứa gói ứng dụng x64")
check("$PLUGINSDIR/app-64.7z" in sevenzip("l", portable), "Portable.exe chứa gói ứng dụng x64")

sevenzip("x", "-y", f"-o{work}/setup", setup)
uninst = [os.path.join(dp, f) for dp, _, fs in os.walk(f"{work}/setup") for f in fs if f.startswith("Uninstall ")]
check(len(uninst) == 1 and "Type = Nsis" in sevenzip("l", uninst[0]), "trình gỡ cài đặt là chương trình NSIS hợp lệ")

app_dir = f"{work}/app"
sevenzip("x", "-y", f"-o{app_dir}", os.path.join(work, "setup", "$PLUGINSDIR", "app-64.7z"))
exe = os.path.join(app_dir, "EDU INTERACTIVE AI ULTIMATE.exe")
check(os.path.isfile(exe), "có EDU INTERACTIVE AI ULTIMATE.exe")
pe = pefile.PE(exe, fast_load=False)
check(pe.FILE_HEADER.Machine == 0x8664, "EXE ứng dụng là x64")
info = {}
for fi in getattr(pe, "FileInfo", []) or []:
    for entry in fi:
        for st in getattr(entry, "StringTable", []) or []:
            info.update({k.decode(): v.decode() for k, v in st.entries.items()})
check(info.get("ProductName") == "EDU INTERACTIVE AI ULTIMATE", f"ProductName = {info.get('ProductName')}")
check(bool(re.match(r"^\d+\.\d+\.\d+", info.get("FileVersion", ""))), f"FileVersion = {info.get('FileVersion')}")
check("EDU INTERACTIVE" in info.get("LegalCopyright", ""), f"LegalCopyright = {info.get('LegalCopyright')}")
sizes = set()
for rt in pe.DIRECTORY_ENTRY_RESOURCE.entries:
    if rt.id == pefile.RESOURCE_TYPE["RT_GROUP_ICON"]:
        for e in rt.directory.entries:
            for lang in e.directory.entries:
                data = pe.get_data(lang.data.struct.OffsetToData, lang.data.struct.Size)
                count = int.from_bytes(data[4:6], "little")
                for i in range(count):
                    w = data[6 + i * 14]
                    sizes.add(256 if w == 0 else w)
check({16, 32, 48, 256} <= sizes, f"biểu tượng EXE có các cỡ {sorted(sizes)}")

res = os.path.join(app_dir, "resources")
for rel in [
    "app.asar",
    "license-public-keys.pem",
    "sql-wasm.wasm",
    "ocr/ocr-worker.cjs",
    "export/katex-inline.css",
    "export/scorm/assets/player.js",
    "export/scorm/schemas/scorm12/imscp_rootv1p1p2.xsd",
    "export/scorm/schemas/scorm2004/imscp_v1p1.xsd",
    # Lớp học trên máy này: PostgreSQL WASM + lược đồ CSDL + trang học sinh
    "pglite/pglite.wasm",
    "pglite/initdb.wasm",
    "pglite/pglite.data",
    "pglite/pgcrypto.tar.gz",
    "migrations/001_foundation.sql",
    "migrations/003_classroom.sql",
    "student-web/index.html",
]:
    check(os.path.isfile(os.path.join(res, rel)), f"có resources/{rel}")
with open(os.path.join(res, "license-public-keys.pem"), encoding="utf8") as f:
    pem = f.read()
check("PUBLIC KEY" in pem and "PRIVATE" not in pem, "khóa bản quyền nhúng là khóa CÔNG KHAI")

# Bản phát hành cho trường: đối chiếu với khóa công khai / địa chỉ máy chủ mong đợi (CI đặt từ secret/biến của repo).
norm = lambda t: "".join(t.split())
expect_pem = os.environ.get("EXPECT_PUBLIC_KEYS_PEM", "").strip()
if expect_pem:
    check(norm(pem) == norm(expect_pem), "khóa công khai nhúng đúng bằng khóa của máy chủ sản xuất")
expect_url = os.environ.get("EXPECT_SERVER_URL", "").strip().rstrip("/")
with open(os.path.join(res, "app.asar"), "rb") as f:
    asar = f.read()
if expect_url:
    check(f'"{expect_url}"'.encode() in asar, f"địa chỉ máy chủ mặc định gắn sẵn = {expect_url}")
else:
    check(b'EDU_SERVER_URL || "" ||' in asar, "không gắn địa chỉ máy chủ (mặc định http://localhost:8787)")

bad = []
for dp, _, fs in os.walk(app_dir):
    for name in fs:
        p = os.path.join(dp, name)
        if name.endswith((".ts", ".tsx", ".map")) and not name.endswith(".d.ts") or name.startswith(".env"):
            bad.append(os.path.relpath(p, app_dir))
        if os.path.getsize(p) < 200_000_000 and name.endswith((".asar", ".pem", ".json", ".js", ".cjs", ".txt")):
            with open(p, "rb") as f:
                blob = f.read()
            if b"BEGIN PRIVATE KEY" in blob or b"BEGIN ENCRYPTED PRIVATE KEY" in blob:
                bad.append(os.path.relpath(p, app_dir) + " (khóa riêng)")
check(not bad, f"không có khóa riêng / .env / mã nguồn TS / source map trong gói {bad[:5]}")

print(f"\n{'OK' if not fails else 'LỖI'}: {len(fails)} kiểm tra thất bại")
sys.exit(1 if fails else 0)
