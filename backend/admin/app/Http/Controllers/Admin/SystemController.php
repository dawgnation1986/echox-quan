<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SystemController extends Controller
{
    use AdminOps;

    public function releases(Request $request)
    {
        $rows = DB::table('app_releases')->orderByDesc('id')->limit(50)->get();
        $config = [
            'version_code' => $this->configGet('update_version_code', '1'),
            'version_name' => $this->configGet('update_version_name', '1.0.0'),
            'notes' => $this->configGet('update_notes', ''),
            'apk_url' => $this->configGet('update_apk_url', ''),
            'force' => $this->configGet('update_force', '0'),
            'enabled' => $this->configGet('update_enabled', '0'),
        ];
        return view('admin.releases', compact('rows', 'config'));
    }

    public function releaseStore(Request $request)
    {
        $code = max(1, (int)$request->input('version_code'));
        $name = mb_substr(trim((string)$request->input('version_name')), 0, 24) ?: ('1.0.' . $code);
        $notes = trim((string)$request->input('notes'));
        $url = trim((string)$request->input('apk_url'));

        $file = $request->file('apk');
        if ($file) {
            $dir = public_path('releases');
            if (!is_dir($dir)) {
                mkdir($dir, 0777, true);
            }
            $fileName = 'echox-' . $name . '-' . $code . '.apk';
            $file->move($dir, $fileName);
            $url = '/releases/' . $fileName;
        }
        if ($url === '') {
            return back()->with('err', '请上传 APK 或填写下载地址');
        }

        DB::table('app_releases')->insert([
            'version_code' => $code,
            'version_name' => $name,
            'notes' => $notes,
            'apk_url' => $url,
            'file_size' => $file ? (int)$file->getSize() : 0,
            'force' => (int)$request->input('force') === 1 ? 1 : 0,
            'status' => 1,
            'created_at' => now(),
        ]);

        $this->configSet('update_version_code', (string)$code);
        $this->configSet('update_version_name', $name);
        $this->configSet('update_notes', $notes);
        $this->configSet('update_apk_url', $url);
        $this->configSet('update_force', (int)$request->input('force') === 1 ? '1' : '0');
        $this->configSet('update_enabled', '1');

        $this->logAction($request, '发布新版本', "v{$name} ({$code})");
        return back()->with('ok', '版本 v' . $name . ' 已发布，APP 启动会收到更新提示');
    }

    public function releaseDelete(Request $request, int $id)
    {
        DB::table('app_releases')->where('id', $id)->delete();
        $this->logAction($request, '删除版本记录', "#{$id}");
        return back()->with('ok', '版本记录已删除（线上更新配置未变，可在设置里关闭）');
    }

    public function settings(Request $request)
    {
        $config = [
            'update_enabled' => $this->configGet('update_enabled', '0'),
            'update_version_code' => $this->configGet('update_version_code', '1'),
            'update_version_name' => $this->configGet('update_version_name', '1.0.0'),
            'update_notes' => $this->configGet('update_notes', ''),
            'update_apk_url' => $this->configGet('update_apk_url', ''),
            'update_force' => $this->configGet('update_force', '0'),
            'mirror_enabled' => $this->configGet('mirror_enabled', '1'),
            'mirror_urls' => $this->configGet('mirror_urls', '[]'),
            'release_hook_token' => $this->configGet('release_hook_token', ''),
            'api_base' => $this->configGet('api_base', ''),
            'update_github_repo' => $this->configGet('update_github_repo', 'dawgnation1986/echox-quan'),
            'service_title' => $this->configGet('service_title', 'Echox 官方客服'),
            'service_desc' => $this->configGet('service_desc', ''),
            'service_hours' => $this->configGet('service_hours', ''),
            'service_qq' => $this->configGet('service_qq', ''),
            'service_wechat' => $this->configGet('service_wechat', ''),
            'service_link' => $this->configGet('service_link', ''),
            'service_notice' => $this->configGet('service_notice', ''),
            'service_user_id' => $this->configGet('service_user_id', '1'),
            'agreement_version' => $this->configGet('agreement_version', '1'),
            'express_enabled' => $this->configGet('express_enabled', '0'),
            'express_appcode' => $this->configGet('express_appcode', ''),
            'express_from' => $this->configGet('express_from', ''),
            'express_prefer' => $this->configGet('express_prefer', 'auto'),
            'source_commission_enabled' => $this->configGet('source_commission_enabled', '0'),
            'source_commission_percent' => $this->configGet('source_commission_percent', '0'),
            'invite_enabled' => $this->configGet('invite_enabled', '1'),
            'invite_reward_inviter' => $this->configGet('invite_reward_inviter', '20'),
            'invite_reward_invitee' => $this->configGet('invite_reward_invitee', '20'),
            'signin_base' => $this->configGet('signin_base', '5'),
            'signin_week_days' => $this->configGet('signin_week_days', '7'),
            'signin_week_bonus' => $this->configGet('signin_week_bonus', '50'),
            'asr_engine' => $this->configGet('asr_engine', 'local'),
            'asr_base_url' => $this->configGet('asr_base_url', ''),
            'asr_api_key' => $this->configGet('asr_api_key', ''),
            'asr_model' => $this->configGet('asr_model', ''),
            'asr_tencent_secret_id' => $this->configGet('asr_tencent_secret_id', ''),
            'asr_tencent_secret_key' => $this->configGet('asr_tencent_secret_key', ''),
            'asr_tencent_region' => $this->configGet('asr_tencent_region', 'ap-shanghai'),
            'asr_local_model' => $this->configGet('asr_local_model', ''),
            'rtc_enabled' => $this->configGet('rtc_enabled', '0'),
            'rtc_url' => $this->configGet('rtc_url', 'wss://app.miyuku.dpdns.org'),
            'rtc_api_key' => $this->configGet('rtc_api_key', ''),
            'rtc_api_secret' => $this->configGet('rtc_api_secret', ''),
        ];
        $mirrors = json_decode($config['mirror_urls'], true);
        $mirrorText = is_array($mirrors) ? implode("\n", $mirrors) : '';

        // 三个物流通道：主查询 / 备用查询 / 地图轨迹，额度是各套餐的总次数，已用是本项目真实调用计数
        $expressServices = [];
        foreach ([
            'main' => '全球快递物流查询（主）',
            'alt' => '全国快递物流查询（备用）',
            'map' => '快递查询地图轨迹（快递100）',
        ] as $key => $name) {
            $expressServices[] = [
                'key' => $key,
                'name' => $name,
                'used' => (int)$this->configGet('express_used_' . $key, '0'),
                'quota' => (int)$this->configGet('express_quota_' . $key, '100'),
            ];
        }
        return view('admin.settings', compact('config', 'mirrorText', 'expressServices'));
    }

    public function settingsSave(Request $request)
    {
        $keys = [
            'update_enabled',
            'update_version_code',
            'update_version_name',
            'update_notes',
            'update_apk_url',
        ];
        foreach ($keys as $key) {
            $this->configSet($key, (string)$request->input($key, ''));
        }
        $this->configSet('update_force', $request->boolean('update_force') ? '1' : '0');
        $this->configSet('mirror_enabled', $request->boolean('mirror_enabled') ? '1' : '0');
        $this->configSet('release_hook_token', trim((string)$request->input('release_hook_token', '')));

        $githubRepo = trim((string)$request->input('update_github_repo', ''));
        $this->configSet('update_github_repo', $githubRepo !== '' ? $githubRepo : 'dawgnation1986/echox-quan');

        $this->configSet('express_enabled', $request->boolean('express_enabled') ? '1' : '0');
        $this->configSet('express_appcode', trim((string)$request->input('express_appcode', '')));
        $this->configSet('source_commission_enabled', $request->boolean('source_commission_enabled') ? '1' : '0');
        $this->configSet('source_commission_percent', (string)max(0, min(100, (int)$request->input('source_commission_percent', 0))));
        $this->configSet('invite_enabled', $request->boolean('invite_enabled') ? '1' : '0');
        $this->configSet('invite_reward_inviter', (string)max(0, min(100000, (int)$request->input('invite_reward_inviter', 20))));
        $this->configSet('invite_reward_invitee', (string)max(0, min(100000, (int)$request->input('invite_reward_invitee', 20))));
        $this->configSet('signin_base', (string)max(0, min(10000, (int)$request->input('signin_base', 5))));
        $this->configSet('signin_week_days', (string)max(2, min(30, (int)$request->input('signin_week_days', 7))));
        $this->configSet('signin_week_bonus', (string)max(0, min(100000, (int)$request->input('signin_week_bonus', 50))));
        $this->configSet('express_from', mb_substr(trim((string)$request->input('express_from', '')), 0, 80));
        $prefer = (string)$request->input('express_prefer', 'auto');
        $this->configSet('express_prefer', in_array($prefer, ['auto', 'map', 'alt'], true) ? $prefer : 'auto');
        foreach (['main', 'alt', 'map'] as $key) {
            $this->configSet('express_quota_' . $key, (string)max(0, (int)$request->input('express_quota_' . $key, 100)));
        }
        $serviceKeys = ['service_title', 'service_desc', 'service_hours', 'service_qq', 'service_wechat', 'service_link', 'service_notice'];
        foreach ($serviceKeys as $key) {
            $this->configSet($key, mb_substr(trim((string)$request->input($key, '')), 0, 200));
        }
        $serviceUserId = (int)$request->input('service_user_id', 0);
        if ($serviceUserId > 0) {
            $this->configSet('service_user_id', (string)$serviceUserId);
        }

        $lines = preg_split('/\r\n|\r|\n/', (string)$request->input('mirror_urls', ''));
        $mirrors = [];
        foreach ($lines as $line) {
            $line = trim($line);
            if ($line !== '') {
                $mirrors[] = $line;
            }
        }
        $this->configSet('mirror_urls', json_encode($mirrors, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

        $apiBase = rtrim(trim((string)$request->input('api_base', '')), '/');
        if ($apiBase !== $this->configGet('api_base', '')) {
            $this->configSet('api_base', $apiBase);
            $this->logAction($request, '修改接口地址', $apiBase !== '' ? $apiBase : '留空，回退到默认接口地址');
        }

        $agreementVersion = preg_replace('/[^0-9A-Za-z._-]/', '', trim((string)$request->input('agreement_version', '1')));
        $this->configSet('agreement_version', $agreementVersion !== '' ? $agreementVersion : '1');

        // 语音识别（语音转文字）
        $asrEngine = (string)$request->input('asr_engine', 'local');
        if (!in_array($asrEngine, ['local', 'openai', 'tencent'], true)) {
            $asrEngine = 'local';
        }
        $this->configSet('asr_engine', $asrEngine);
        $this->configSet('asr_base_url', rtrim(trim((string)$request->input('asr_base_url', '')), '/'));
        $this->configSet('asr_api_key', trim((string)$request->input('asr_api_key', '')));
        $this->configSet('asr_model', trim((string)$request->input('asr_model', '')));
        $this->configSet('asr_tencent_secret_id', trim((string)$request->input('asr_tencent_secret_id', '')));
        $this->configSet('asr_tencent_secret_key', trim((string)$request->input('asr_tencent_secret_key', '')));
        $asrRegion = trim((string)$request->input('asr_tencent_region', ''));
        $this->configSet('asr_tencent_region', $asrRegion !== '' ? $asrRegion : 'ap-shanghai');
        $this->configSet('asr_local_model', trim((string)$request->input('asr_local_model', '')));

        // 语音/视频通话（LiveKit 自建通道）
        $this->configSet('rtc_enabled', $request->boolean('rtc_enabled') ? '1' : '0');
        $rtcUrl = rtrim(trim((string)$request->input('rtc_url', '')), '/');
        $this->configSet('rtc_url', $rtcUrl);
        $this->configSet('rtc_api_key', trim((string)$request->input('rtc_api_key', '')));
        $this->configSet('rtc_api_secret', trim((string)$request->input('rtc_api_secret', '')));

        $this->logAction($request, '修改更新与镜像设置');
        return back()->with('ok', '设置已保存，APP 下次检查更新时生效');
    }

    /** 数据检查：对照 schema_manifest 检查升级脚本要建的表与字段是否都装过 */
    public function dataCheck(Request $request)
    {
        $sqlDir = dirname(base_path()) . '/database';
        require_once $sqlDir . '/sql_tools.php';

        $result = null;
        $error = '';
        try {
            $pdo = DB::connection()->getPdo();
            $result = echox_schema_check($pdo, DB::connection()->getDatabaseName());
        } catch (Throwable $e) {
            $error = $e->getMessage();
        }
        return view('admin.data-check', compact('result', 'error'));
    }

    /** 一键补装：只执行缺失项对应的升级脚本，可反复点击 */
    public function dataCheckRepair(Request $request)
    {
        $sqlDir = dirname(base_path()) . '/database';
        require_once $sqlDir . '/sql_tools.php';

        try {
            $pdo = DB::connection()->getPdo();
            $check = echox_schema_check($pdo, DB::connection()->getDatabaseName());
            if ($check['ok']) {
                return redirect('/admin/settings/data-check')->with('ok', '数据表与字段都齐全，不需要补装');
            }
            if (empty($check['files'])) {
                $names = [];
                foreach ($check['manual'] as $item) {
                    $names[] = ($item['table'] ?? '') . (isset($item['name']) ? '.' . $item['name'] : '');
                }
                return redirect('/admin/settings/data-check')->with('err', '缺失的内容来自初始 schema.sql，不能自动覆盖，请手动导入或重新初始化数据库：' . implode('、', array_slice(array_unique($names), 0, 8)));
            }
            $run = echox_run_upgrade_set($pdo, $sqlDir, $check['files'], 4);
            if (!$run['ok']) {
                $first = (string)reset($run['errors']);
                $this->logAction($request, '补装数据库升级失败', mb_substr($first, 0, 400));
                return redirect('/admin/settings/data-check')->with('err', '补装中断：' . $first);
            }
            $this->logAction($request, '补装数据库升级', '执行 ' . $run['files'] . ' 个脚本，' . $run['executed'] . ' 条语句，跳过已存在 ' . $run['skipped'] . ' 条');
            return redirect('/admin/settings/data-check')->with('ok', '补装完成：已执行 ' . $run['files'] . ' 个升级脚本（执行 ' . $run['executed'] . ' 条，跳过已存在 ' . $run['skipped'] . ' 条）');
        } catch (Throwable $e) {
            return redirect('/admin/settings/data-check')->with('err', '补装失败：' . $e->getMessage());
        }
    }

    public function admins(Request $request)
    {
        $rows = DB::table('admin_users')->orderBy('id')->get();
        $roles = DB::table('admin_roles')->orderBy('id')->get();
        $roleMap = $roles->keyBy('code');
        $catalog = self::permissionCatalog();
        return view('admin.admins', compact('rows', 'roles', 'roleMap', 'catalog'));
    }

    /** 后台模块权限清单 */
    public static function permissionCatalog(): array
    {
        return [
            'dashboard' => '数据概览',
            'users' => '用户管理（含用户等级）',
            'sources' => '源码管理',
            'categories' => '分类管理',
            'comments' => '评论管理',
            'announcements' => '公告管理',
            'banners' => '首页横幅',
            'forums' => '论坛管理（节点 / 帖子 / 回复）',
            'messages' => '群聊消息',
            'feedbacks' => '用户反馈',
            'service' => '客服工作台',
            'goods' => '商城商品',
            'orders' => '订单管理',
            'recharge' => '充值套餐与订单',
            'pay' => '支付设置',
            'coupons' => '优惠券管理',
            'broadcast' => '通知群发',
            'releases' => '版本发布',
            'settings' => '更新与镜像',
            'admins' => '管理员与权限组',
            'logs' => '操作日志',
        ];
    }

    private function pickedPermissions(Request $request): string
    {
        $all = array_keys(self::permissionCatalog());
        $picked = array_values(array_intersect($all, (array)$request->input('permissions', [])));
        return implode(',', $picked);
    }

    public function roleStore(Request $request)
    {
        $name = trim((string)$request->input('name'));
        $code = strtolower(trim((string)$request->input('code')));
        if (mb_strlen($name) < 2) {
            return back()->with('err', '权限组名称至少 2 个字');
        }
        if (!preg_match('/^[a-z][a-z0-9_]{1,15}$/', $code)) {
            return back()->with('err', '标识需小写字母开头，2-16 位小写字母、数字或下划线');
        }
        if (DB::table('admin_roles')->where('code', $code)->exists()) {
            return back()->with('err', '该标识已存在');
        }
        DB::table('admin_roles')->insert([
            'name' => mb_substr($name, 0, 40),
            'code' => $code,
            'permissions' => $this->pickedPermissions($request),
            'status' => 1,
            'created_at' => now(),
        ]);
        $this->logAction($request, '新增权限组', $name . '(' . $code . ')');
        return back()->with('ok', '权限组已创建');
    }

    public function roleUpdate(Request $request, int $id)
    {
        $role = DB::table('admin_roles')->where('id', $id)->first();
        if (!$role) {
            return back()->with('err', '权限组不存在');
        }
        if ($role->code === 'admin') {
            return back()->with('err', '超级管理员默认拥有全部权限，不能修改');
        }
        DB::table('admin_roles')->where('id', $id)->update(['permissions' => $this->pickedPermissions($request)]);
        $this->logAction($request, '修改权限组', $role->name);
        return back()->with('ok', '「' . $role->name . '」权限已保存');
    }

    public function roleDelete(Request $request, int $id)
    {
        $role = DB::table('admin_roles')->where('id', $id)->first();
        if (!$role) {
            return back()->with('err', '权限组不存在');
        }
        if ($role->code === 'admin') {
            return back()->with('err', '超级管理员不能删除');
        }
        if (DB::table('admin_users')->where('role', $role->code)->exists()) {
            return back()->with('err', '还有管理员属于该权限组，请先调整他们的权限组');
        }
        DB::table('admin_roles')->where('id', $id)->delete();
        $this->logAction($request, '删除权限组', $role->name);
        return back()->with('ok', '权限组已删除');
    }

    public function adminRole(Request $request, int $id)
    {
        $code = (string)$request->input('role');
        if (!DB::table('admin_roles')->where('code', $code)->exists()) {
            return back()->with('err', '权限组不存在');
        }
        if ((int)$request->session()->get('admin_id') === $id) {
            return back()->with('err', '不能修改自己当前登录账号的权限组');
        }
        if ($this->isSuperAccount($id)) {
            return back()->with('err', '超级管理员的权限组不能改');
        }
        DB::table('admin_users')->where('id', $id)->update(['role' => $code]);
        $this->logAction($request, '调整管理员权限组', "#{$id} → {$code}");
        return back()->with('ok', '权限组已调整，对方下次刷新后台即生效');
    }

    public function adminStore(Request $request)
    {
        $username = trim((string)$request->input('username'));
        $password = (string)$request->input('password');
        if (mb_strlen($username) < 3 || mb_strlen($password) < 6) {
            return back()->with('err', '账号至少 3 位，密码至少 6 位');
        }
        if (DB::table('admin_users')->where('username', $username)->exists()) {
            return back()->with('err', '该账号已存在');
        }
        $role = (string)$request->input('role', 'ops');
        if (!DB::table('admin_roles')->where('code', $role)->exists()) {
            $role = 'ops';
        }
        // 只有超管能造出新的超管
        if ($this->roleIsSuper($role) && !$this->actorIsSuper($request)) {
            return back()->with('err', '只有超级管理员可以新增超级管理员');
        }
        DB::table('admin_users')->insert([
            'username' => $username,
            'password' => password_hash($password, PASSWORD_DEFAULT),
            'nickname' => mb_substr(trim((string)$request->input('nickname')) ?: $username, 0, 40),
            'role' => $role,
            'status' => 1,
            'created_at' => now(),
        ]);
        $this->logAction($request, '新增管理员', $username . '（' . $role . '）');
        return back()->with('ok', '管理员已添加');
    }

    public function adminPassword(Request $request, int $id)
    {
        $password = (string)$request->input('password');
        if (mb_strlen($password) < 6) {
            return back()->with('err', '密码至少 6 位');
        }
        // 超管密码只能本人改，别的管理员碰不到
        if ($this->isSuperAccount($id) && (int)$request->session()->get('admin_id') !== $id) {
            return back()->with('err', '超级管理员的密码只能本人修改');
        }
        DB::table('admin_users')->where('id', $id)->update(['password' => password_hash($password, PASSWORD_DEFAULT)]);
        $this->logAction($request, '修改管理员密码', "#{$id}");
        return back()->with('ok', '密码已更新');
    }

    public function adminDelete(Request $request, int $id)
    {
        if ((int)$request->session()->get('admin_id') === $id) {
            return back()->with('err', '不能删除当前登录的账号');
        }
        if ($this->isSuperAccount($id)) {
            return back()->with('err', '超级管理员账户不能删除');
        }
        if (!$this->actorIsSuper($request)) {
            return back()->with('err', '只有超级管理员可以删除后台账号');
        }
        if (DB::table('admin_users')->count() <= 1) {
            return back()->with('err', '至少需要保留一个管理员');
        }
        DB::table('admin_users')->where('id', $id)->delete();
        $this->logAction($request, '删除管理员', "#{$id}");
        return back()->with('ok', '管理员已删除');
    }

    /** 这个后台账号是不是超管（权限组为 *） */
    private function isSuperAccount(int $id): bool
    {
        $row = DB::table('admin_users')->where('id', $id)->first();
        return $row ? $this->roleIsSuper((string)$row->role) : false;
    }

    private function roleIsSuper(string $code): bool
    {
        $role = DB::table('admin_roles')->where('code', $code)->first();
        return $role ? trim((string)$role->permissions) === '*' : $code === 'admin';
    }

    /** 当前登录的人是不是超管 */
    private function actorIsSuper(Request $request): bool
    {
        return $this->isSuperAccount((int)$request->session()->get('admin_id', 0));
    }

    public function logs(Request $request)
    {
        $rows = DB::table('admin_logs')->orderByDesc('id')->limit(200)->get();
        return view('admin.logs', compact('rows'));
    }
}
