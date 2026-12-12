# Echox APP 启动（固定走隧道模式）
# 无论手机和电脑是否同一 Wi-Fi，扫码都能打开。
# 用法：在项目根目录执行
#   powershell -ExecutionPolicy Bypass -File scripts\start-app.ps1

$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'app'

if (-not (Test-Path (Join-Path $app 'node_modules'))) {
    Write-Host '首次启动，正在安装依赖…' -ForegroundColor Cyan
    Push-Location $app
    npm install
    Pop-Location
}

if (-not (Test-Path (Join-Path $app 'node_modules\@expo\ngrok'))) {
    Write-Host '安装隧道依赖 @expo/ngrok…' -ForegroundColor Cyan
    Push-Location $app
    npm install --save-dev @expo/ngrok
    Pop-Location
}

# 隧道模式需要后端也能被外网访问，这里同时检查本机 API 是否在跑
$api = Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue
if (-not $api) {
    Write-Host '提示：API 还没启动，先执行 scripts\start-api.ps1（或 server\start.bat）' -ForegroundColor Yellow
}

Write-Host 'Expo 隧道启动中…手机用 Expo Go 扫二维码即可' -ForegroundColor Cyan
Push-Location $app
npx expo start --tunnel -c
Pop-Location
