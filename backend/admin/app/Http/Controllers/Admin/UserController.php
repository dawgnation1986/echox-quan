<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class UserController extends Controller
{
    use AdminOps;

    public function index(Request $request)
    {
        $per = 20;
        $page = max(1, (int)$request->query('page', 1));
        $keyword = trim((string)$request->query('q', ''));
        $status = $request->query('status', '');

        $query = DB::table('users');
        if ($keyword !== '') {
            $query->where(function ($q) use ($keyword) {
                $q->where('username', 'like', "%{$keyword}%")
                    ->orWhere('nickname', 'like', "%{$keyword}%")
                    ->orWhere('email', 'like', "%{$keyword}%")
                    ->orWhere('id', $keyword);
            });
        }
        if ($status !== '' && $status !== null) {
            $query->where('status', (int)$status);
        }

        $total = (clone $query)->count();
        $rows = $query->orderByDesc('id')->forPage($page, $per)->get();
        $pager = $this->pagination($total, $per, $page);

        $userIds = $rows->pluck('id')->all();
        $sourceCounts = empty($userIds) ? collect() : DB::table('sources')
            ->selectRaw('user_id, COUNT(*) as c')
            ->whereIn('user_id', $userIds)
            ->groupBy('user_id')
            ->pluck('c', 'user_id');

        $avatarUrls = [];
        foreach ($rows as $row) {
            $avatarUrls[$row->id] = $this->uploadUrl((string)$row->avatar);
        }

        // 客服账号标记：app_config.service_accounts 保存客服用户 id
        $serviceIds = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        $currentServiceId = (int)$this->configGet('service_user_id', '0');
        if ($currentServiceId > 0) {
            $serviceIds[] = $currentServiceId;
        }
        $serviceIds = array_values(array_unique($serviceIds));
        $serviceAccounts = empty($serviceIds)
            ? collect()
            : DB::table('users')->whereIn('id', $serviceIds)->orderBy('id')->get(['id', 'username', 'nickname']);

        return view('admin.users.index', compact('rows', 'pager', 'keyword', 'status', 'sourceCounts', 'avatarUrls', 'serviceIds', 'currentServiceId', 'serviceAccounts'));
    }

    public function show(int $id)
    {
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        $unread = 0;
        try {
            $unread = DB::table('notifications')->where('user_id', $id)->where('is_read', 0)->count();
        } catch (\Throwable $e) {
            $unread = 0;
        }

        $stat = [
            'sources' => DB::table('sources')->where('user_id', $id)->count(),
            'comments' => DB::table('comments')->where('user_id', $id)->count(),
            'favorites' => DB::table('favorites')->where('user_id', $id)->count(),
            'orders' => DB::table('orders')->where('user_id', $id)->count(),
            'notes' => DB::table('notes')->where('user_id', $id)->count(),
            'unread' => $unread,
        ];
        $sources = DB::table('sources')->where('user_id', $id)->orderByDesc('id')->limit(10)->get();
        $orders = DB::table('orders')->where('user_id', $id)->orderByDesc('id')->limit(10)->get();
        $notifications = DB::table('notifications')->where('user_id', $id)->orderByDesc('id')->limit(10)->get();
        $avatarUrl = $this->uploadUrl((string)$user->avatar);

        // 余额视角：累计充值（只算已到账）、最近充值、最近消费
        $wallet = [
            'coin' => (int)$user->coin,
            'recharged' => (float)DB::table('recharge_orders')->where('user_id', $id)->where('status', 1)->sum('amount'),
            'recharge_count' => DB::table('recharge_orders')->where('user_id', $id)->where('status', 1)->count(),
            'last_paid_at' => DB::table('recharge_orders')->where('user_id', $id)->where('status', 1)->max('paid_at'),
            'refund_amount' => (float)DB::table('recharge_orders')->where('user_id', $id)->where('status', 3)->sum('amount'),
        ];
        $recharges = DB::table('recharge_orders')->where('user_id', $id)->orderByDesc('id')->limit(8)->get();
        $coinLogs = DB::table('coin_logs')->where('user_id', $id)->orderByDesc('id')->limit(10)->get();

        // 身份组管理：当前绑定的后台成员记录 + 全部权限组
        $identityRoles = DB::table('admin_roles')->orderBy('id')->get();
        $identityAdmin = DB::table('admin_users')->where('user_id', $id)->first();
        $identityCode = '';
        if ($identityAdmin) {
            $identityCode = (int)$identityAdmin->status === 1 ? (string)$identityAdmin->role : '';
        } else {
            $identityCode = $this->defaultBackendRole($user);
        }
        $identityName = '普通用户';
        if ($identityCode !== '') {
            $matched = $identityRoles->firstWhere('code', $identityCode);
            if ($matched) {
                $identityName = (string)$matched->name;
            }
        }

        return view('admin.users.show', compact(
            'user', 'stat', 'sources', 'orders', 'notifications', 'avatarUrl', 'wallet', 'recharges', 'coinLogs',
            'identityRoles', 'identityAdmin', 'identityCode', 'identityName'
        ));
    }

    public function resetAvatar(Request $request, int $id)
    {
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        DB::table('users')->where('id', $id)->update(['avatar' => '']);
        $this->pushNotify($id, 'system', '头像已被重置', '你的头像已被管理员重置，可在个人中心重新上传');
        $this->logAction($request, '重置用户头像', "用户 #{$id} " . ($user->username ?? '') . '，原头像 ' . ((string)$user->avatar !== '' ? $user->avatar : '空'));

        return back()->with('ok', '该用户头像已重置，已通知用户重新上传');
    }

    public function update(Request $request, int $id)
    {
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);
        if ($this->blockedBySuper($request, $id)) {
            return back()->with('err', '超级管理员账户只有超级管理员能操作');
        }

        $coin = (int)$request->input('coin');
        $heat = (int)$request->input('heat');
        // 数值超出数据库 int 范围会直接抛 SQLSTATE 22003（500），这里先挡掉
        if ($coin < 0 || $coin > 2147483647) {
            return back()->with('err', '回生点需在 0 ~ 2147483647 之间')->withInput();
        }
        if ($heat < 0 || $heat > 2147483647) {
            return back()->with('err', '人气值需在 0 ~ 2147483647 之间')->withInput();
        }

        $data = [
            'nickname' => mb_substr(trim((string)$request->input('nickname')), 0, 20),
            'email' => mb_substr(trim((string)$request->input('email')), 0, 80),
            'bio' => mb_substr(trim((string)$request->input('bio')), 0, 100),
            'coin' => $coin,
            'heat' => $heat,
            'vip_level' => max(0, min(9, (int)$request->input('vip_level'))),
            'status' => (int)$request->input('status') === 1 ? 1 : 0,
        ];
        DB::table('users')->where('id', $id)->update($data);
        if ($data['status'] === 0) {
            DB::table('tokens')->where('user_id', $id)->delete();
        }
        $this->logAction($request, '修改用户资料', "用户 #{$id} " . ($user->username ?? ''));
        return back()->with('ok', '用户资料已保存');
    }

    public function coin(Request $request, int $id)
    {
        if ($this->blockedBySuper($request, $id)) {
            return back()->with('err', '超级管理员账户只有超级管理员能操作');
        }
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        $delta = (int)$request->input('delta');
        $reason = mb_substr(trim((string)$request->input('reason')), 0, 60) ?: '管理员调整';
        if ($delta === 0) {
            return back()->with('err', '请填写调整数量（正数增加，负数扣减）');
        }
        $next = max(0, (int)$user->coin + $delta);
        if ($next > 2147483647) {
            return back()->with('err', '调整后余额超出上限（2147483647），请减小调整数量');
        }
        DB::table('users')->where('id', $id)->update(['coin' => $next]);

        $this->pushNotify(
            $id,
            'coin',
            $delta > 0 ? '回生点到账' : '回生点调整',
            ($delta > 0 ? '+' : '') . $delta . ' 回生点 · ' . $reason . '，当前余额 ' . $next
        );
        $this->logAction($request, '调整回生点', "用户 #{$id} {$delta} ({$reason})，余额 {$next}");
        return back()->with('ok', '回生点已调整为 ' . $next);
    }

    /** 余额调整（元）：正数充值，负数扣减，最低到 0 */
    public function balance(Request $request, int $id)
    {
        if ($this->blockedBySuper($request, $id)) {
            return back()->with('err', '超级管理员账户只有超级管理员能操作');
        }
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        $delta = round((float)$request->input('delta'), 2);
        $reason = mb_substr(trim((string)$request->input('reason')), 0, 60) ?: '管理员调整';
        if (abs($delta) < 0.01) {
            return back()->with('err', '请填写调整金额（正数增加，负数扣减）');
        }
        $current = round((float)($user->balance ?? 0), 2);
        $next = round($current + $delta, 2);
        if ($next < 0) {
            return back()->with('err', '调整后余额不能为负（当前 ￥' . number_format($current, 2) . '）');
        }
        if ($next > 999999.99) {
            return back()->with('err', '调整后余额超出上限（999999.99）');
        }

        DB::transaction(function () use ($id, $next, $delta, $reason, $current) {
            DB::table('users')->where('id', $id)->update(['balance' => $next]);
            DB::table('balance_logs')->insert([
                'user_id' => $id,
                'type' => 'admin',
                'title' => mb_substr(($delta > 0 ? '管理员充值 +' : '管理员扣减 -') . number_format(abs($delta), 2) . ' · ' . $reason, 0, 120),
                'amount' => $delta,
                'balance' => $next,
                'created_at' => now(),
            ]);
        });

        $this->pushNotify(
            $id,
            'coin',
            $delta > 0 ? '余额到账 ￥' . number_format($delta, 2) : '余额调整 ￥' . number_format($delta, 2),
            $reason . '，当前余额 ￥' . number_format($next, 2)
        );
        $this->logAction($request, '调整余额', "用户 #{$id} {$delta} ({$reason})，余额 {$next}");
        return back()->with('ok', '余额已调整为 ￥' . number_format($next, 2));
    }

    public function ban(Request $request, int $id)
    {
        if ($this->blockedBySuper($request, $id)) {
            return back()->with('err', '超级管理员账户不能被封禁');
        }
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        $next = (int)$user->status === 1 ? 0 : 1;
        DB::table('users')->where('id', $id)->update(['status' => $next]);
        if ($next === 0) {
            DB::table('tokens')->where('user_id', $id)->delete();
            $this->pushNotify($id, 'system', '账号已被封禁', '如有疑问，请在反馈中心联系管理员');
        } else {
            $this->pushNotify($id, 'system', '账号已恢复正常', '欢迎回来，继续分享你的源码吧');
        }
        $this->logAction($request, $next === 0 ? '封禁用户' : '解封用户', "用户 #{$id} " . ($user->username ?? ''));
        return back()->with('ok', $next === 0 ? '已封禁该用户' : '已解除封禁');
    }

    public function resetPassword(Request $request, int $id)
    {
        if ($this->blockedBySuper($request, $id)) {
            return back()->with('err', '超级管理员账户只有超级管理员能操作');
        }
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        $password = trim((string)$request->input('password')) ?: '123456';
        if (mb_strlen($password) < 6) {
            return back()->with('err', '密码至少 6 位');
        }
        DB::table('users')->where('id', $id)->update(['password' => password_hash($password, PASSWORD_DEFAULT)]);
        DB::table('tokens')->where('user_id', $id)->delete();
        $this->pushNotify($id, 'system', '登录密码已重置', '你的密码已被管理员重置，请尽快登录并修改');
        $this->logAction($request, '重置用户密码', "用户 #{$id} " . ($user->username ?? ''));
        return back()->with('ok', '密码已重置为：' . $password . '（该用户所有登录已失效）');
    }

    public function notify(Request $request, int $id)
    {
        $title = mb_substr(trim((string)$request->input('title')), 0, 80);
        $content = mb_substr(trim((string)$request->input('content')), 0, 255);
        if ($title === '') {
            return back()->with('err', '请填写通知标题');
        }
        $this->pushNotify($id, 'system', $title, $content);
        $this->logAction($request, '发送站内通知', "用户 #{$id}：{$title}");
        return back()->with('ok', '通知已发送');
    }

    /** 后台创建普通用户（APP 账号） */
    public function store(Request $request)
    {
        $username = trim((string)$request->input('username'));
        $password = (string)$request->input('password');
        $nickname = trim((string)$request->input('nickname'));
        $coin = max(0, (int)$request->input('coin', 0));

        if (!preg_match('/^[A-Za-z][A-Za-z0-9_]{2,15}$/', $username)) {
            return back()->with('err', '账号需字母开头、3-16 位字母/数字/下划线');
        }
        if (mb_strlen($password) < 6) {
            return back()->with('err', '密码至少 6 位');
        }
        if (DB::table('users')->where('username', $username)->exists()) {
            return back()->with('err', '该账号已存在');
        }

        DB::table('users')->insert([
            'username' => $username,
            'email' => '',
            'password' => password_hash($password, PASSWORD_DEFAULT),
            'nickname' => mb_substr($nickname !== '' ? $nickname : $username, 0, 40),
            'avatar' => '',
            'bio' => '',
            'coin' => $coin,
            'heat' => 0,
            'vip_level' => 0,
            'sign_streak' => 0,
            'status' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->logAction($request, '创建普通用户', $username . '，初始回生点 ' . $coin);
        return back()->with('ok', '用户「' . $username . '」已创建，可直接用该账号登录 APP');
    }

    /** 选人弹层用：按昵称、用户名、ID 搜用户，最多给 30 条 */
    public function picker(Request $request)
    {
        $keyword = trim((string)$request->query('keyword', ''));
        $query = DB::table('users')->select('id', 'username', 'nickname', 'vip_level', 'role');
        if ($keyword !== '') {
            $like = '%' . str_replace(['%', '_'], ['\%', '\_'], $keyword) . '%';
            $query->where(function ($sub) use ($like, $keyword) {
                $sub->where('nickname', 'like', $like)
                    ->orWhere('username', 'like', $like);
                if (ctype_digit($keyword)) {
                    $sub->orWhere('id', (int)$keyword);
                }
            });
        }
        $rows = $query->orderByDesc('id')->limit(30)->get();
        $list = [];
        foreach ($rows as $row) {
            $list[] = [
                'id' => (int)$row->id,
                'username' => (string)$row->username,
                'nickname' => (string)($row->nickname ?: $row->username),
                'vip_level' => (int)$row->vip_level,
                'role' => (string)($row->role ?: 'user'),
            ];
        }
        return response()->json(['list' => $list]);
    }

    /** 改身份：普通用户 / 管理员 / 超级管理员，只有超管能改 */
    public function role(Request $request, int $id)
    {
        if (!$this->actorIsSuper($request)) {
            return back()->with('err', '只有超级管理员可以调整身份');
        }
        $role = (string)$request->input('role', 'user');
        if (!in_array($role, ['user', 'admin', 'super'], true)) {
            return back()->with('err', '身份只能是普通用户、管理员或超级管理员');
        }
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);
        if ((string)$user->role === 'super' && $role !== 'super') {
            $others = DB::table('users')->where('role', 'super')->where('id', '<>', $id)->count();
            if ($others === 0) {
                return back()->with('err', '站里至少要留一个超级管理员');
            }
        }
        DB::table('users')->where('id', $id)->update(['role' => $role]);
        $this->logAction($request, '调整用户身份', "用户 #{$id} " . $user->username . ' → ' . $role);
        $label = ['super' => '超级管理员', 'admin' => '管理员'][$role] ?? '普通用户';
        $this->pushNotify($id, 'system', '身份变更', '你的账户身份已调整为「' . $label . '」');
        return back()->with('ok', '身份已调整为' . $label);
    }

    /** APP 账号默认对应的后台权限组 code（与 BackendAccounts::backendRoleForUser 保持一致） */
    private function defaultBackendRole(object $user): string
    {
        $role = (string)($user->role ?? 'user');
        if ($role === 'super') {
            return 'admin';
        }
        if ($role === 'admin') {
            return 'ops';
        }
        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        $cur = (int)$this->configGet('service_user_id', '0');
        if ($cur > 0) {
            $ids[] = $cur;
        }
        if (in_array((int)$user->id, $ids, true)) {
            return 'service';
        }
        return '';
    }

    /**
     * 身份组管理：在用户详情页直接给 APP 账号分配后台身份组（权限组），随时可改。
     * - 选某个权限组：补/改 admin_users 绑定（复用 APP 密码 hash），并同步 users.role
     * - 选普通用户：收回后台入口（删掉绑定的 admin_users 记录），users.role 回到 user
     */
    public function identity(Request $request, int $id)
    {
        if (!$this->actorIsSuper($request)) {
            return back()->with('err', '只有超级管理员可以调整身份组');
        }
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        $code = trim((string)$request->input('identity_group', ''));
        $roles = DB::table('admin_roles')->orderBy('id')->get();
        $role = null;
        if ($code !== '') {
            $role = $roles->firstWhere('code', $code);
            if (!$role) {
                return back()->with('err', '身份组不存在，请刷新页面后重试');
            }
        }

        $linked = DB::table('admin_users')->where('user_id', $id)->first();
        if (!$linked) {
            $sameName = DB::table('admin_users')->where('username', (string)$user->username)->first();
            if ($sameName) {
                if ((int)$sameName->user_id > 0 && (int)$sameName->user_id !== $id) {
                    return back()->with('err', '后台已有同名账号，且绑定了另一个用户');
                }
                $linked = $sameName;
            }
        }
        // 不能修改自己当前登录后台账号的身份组，避免把自己踢出去
        if ($linked && (int)$request->session()->get('admin_id') === (int)$linked->id) {
            return back()->with('err', '不能修改自己当前登录账号的身份组');
        }

        $superCodes = $roles->filter(fn($r) => trim((string)$r->permissions) === '*')->pluck('code')->all();
        if (empty($superCodes)) {
            $superCodes = ['admin'];
        }
        $wasSuper = $linked && (int)$linked->status === 1 && in_array((string)$linked->role, $superCodes, true);
        $willSuper = $role && in_array((string)$role->code, $superCodes, true);
        if ($wasSuper && !$willSuper) {
            $others = DB::table('admin_users')
                ->whereIn('role', $superCodes)
                ->where('status', 1)
                ->where('id', '<>', (int)$linked->id)
                ->count();
            if ($others === 0) {
                return back()->with('err', '站里至少要保留一个超级管理员身份组');
            }
        }

        $beforeCode = $linked ? (string)$linked->role : $this->defaultBackendRole($user);
        $labelOf = function (string $c) use ($roles): string {
            if ($c === '') {
                return '普通用户';
            }
            $hit = $roles->firstWhere('code', $c);
            return $hit ? (string)$hit->name : $c;
        };
        $beforeName = $labelOf($beforeCode);
        $afterName = $role ? (string)$role->name : '普通用户';
        $unchanged = $beforeCode === $code && ($linked ? (int)$linked->status === 1 : $code === '');
        if ($unchanged) {
            return back()->with('ok', '身份组没有变化（当前：' . $afterName . '）');
        }

        DB::transaction(function () use ($user, $id, $role, $code, $linked, $superCodes) {
            if ($code === '') {
                if ($linked) {
                    DB::table('admin_users')->where('id', (int)$linked->id)->delete();
                }
            } else {
                $payload = [
                    'user_id' => $id,
                    'role' => $code,
                    'status' => 1,
                    // 复用 APP 登录密码 hash；APP 之后改密码时登录流程会再同步一次
                    'password' => (string)$user->password,
                    'nickname' => (string)($user->nickname ?: $user->username),
                ];
                if ($linked) {
                    DB::table('admin_users')->where('id', (int)$linked->id)->update($payload);
                } else {
                    DB::table('admin_users')->insert($payload + [
                        'username' => (string)$user->username,
                        'created_at' => now(),
                    ]);
                }
            }
            // APP 侧身份：超管权限组 → super，运营组 ops → admin，其它身份组 APP 侧按普通用户
            $appRole = 'user';
            if ($role && in_array((string)$role->code, $superCodes, true)) {
                $appRole = 'super';
            } elseif ($role && (string)$role->code === 'ops') {
                $appRole = 'admin';
            }
            DB::table('users')->where('id', $id)->update(['role' => $appRole]);
        });

        $this->logAction($request, '调整身份组', "用户 #{$id} {$user->username}：{$beforeName} → {$afterName}");
        // 调整身份组后给用户发一条站内通知（APP 通知中心可见）
        $this->pushNotify(
            $id,
            'system',
            '身份组变更',
            $code === ''
                ? '你的身份组由「' . $beforeName . '」调整为「普通用户」，后台入口已收回'
                : '你的身份组由「' . $beforeName . '」调整为「' . $afterName . '」'
        );
        return back()->with('ok', $code === ''
            ? '已设为普通用户，后台入口已收回'
            : '身份组已调整为「' . $afterName . '」，该用户可直接用 APP 账号密码登录后台');
    }

    /** 目标是不是超管账户 */
    private function isSuperUser(int $id): bool
    {
        return (string)DB::table('users')->where('id', $id)->value('role') === 'super';
    }

    /** 当前登录的人是不是超管 */
    private function actorIsSuper(Request $request): bool
    {
        $adminId = (int)$request->session()->get('admin_id', 0);
        $admin = DB::table('admin_users')->where('id', $adminId)->first();
        if (!$admin) {
            return false;
        }
        $role = DB::table('admin_roles')->where('code', (string)$admin->role)->first();
        return $role && trim((string)$role->permissions) === '*';
    }

    /** 普通管理员动超管账户时挡一下 */
    private function blockedBySuper(Request $request, int $id): bool
    {
        return $this->isSuperUser($id) && !$this->actorIsSuper($request);
    }

    public function destroy(Request $request, int $id)
    {
        if ($this->isSuperUser($id)) {
            return back()->with('err', '超级管理员账户不能删除');
        }
        if ($this->blockedBySuper($request, $id)) {
            return back()->with('err', '超级管理员账户只有超级管理员能操作');
        }
        $user = DB::table('users')->where('id', $id)->first();
        abort_if(!$user, 404);

        DB::transaction(function () use ($id) {
            DB::table('sources')->where('user_id', $id)->delete();
            DB::table('comments')->where('user_id', $id)->delete();
            DB::table('favorites')->where('user_id', $id)->delete();
            DB::table('notes')->where('user_id', $id)->delete();
            DB::table('websites')->where('user_id', $id)->delete();
            DB::table('notifications')->where('user_id', $id)->delete();
            DB::table('tokens')->where('user_id', $id)->delete();
            DB::table('users')->where('id', $id)->delete();
        });
        $this->logAction($request, '删除用户', "用户 #{$id} " . ($user->username ?? ''));
        return redirect('/admin/users')->with('ok', '用户及其内容已删除');
    }
}
