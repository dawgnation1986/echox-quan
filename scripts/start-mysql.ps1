# 启动项目自带的 MySQL 5.7 实例（端口 3307，数据目录 .mysql\data）
# 用法：右键“使用 PowerShell 运行”，或在项目根目录执行 powershell -ExecutionPolicy Bypass -File scripts\start-mysql.ps1

$root = Split-Path -Parent $PSScriptRoot
$mysqld = 'D:\phpstudy\phpstudy_pro\Extensions\MySQL5.7.26\bin\mysqld.exe'

if (-not (Test-Path $mysqld)) {
    Write-Host "未找到 mysqld.exe：$mysqld" -ForegroundColor Red
    exit 1
}

Write-Host "MySQL 数据库启动中：127.0.0.1:3307（Ctrl+C 停止）" -ForegroundColor Cyan
& $mysqld --defaults-file="$root\.mysql\my.ini" --console
