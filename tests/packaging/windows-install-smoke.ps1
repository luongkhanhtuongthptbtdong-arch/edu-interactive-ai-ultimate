# Kiểm thử cài đặt / chạy / gỡ cài đặt THẬT trên Windows (dùng trong CI windows-latest hoặc máy Windows 10/11 x64).
#   pwsh tests/packaging/windows-install-smoke.ps1 -Release apps/desktop/release
# Các bước: cài im lặng (NSIS /S) vào thư mục tạm -> kiểm tra file + shortcut -> mở app 15 giây (phải còn chạy)
# -> gỡ cài đặt im lặng -> kiểm tra đã xóa file và shortcut -> chạy bản Portable 15 giây.
param([string]$Release = "apps/desktop/release")
$ErrorActionPreference = "Stop"
$fail = 0
function Check($ok, $msg) { if ($ok) { Write-Host "PASS $msg" } else { Write-Host "FAIL $msg"; $script:fail++ } }

$setup = Get-ChildItem $Release -Filter "*-Setup-x64.exe" | Select-Object -First 1
$portable = Get-ChildItem $Release -Filter "*-portable.exe" | Select-Object -First 1
Check ($null -ne $setup) "có bộ cài Setup"
Check ($null -ne $portable) "có bản Portable"
$dir = Join-Path $env:RUNNER_TEMP "EDU-install-test"
if (-not $env:RUNNER_TEMP) { $dir = Join-Path $env:TEMP "EDU-install-test" }
$exeName = "EDU INTERACTIVE AI ULTIMATE.exe"
$desktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "EDU INTERACTIVE AI ULTIMATE.lnk"
$startLnk = Join-Path ([Environment]::GetFolderPath("Programs")) "EDU INTERACTIVE AI ULTIMATE.lnk"

# 1. Cài đặt im lặng (/D phải là tham số cuối, không có dấu ngoặc kép)
$p = Start-Process -FilePath $setup.FullName -ArgumentList "/S", "/D=$dir" -Wait -PassThru
Check ($p.ExitCode -eq 0) "trình cài đặt kết thúc với mã 0 (thực tế $($p.ExitCode))"
Check (Test-Path (Join-Path $dir $exeName)) "đã cài $exeName vào $dir"
Check (Test-Path (Join-Path $dir "resources/app.asar")) "có resources/app.asar"
Check (Test-Path (Join-Path $dir "resources/license-public-keys.pem")) "có khóa công khai bản quyền"
Check (Test-Path $desktopLnk) "có shortcut Desktop"
Check (Test-Path $startLnk) "có shortcut Start Menu"
$uninst = Get-ChildItem $dir -Filter "Uninstall*.exe" | Select-Object -First 1
Check ($null -ne $uninst) "có trình gỡ cài đặt"
$reg = Get-ChildItem "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall" | Where-Object { (Get-ItemProperty $_.PSPath).DisplayName -eq "EDU INTERACTIVE AI ULTIMATE" }
Check ($null -ne $reg) "đã đăng ký trong Apps & features (HKCU)"
foreach ($f in @("resources/pglite/pglite.wasm", "resources/pglite/initdb.wasm", "resources/pglite/pglite.data", "resources/pglite/pgcrypto.tar.gz", "resources/migrations/001_foundation.sql", "resources/student-web/index.html")) {
  Check (Test-Path (Join-Path $dir $f)) "có $f (lớp học trên máy này)"
}

