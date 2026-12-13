# 导出 Expo Web 并打包成单文件 backend\web.html
# 用法：powershell -ExecutionPolicy Bypass -File scripts\build-web.ps1

$root = Split-Path -Parent $PSScriptRoot
Push-Location (Join-Path $root 'app')
try {
    npx expo export --platform web --output-dir dist-web --clear
    if ($LASTEXITCODE -ne 0) { return }
    node (Join-Path $root 'scripts\web-single.mjs')
} finally {
    Pop-Location
}
