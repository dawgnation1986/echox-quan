# 启动 PHP API 服务（0.0.0.0:8090），手机与模拟器都通过局域网 IP 访问
# 用法：powershell -ExecutionPolicy Bypass -File scripts\start-api.ps1

$root = Split-Path -Parent $PSScriptRoot
$apiDir = Join-Path $root 'backend'
$php = 'D:\phpstudy\phpstudy_pro\Extensions\php\php8.2.9nts\php.exe'

if (-not (Test-Path $php)) {
    Write-Host "未找到 php.exe：$php" -ForegroundColor Red
    exit 1
}

$ips = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -ExpandProperty IPAddress

Write-Host "API 服务：http://127.0.0.1:8090" -ForegroundColor Cyan
foreach ($ip in $ips) {
    Write-Host "局域网地址：http://${ip}:8090  （手机端在「我的 - 设置」里填写这个地址）" -ForegroundColor DarkCyan
}

& $php -d upload_max_filesize=24M -d post_max_size=32M -d max_execution_time=120 -S 0.0.0.0:8090 -t $apiDir "$apiDir\router.php"