# 1b. Lớp học trên máy này: chạy máy chủ nhúng bằng ĐÚNG các tệp đã cài (CSDL WASM, migrations, trang học sinh),
# giả lập giáo viên tạo phiên + học sinh vào lớp qua địa chỉ mạng của máy + dữ liệu còn sau khi mở lại.
function SelfTest($flag, $name) {
  $out = Join-Path $env:TEMP "edu-selftest-$name.json"
  Remove-Item $out -ErrorAction SilentlyContinue
  $env:EDU_SELF_TEST_OUT = $out
  $env:EDU_USER_DATA_DIR = Join-Path $env:TEMP "edu-selftest-userdata"
  $st = Start-Process -FilePath (Join-Path $dir $exeName) -ArgumentList $flag -Wait -PassThru
  Remove-Item Env:EDU_SELF_TEST_OUT, Env:EDU_USER_DATA_DIR
  if (Test-Path $out) {
    $r = Get-Content $out -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($s in $r.steps) { Check ([bool]$s.ok) "[$name] $($s.name) ($($s.detail))" }
  } else { Check $false "[$name] không có tệp kết quả" }
  Check ($st.ExitCode -eq 0) "[$name] mã thoát 0 (thực tế $($st.ExitCode))"
}
SelfTest "--self-test-local-server" "lop-hoc-tren-may"
# Nhập PowerPoint: gọi PowerPoint qua PowerShell/COM trên Windows thật (không có Office thì phải nhận ra và dùng cách khác).
SelfTest "--self-test-pptx" "nhap-powerpoint"
# PowerPoint Add-in trên máy này: HTTPS localhost từ bản cài, mã ghép nối, đăng ký manifest bằng reg.exe (khóa thử nghiệm).
SelfTest "--self-test-addin" "powerpoint-addin"
# Nút "Cho phép học sinh kết nối": thêm quy tắc tường lửa (runner CI là quản trị viên, không có hộp thoại UAC).
SelfTest "--self-test-firewall" "tuong-lua"
$rule = netsh advfirewall firewall show rule name="EDU INTERACTIVE - Lop hoc tren may nay" verbose | Out-String
Check ($rule -match "8787") "quy tắc tường lửa mở cổng TCP 8787"
Check ($rule -match [regex]::Escape($exeName)) "quy tắc tường lửa cho chương trình đã cài"
netsh advfirewall firewall delete rule name="EDU INTERACTIVE - Lop hoc tren may nay" | Out-Null

# 2. Mở ứng dụng: tiến trình phải còn sống sau 15 giây (không crash khi khởi động)
$app = Start-Process -FilePath (Join-Path $dir $exeName) -PassThru
Start-Sleep -Seconds 15
Check (-not $app.HasExited) "ứng dụng đã cài vẫn chạy sau 15 giây"
Get-Process | Where-Object { $_.Path -like "$dir*" } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

# 3. Gỡ cài đặt im lặng (_?= chạy tại chỗ để chờ được kết thúc)
if ($uninst) {
  $u = Start-Process -FilePath $uninst.FullName -ArgumentList "/S", "_?=$dir" -Wait -PassThru
  Check ($u.ExitCode -eq 0) "trình gỡ cài đặt kết thúc với mã 0 (thực tế $($u.ExitCode))"
  Check (-not (Test-Path (Join-Path $dir $exeName))) "đã xóa $exeName"
  Check (-not (Test-Path (Join-Path $dir "resources"))) "đã xóa thư mục resources"
  Check (-not (Test-Path $desktopLnk)) "đã xóa shortcut Desktop"
  Check (-not (Test-Path $startLnk)) "đã xóa shortcut Start Menu"
}

# 4. Bản Portable
if ($portable) {
  $pp = Start-Process -FilePath $portable.FullName -PassThru
  Start-Sleep -Seconds 20
  $alive = Get-Process | Where-Object { $_.ProcessName -like "EDU INTERACTIVE AI ULTIMATE*" }
  Check ($null -ne $alive) "bản Portable khởi động và còn chạy sau 20 giây"
  $alive | Stop-Process -Force -ErrorAction SilentlyContinue
  if (-not $pp.HasExited) { Stop-Process -Id $pp.Id -Force -ErrorAction SilentlyContinue }
}

if ($fail -gt 0) { Write-Host "`n$fail kiểm tra thất bại"; exit 1 }
Write-Host "`nOK: cài đặt / chạy / gỡ cài đặt / Portable đều đạt"
