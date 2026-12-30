<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class AdminAuth
{
    /** 后台空闲超过 120 分钟自动退出登录 */
    private const IDLE_SECONDS = 7200;

    /** 后台路径 → 权限 key（与 admin_roles.permissions 里的模块对应） */
    private const PERMISSION_MAP = [
        'users' => 'users',
        'levels' => 'users',
        'sources' => 'sources',
        'categories' => 'categories',
        'comments' => 'comments',
        'announcements' => 'announcements',
        'banners' => 'banners',
        'forum' => 'forums',
        'messages' => 'messages',
        'feedbacks' => 'feedbacks',
        'service' => 'service',
        'goods' => 'goods',
        'orders' => 'orders',
        'recharge' => 'recharge',
        'pay' => 'pay',
        'activities' => 'activities',
        'coupons' => 'coupons',
        'broadcast' => 'broadcast',
        'releases' => 'releases',
        'settings' => 'settings',
        'features' => 'settings',
        'plugins' => 'settings',
        'admins' => 'admins',
        'roles' => 'admins',
        'logs' => 'logs',
    ];

    /** 只留给超级管理员的模块：钱、系统、账号，运营管理员连菜单都看不到 */
    public const SUPER_ONLY = ['pay', 'settings', 'admins', 'logs', 'releases'];

    public function handle(Request $request, Closure $next): Response
    {
        $id = (int)$request->session()->get('admin_id', 0);
        if ($id <= 0) {
            return redirect('/admin/login');
        }
        $admin = DB::table('admin_users')->where('id', $id)->where('status', 1)->first();
        if (!$admin) {
            $request->session()->forget('admin_id');
            return redirect('/admin/login');
        }
        // 空闲超时：超过 IDLE_SECONDS 没操作就要求重新登录
        $lastActive = (int)$request->session()->get('admin_last_active', 0);
        if ($lastActive > 0 && (time() - $lastActive) > self::IDLE_SECONDS) {
            $request->session()->forget(['admin_id', 'admin_last_active']);
            $request->session()->regenerateToken();
            return redirect('/admin/login')->withErrors(['username' => '登录已超时（超过 2 小时未操作），请重新登录']);
        }
        $request->session()->put('admin_last_active', time());

        $roleCode = (string)($admin->role ?: 'admin');
        $role = DB::table('admin_roles')->where('code', $roleCode)->first();
        if (!$role && $roleCode === 'admin') {
            // 还没执行权限组升级 SQL 时，超管保持全权限
            $permissions = '*';
            $roleName = '超级管理员';
        } elseif (!$role) {
            $permissions = [];
            $roleName = '未分组';
        } else {
            $raw = trim((string)$role->permissions);
            $permissions = $raw === '*' ? '*' : array_values(array_filter(array_map('trim', explode(',', $raw))));
            $roleName = $role->name;
        }

        // 当前访问的模块是否在权限组内
        $segments = explode('/', trim($request->path(), '/'));
        $segment = $segments[1] ?? '';
        $need = $segment === '' ? 'dashboard' : (self::PERMISSION_MAP[$segment] ?? '');
        // 客服列表（新增/移除客服账号）按用户管理权限走，普通客服只能接待，不能管账号
        $path = trim($request->path(), '/');
        if ($path === 'admin/service/accounts' || str_starts_with($path, 'admin/service/accounts/')) {
            $need = 'users';
        }
        if ($permissions !== '*' && $need !== '' && !in_array($need, $permissions, true)) {
            // 客服这类没有数据概览权限的账号，访问 /admin 直接送回客服工作台
            if ($need === 'dashboard' && in_array('service', $permissions, true)) {
                return redirect('/admin/service');
            }
            abort(403, '当前权限组没有「' . $this->label($need) . '」的访问权限');
        }

        // 超级管理员看权限组是不是 *；藏菜单不够，直接敲地址也得挡
        $isSuper = $permissions === '*';
        if (!$isSuper && in_array($need, self::SUPER_ONLY, true)) {
            abort(403, '「' . $this->label($need) . '」只有超级管理员能进');
        }

        $this->rememberSelfUrl($request);

        view()->share('adminUser', $admin);
        view()->share('adminRoleName', $roleName);
        view()->share('adminPermissions', $permissions);
        view()->share('adminIsSuper', $isSuper);
        view()->share('adminSuperOnly', self::SUPER_ONLY);
        return $next($request);
    }

    /**
     * 记住后台自己的公网地址。APP 内置 WebView 要用它打开后台，
     * 少一次手填就少一个配错的地方；在「更新与镜像」里也能改。
     */
    private function rememberSelfUrl(Request $request): void
    {
        try {
            $host = $request->getHost();
            // 本机调试地址不写进配置；真实公网域名每次访问都对齐一次，
            // 避免域名更换/同步旧库后 admin_url 还停留在旧地址。
            if ($host === '' || $host === 'localhost') {
                return;
            }
            if (filter_var($host, FILTER_VALIDATE_IP)) {
                return;
            }
            $url = $request->getSchemeAndHttpHost();
            if ($url === '' || str_contains($url, '127.0.0.1') || str_contains($url, 'localhost')) {
                return;
            }
            $saved = trim((string) DB::table('app_config')->where('k', 'admin_url')->value('v'));
            if ($saved === $url) {
                return;
            }
            DB::table('app_config')->updateOrInsert(
                ['k' => 'admin_url'],
                ['v' => $url, 'updated_at' => date('Y-m-d H:i:s')]
            );
        } catch (\Throwable $e) {
            // 配置写不进去不影响访问
        }
    }

    private function label(string $key): string
    {
        $labels = [
            'dashboard' => '数据概览',
            'users' => '用户管理 / 用户等级',
            'sources' => '源码管理',
            'categories' => '分类管理',
            'comments' => '评论管理',
            'announcements' => '公告管理',
            'banners' => '首页横幅',
            'forums' => '论坛管理',
            'messages' => '群聊消息',
            'feedbacks' => '用户反馈',
            'service' => '客服工作台',
            'goods' => '商城商品',
            'orders' => '订单管理',
            'recharge' => '充值',
            'pay' => '支付设置',
            'activities' => '活动中心',
            'coupons' => '优惠券',
            'broadcast' => '通知群发',
            'releases' => '版本发布',
            'settings' => '更新与镜像',
            'admins' => '管理员与权限组',
            'logs' => '操作日志',
        ];
        return $labels[$key] ?? $key;
    }
}
