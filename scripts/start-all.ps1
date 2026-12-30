# 一键启动：MySQL(3307) → API(8090) → 后台(8091) → Cloudflare 命名隧道（api/admin.miyuku.dpdns.org）→ Expo APP 前端
# 用法：双击根目录 start-all.bat，或 powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1 [-DryRun]
param([switch]$DryRun)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$php = 'D:\phpstudy\phpstudy_pro\Extensions\php\php8.2.9nts\php.exe'
$adminDir = Join-Path $root 'backend\admin'

function Test-Port([int]$p) { [bool](Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) }
function Start-Win([string[]]$a) {
    if ($DryRun) { Write-Host ("[DryRun] powershell " + ($a -join ' ')) -ForegroundColor DarkGray; return }
    Start-Process powershell.exe -WorkingDirectory $root -ArgumentList (@('-NoExit', '-ExecutionPolicy', 'Bypass') + $a)
}

if (-not (Test-Port 3307)) {
    Write-Host '启动 MySQL 3307…' -ForegroundColor Cyan
    Start-Win @('-File', "$PSScriptRoot\start-mysql.ps1")
} else { Write-Host 'MySQL 3307 已在运行，跳过' -ForegroundColor DarkGray }

if (-not (Test-Port 8090)) {
    Write-Host '启动 API 8090…' -ForegroundColor Cyan
    Start-Win @('-File', "$PSScriptRoot\start-api.ps1")
    if (-not $DryRun) { Start-Sleep -Seconds 2 }
} else { Write-Host 'API 8090 已在运行，跳过' -ForegroundColor DarkGray }

if (-not (Test-Port 8091)) {
    Write-Host '启动管理后台 8091…' -ForegroundColor Cyan
    Start-Win @('-Command', "Set-Location '$adminDir'; & '$php' artisan serve --host=127.0.0.1 --port=8091")
} else { Write-Host '后台 8091 已在运行，跳过' -ForegroundColor DarkGray }

if (-not (Test-Port 5190)) {
    Write-Host '启动模块工坊 5190…' -ForegroundColor Cyan
    Start-Win @('-Command', "Set-Location '$root'; node plugin-studio\server.mjs")
} else { Write-Host '模块工坊 5190 已在运行，跳过' -ForegroundColor DarkGray }

Write-Host '启动 Cloudflare 命名隧道（https://api.miyuku.dpdns.org · https://admin.miyuku.dpdns.org）…' -ForegroundColor Cyan
Start-Win @('-File', "$PSScriptRoot\start-tunnel.ps1")

Write-Host ''
Write-Host '已拉起：本地 API http://127.0.0.1:8090 · 后台 http://127.0.0.1:8091/admin/login · 模块工坊 http://127.0.0.1:5190' -ForegroundColor Green
Write-Host '公网：API https://api.miyuku.dpdns.org · 后台 https://admin.miyuku.dpdns.org/admin/login' -ForegroundColor Green
