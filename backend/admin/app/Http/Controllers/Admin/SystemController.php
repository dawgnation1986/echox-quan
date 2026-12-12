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
        ];
        $mirrors = json_decode($config['mirror_urls'], true);
        $mirrorText = is_array($mirrors) ? implode("\n", $mirrors) : '';

        return view('admin.settings', compact('config', 'mirrorText'));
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

        $this->logAction($request, '修改更新与镜像设置');
        return back()->with('ok', '设置已保存，APP 下次检查更新时生效');
    }

    public function admins(Request $request)
    {
        $rows = DB::table('admin_users')->orderBy('id')->get();
        return view('admin.admins', compact('rows'));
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
        DB::table('admin_users')->insert([
            'username' => $username,
            'password' => password_hash($password, PASSWORD_DEFAULT),
            'nickname' => mb_substr(trim((string)$request->input('nickname')) ?: $username, 0, 40),
            'role' => 'admin',
            'status' => 1,
            'created_at' => now(),
        ]);
        $this->logAction($request, '新增管理员', $username);
        return back()->with('ok', '管理员已添加');
    }

    public function adminPassword(Request $request, int $id)
    {
        $password = (string)$request->input('password');
        if (mb_strlen($password) < 6) {
            return back()->with('err', '密码至少 6 位');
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
        if (DB::table('admin_users')->count() <= 1) {
            return back()->with('err', '至少需要保留一个管理员');
        }
        DB::table('admin_users')->where('id', $id)->delete();
        $this->logAction($request, '删除管理员', "#{$id}");
        return back()->with('ok', '管理员已删除');
    }

    public function logs(Request $request)
    {
        $rows = DB::table('admin_logs')->orderByDesc('id')->limit(200)->get();
        return view('admin.logs', compact('rows'));
    }
}
