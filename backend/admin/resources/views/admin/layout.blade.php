<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', '控制台') · Echox 管理后台</title>
    <link rel="stylesheet" href="/assets/admin.css">
</head>
<body>
<div class="shell">
    <aside class="sidebar">
        <div class="brand">
            <div class="brand-mark">EX</div>
            <div class="brand-text">
                <strong>Echox 控制台</strong>
                <span>SOURCE COMMUNITY</span>
            </div>
        </div>

        <div class="nav-group">
            <div class="nav-title">总览</div>
            <a class="nav-item {{ request()->is('admin') ? 'active' : '' }}" href="/admin">
                <span class="nav-dot"></span>数据概览
            </a>
        </div>

        <div class="nav-group">
            <div class="nav-title">内容</div>
            <a class="nav-item {{ request()->is('admin/users*') ? 'active' : '' }}" href="/admin/users">
                <span class="nav-dot"></span>用户管理
            </a>
            <a class="nav-item {{ request()->is('admin/sources*') ? 'active' : '' }}" href="/admin/sources">
                <span class="nav-dot"></span>源码管理
            </a>
            <a class="nav-item {{ request()->is('admin/comments*') ? 'active' : '' }}" href="/admin/comments">
                <span class="nav-dot"></span>评论管理
            </a>
        </div>

        <div class="nav-group">
            <div class="nav-title">运营</div>
            <a class="nav-item {{ request()->is('admin/announcements*') ? 'active' : '' }}" href="/admin/announcements">
                <span class="nav-dot"></span>公告管理
            </a>
            <a class="nav-item {{ request()->is('admin/messages*') ? 'active' : '' }}" href="/admin/messages">
                <span class="nav-dot"></span>群聊消息
            </a>
            <a class="nav-item {{ request()->is('admin/feedbacks*') ? 'active' : '' }}" href="/admin/feedbacks">
                <span class="nav-dot"></span>用户反馈
            </a>
            <a class="nav-item {{ request()->is('admin/goods*') ? 'active' : '' }}" href="/admin/goods">
                <span class="nav-dot"></span>商城商品
            </a>
            <a class="nav-item {{ request()->is('admin/orders*') ? 'active' : '' }}" href="/admin/orders">
                <span class="nav-dot"></span>订单管理
            </a>
        </div>

        <div class="nav-group">
            <div class="nav-title">系统</div>
            <a class="nav-item {{ request()->is('admin/releases*') ? 'active' : '' }}" href="/admin/releases">
                <span class="nav-dot"></span>版本发布
            </a>
            <a class="nav-item {{ request()->is('admin/settings*') ? 'active' : '' }}" href="/admin/settings">
                <span class="nav-dot"></span>更新与镜像
            </a>
            <a class="nav-item {{ request()->is('admin/admins*') ? 'active' : '' }}" href="/admin/admins">
                <span class="nav-dot"></span>管理员
            </a>
            <a class="nav-item {{ request()->is('admin/logs*') ? 'active' : '' }}" href="/admin/logs">
                <span class="nav-dot"></span>操作日志
            </a>
        </div>
    </aside>

    <div class="main">
        <header class="topbar">
            <div>
                <h1>@yield('title', '控制台')</h1>
                <div class="sub">@yield('subtitle', 'Echox 源码社区 · 管理后台')</div>
            </div>
            <div class="topbar-right">
                <div class="avatar-mini">{{ mb_substr($adminUser->nickname ?: $adminUser->username, 0, 1) }}</div>
                <div>
                    <div style="color:var(--ink);font-weight:600;">{{ $adminUser->nickname ?: $adminUser->username }}</div>
                    <div style="font-size:10.5px;color:var(--faint);">超级管理员</div>
                </div>
                <form method="post" action="/admin/logout">
                    @csrf
                    <button class="btn btn-light btn-sm" type="submit">退出</button>
                </form>
            </div>
        </header>

        <main class="content">
            @if (session('ok'))
                <div class="flash ok">{{ session('ok') }}</div>
            @endif
            @if (session('err'))
                <div class="flash err">{{ session('err') }}</div>
            @endif
            @if ($errors->any())
                <div class="errors">{{ $errors->first() }}</div>
            @endif

            @yield('content')
        </main>
    </div>
</div>
</body>
</html>
