<!DOCTYPE html>
<html lang="zh-CN" class="no-js">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', '控制台') · Echox 管理后台</title>
    <link rel="stylesheet" href="/assets/admin.css?v={{ filemtime(public_path('assets/admin.css')) ?: time() }}">
    <script>document.documentElement.className = document.documentElement.className.replace('no-js', 'js');</script>
</head>
<body>
<div class="shell">
    <aside class="sidebar" id="sidebar">
        <div class="brand">
            <img class="brand-icon" src="{{ asset('assets/app-icon.png') }}" alt="Echox" width="34" height="34">
            <div class="brand-text">
                <strong>Echox 控制台</strong>
                <span>SOURCE COMMUNITY</span>
            </div>
        </div>

        @php
            $navPerms = $adminPermissions ?? '*';
            $superOnly = (array)($adminSuperOnly ?? []);
            $canSee = function (string $perm) use ($navPerms, $superOnly) {
                if ($navPerms !== '*' && in_array($perm, $superOnly, true)) {
                    return false;
                }
                return $navPerms === '*' || in_array($perm, (array)$navPerms, true);
            };
        @endphp

        @if ($canSee('dashboard'))
        <div class="nav-group">
            <div class="nav-title">总览</div>
            <a class="nav-item {{ request()->is('admin') ? 'active' : '' }}" href="/admin">
                <span class="nav-dot"></span>数据概览
            </a>
        </div>
        @endif

        @if ($canSee('forums') || $canSee('banners'))
        <div class="nav-group">
            <div class="nav-title">论坛管理</div>
            @if ($canSee('banners'))
            <a class="nav-item {{ request()->is('admin/banners*') ? 'active' : '' }}" href="/admin/banners">
                <span class="nav-dot"></span>首页横幅
            </a>
            @endif
            @if ($canSee('forums'))
            <a class="nav-item {{ request()->is('admin/forum/nodes*') ? 'active' : '' }}" href="/admin/forum/nodes">
                <span class="nav-dot"></span>论坛节点
            </a>
            <a class="nav-item {{ request()->is('admin/forum/topics*') ? 'active' : '' }}" href="/admin/forum/topics">
                <span class="nav-dot"></span>论坛帖子
            </a>
            <a class="nav-item {{ request()->is('admin/forum/replies*') ? 'active' : '' }}" href="/admin/forum/replies">
                <span class="nav-dot"></span>论坛回复
            </a>
            @endif
        </div>
        @endif

        @if ($canSee('users') || $canSee('sources') || $canSee('categories') || $canSee('comments'))
        <div class="nav-group">
            <div class="nav-title">源码管理</div>
            @if ($canSee('sources'))
            <a class="nav-item {{ request()->is('admin/sources*') ? 'active' : '' }}" href="/admin/sources">
                <span class="nav-dot"></span>源码管理
            </a>
            @endif
            @if ($canSee('categories'))
            <a class="nav-item {{ request()->is('admin/categories*') ? 'active' : '' }}" href="/admin/categories">
                <span class="nav-dot"></span>分类管理
            </a>
            @endif
            @if ($canSee('comments'))
            <a class="nav-item {{ request()->is('admin/comments*') ? 'active' : '' }}" href="/admin/comments">
                <span class="nav-dot"></span>评论管理
            </a>
            @endif
            @if ($canSee('users'))
            <a class="nav-item {{ request()->is('admin/users*') ? 'active' : '' }}" href="/admin/users">
                <span class="nav-dot"></span>用户管理
            </a>
            <a class="nav-item {{ request()->is('admin/levels*') ? 'active' : '' }}" href="/admin/levels">
                <span class="nav-dot"></span>用户等级
            </a>
            @endif
        </div>
        @endif

        @if ($canSee('announcements') || $canSee('messages') || $canSee('feedbacks') || $canSee('service') || $canSee('goods') || $canSee('orders') || $canSee('recharge') || $canSee('pay') || $canSee('coupons') || $canSee('activities') || $canSee('broadcast') || $canSee('releases') || $canSee('settings') || $canSee('admins') || $canSee('logs'))
        <div class="nav-group">
            <div class="nav-title">其他设置</div>
            @if ($canSee('announcements'))
            <a class="nav-item {{ request()->is('admin/announcements*') ? 'active' : '' }}" href="/admin/announcements">
                <span class="nav-dot"></span>公告管理
            </a>
            @endif
            @if ($canSee('messages'))
            <a class="nav-item {{ request()->is('admin/messages*') ? 'active' : '' }}" href="/admin/messages">
                <span class="nav-dot"></span>群聊消息
            </a>
            @endif
            @if ($canSee('feedbacks'))
            <a class="nav-item {{ request()->is('admin/feedbacks*') ? 'active' : '' }}" href="/admin/feedbacks">
                <span class="nav-dot"></span>用户反馈
            </a>
            @endif
            @if ($canSee('service'))
            <a class="nav-item {{ request()->is('admin/service') ? 'active' : '' }}" href="/admin/service">
                <span class="nav-dot"></span>客服工作台
            </a>
            @if ($canSee('users'))
            <a class="nav-item {{ request()->is('admin/service/accounts*') ? 'active' : '' }}" href="/admin/service/accounts">
                <span class="nav-dot"></span>客服列表
            </a>
            @endif
            @endif
            @if ($canSee('goods'))
            <a class="nav-item {{ request()->is('admin/goods*') ? 'active' : '' }}" href="/admin/goods">
                <span class="nav-dot"></span>商城商品
            </a>
            @endif
            @if ($canSee('orders'))
            <a class="nav-item {{ request()->is('admin/orders*') ? 'active' : '' }}" href="/admin/orders">
                <span class="nav-dot"></span>订单管理
            </a>
            @endif
            @if ($canSee('recharge'))
            <a class="nav-item {{ request()->is('admin/recharge') ? 'active' : '' }}" href="/admin/recharge">
                <span class="nav-dot"></span>充值套餐
            </a>
            <a class="nav-item {{ request()->is('admin/recharge/orders*') ? 'active' : '' }}" href="/admin/recharge/orders">
                <span class="nav-dot"></span>充值订单
            </a>
            @endif
            @if ($canSee('pay'))
            <a class="nav-item {{ request()->is('admin/pay*') ? 'active' : '' }}" href="/admin/pay">
                <span class="nav-dot"></span>支付设置
            </a>
            @endif
            @if ($canSee('coupons'))
            <a class="nav-item {{ request()->is('admin/coupons*') ? 'active' : '' }}" href="/admin/coupons">
                <span class="nav-dot"></span>优惠券
            </a>
            @endif
            @if ($canSee('activities'))
            <a class="nav-item {{ request()->is('admin/activities*') ? 'active' : '' }}" href="/admin/activities">
                <span class="nav-dot"></span>活动中心
            </a>
            @endif
            @if ($canSee('broadcast'))
            <a class="nav-item {{ request()->is('admin/broadcast*') ? 'active' : '' }}" href="/admin/broadcast">
                <span class="nav-dot"></span>通知群发
            </a>
            @endif
            @if ($canSee('releases'))
            <a class="nav-item {{ request()->is('admin/releases*') ? 'active' : '' }}" href="/admin/releases">
                <span class="nav-dot"></span>版本发布
            </a>
            @endif
            @if ($canSee('settings'))
            <a class="nav-item {{ request()->is('admin/features*') ? 'active' : '' }}" href="/admin/features">
                <span class="nav-dot"></span>功能开关
            </a>
            <a class="nav-item {{ request()->is('admin/plugins*') ? 'active' : '' }}" href="/admin/plugins">
                <span class="nav-dot"></span>插件商店
            </a>
            <a class="nav-item {{ request()->is('admin/groups*') ? 'active' : '' }}" href="/admin/groups">
                <span class="nav-dot"></span>群聊管理
            </a>
            <a class="nav-item {{ request()->is('admin/settings*') ? 'active' : '' }}" href="/admin/settings">
                <span class="nav-dot"></span>更新与镜像
            </a>
            @endif
            @if ($canSee('admins'))
            <a class="nav-item {{ request()->is('admin/admins*') || request()->is('admin/roles*') ? 'active' : '' }}" href="/admin/admins">
                <span class="nav-dot"></span>管理员与权限组
            </a>
            @endif
            @if ($canSee('logs'))
            <a class="nav-item {{ request()->is('admin/logs*') ? 'active' : '' }}" href="/admin/logs">
                <span class="nav-dot"></span>操作日志
            </a>
            @endif
        </div>
        @endif

    </aside>

    <div class="nav-overlay" id="navOverlay"></div>

    <div class="main">
        <header class="topbar">
            <div class="topbar-left">
                <button class="nav-toggle" id="navToggle" type="button" aria-label="打开导航菜单" aria-controls="sidebar" aria-expanded="false">
                    <span></span><span></span><span></span>
                </button>
                <div class="topbar-titles">
                    <h1>@yield('title', '控制台')</h1>
                    <div class="sub">@yield('subtitle', 'Echox 源码社区 · 管理后台')</div>
                </div>
            </div>
            <div class="topbar-right">
                <div class="avatar-mini">{{ mb_substr($adminUser->nickname ?: $adminUser->username, 0, 1) }}</div>
                <div class="topbar-user">
                    <div class="account-name">{{ $adminUser->nickname ?: $adminUser->username }}</div>
                    <div class="account-role">{{ $adminRoleName ?? '超级管理员' }}</div>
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
<script>
    (function () {
        var body = document.body;
        var toggle = document.getElementById('navToggle');
        var overlay = document.getElementById('navOverlay');
        var sidebar = document.getElementById('sidebar');
        if (!toggle || !overlay || !sidebar) { return; }

        function setOpen(open) {
            if (open) { body.classList.add('nav-open'); } else { body.classList.remove('nav-open'); }
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            toggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
        }

        toggle.addEventListener('click', function () {
            setOpen(!body.classList.contains('nav-open'));
        });
        overlay.addEventListener('click', function () { setOpen(false); });
        Array.prototype.forEach.call(sidebar.querySelectorAll('.nav-item'), function (item) {
            item.addEventListener('click', function () { setOpen(false); });
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' || e.keyCode === 27) { setOpen(false); }
        });
        window.addEventListener('resize', function () {
            if (window.innerWidth > 900) { setOpen(false); }
        });
        setOpen(false);
    })();
</script>
@stack('scripts')
<script src="/assets/admin.js?v={{ filemtime(public_path('assets/admin.js')) ?: time() }}"></script>
<script src="/assets/admin-express.js?v={{ filemtime(public_path('assets/admin-express.js')) ?: time() }}"></script>
</body>
</html>
