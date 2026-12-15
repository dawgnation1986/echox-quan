<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>登录 · Echox 管理后台</title>
    <link rel="stylesheet" href="/assets/admin.css?v={{ filemtime(public_path('assets/admin.css')) ?: time() }}">
</head>
<body>
<div class="login-page">
    <div class="login-card">
        <div class="brand">
            <img class="brand-icon brand-icon-lg" src="{{ asset('assets/app-icon.png') }}" alt="Echox" width="48" height="48">
            <div class="brand-text">
                <strong>Echox 控制台</strong>
                <span>SOURCE COMMUNITY</span>
            </div>
        </div>
        <h2>管理员登录</h2>
        <p class="tip">仅限运营团队使用，所有操作都会记录日志</p>

        @if ($errors->any())
            <div class="errors">{{ $errors->first() }}</div>
        @endif

        <form method="post" action="/admin/login">
            @csrf
            <div class="field">
                <label>管理员账号</label>
                <input type="text" name="username" value="{{ old('username') }}" autofocus autocomplete="username" placeholder="请输入账号">
            </div>
            <div class="field">
                <label>登录密码</label>
                <input type="password" name="password" autocomplete="current-password" placeholder="请输入密码">
            </div>
            <button class="btn btn-block" type="submit" style="margin-top:8px;">进入后台</button>
        </form>
    </div>
</div>
</body>
</html>
