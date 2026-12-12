# 启动 Cloudflare 快速隧道，把本机服务暴露到公网
# 用法（API 隧道，地址给 APP 用）：
#   powershell -ExecutionPolicy Bypass -File scripts\start-tunnel.ps1
# 同时开管理后台隧道（8091）：
#   powershell -ExecutionPolicy Bypass -File scripts\start-tunnel.ps1 -Admin
# 注意：trycloudflare 的域名每次重启都会变，地址变了要在 APP「我的 - 设置 - 服务器地址」重新填

param([switch]$Admin)

$cf = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
if (-not (Test-Path $cf)) {
    Write-Host "未找到 cloudflared：$cf" -ForegroundColor Red
    exit 1
}

$api = Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue
if (-not $api) {
    Write-Host '提示：API 还没启动，先执行 scripts\start-api.ps1' -ForegroundColor Yellow
}

if ($Admin) {
    Write-Host '管理后台隧道（8091）在单独窗口启动，登录地址加 /admin/login' -ForegroundColor Cyan
    Start-Process -FilePath $cf -ArgumentList 'tunnel', '--url', 'http://127.0.0.1:8091', '--no-autoupdate'
}

Write-Host '正在申请 API 隧道，下面出现的 https://xxx.trycloudflare.com 就是公网地址' -ForegroundColor Cyan
Write-Host '若提示 429 Too Many Requests，是 Cloudflare 限流，等 30 秒重跑本脚本即可' -ForegroundColor DarkCyan
& $cf tunnel --url http://127.0.0.1:8090 --no-autoupdate
