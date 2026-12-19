# 启动 Cloudflare 命名隧道（token 模式，路由在 CF 后台配置）：
#   https://api.miyuku.dpdns.org   → 本机 API 8090
#   https://admin.miyuku.dpdns.org → 本机管理后台 8091
# 用法：powershell -ExecutionPolicy Bypass -File scripts\start-tunnel.ps1
# token 来源：环境变量 CLOUDFLARE_TUNNEL_TOKEN，或 .secrets\cloudflared-token.txt（不入库）

param([switch]$Admin)   # 兼容旧参数；命名隧道已同时带 api / admin 两个域名

$root = Split-Path -Parent $PSScriptRoot
$cf = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
if (-not (Test-Path $cf)) { Write-Host "未找到 cloudflared：$cf" -ForegroundColor Red; exit 1 }

$token = $env:CLOUDFLARE_TUNNEL_TOKEN
if (-not $token) {
    $tf = Join-Path $root '.secrets\cloudflared-token.txt'
    if (Test-Path $tf) { $token = (Get-Content $tf -Raw).Trim() }
}
if (-not $token) {
    Write-Host '缺少隧道 token：请放到 .secrets\cloudflared-token.txt 或设置 CLOUDFLARE_TUNNEL_TOKEN' -ForegroundColor Red
    exit 1
}

if (-not (Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host '提示：API 8090 还没启动，先执行 scripts\start-api.ps1' -ForegroundColor Yellow
}
if (-not (Get-NetTCPConnection -LocalPort 8091 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host '提示：后台 8091 还没启动，先执行 scripts\start-all.ps1' -ForegroundColor Yellow
}

try {
    $info = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($token)) | ConvertFrom-Json
    Write-Host "命名隧道 tunnelID=$($info.t)" -ForegroundColor DarkGray
} catch {}

Write-Host '命名隧道启动中：https://api.miyuku.dpdns.org（API） · https://admin.miyuku.dpdns.org（后台）' -ForegroundColor Cyan
& $cf tunnel --no-autoupdate run --token $token 2>&1 | ForEach-Object {
    $l = if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { "$_" }
    if ([string]::IsNullOrWhiteSpace($l)) { return }
    if ($l -match 'Registered tunnel connection') { Write-Host $l -ForegroundColor Green } else { Write-Host $l }
}
