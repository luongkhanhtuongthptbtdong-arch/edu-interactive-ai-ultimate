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
