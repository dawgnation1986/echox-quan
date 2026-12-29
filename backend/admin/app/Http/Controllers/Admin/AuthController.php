<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\BackendAccounts;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class AuthController extends Controller
{
    use BackendAccounts;

    public function showLogin(Request $request)
    {
        if ($request->session()->get('admin_id')) {
            return redirect('/admin');
        }
        return view('admin.auth.login');
    }

    public function login(Request $request)
    {
        $username = trim((string)$request->input('username'));
        $password = (string)$request->input('password');

        // 登录失败限制：同一账号 + IP 连续失败 5 次锁定 10 分钟
        $ip = (string)$request->ip();
        $failKey = 'admin_login_fail:' . sha1(strtolower($username) . '|' . $ip);
        $fail = Cache::get($failKey);
        if (is_array($fail) && (int)($fail['n'] ?? 0) >= 5 && (int)($fail['until'] ?? 0) > time()) {
            $mins = max(1, (int)ceil(((int)$fail['until'] - time()) / 60));
            return back()->withErrors(['username' => '登录失败次数过多，请 ' . $mins . ' 分钟后再试'])->withInput();
        }
        $failLogin = function () use ($failKey, $fail): string {
            $n = (int)($fail['n'] ?? 0);
            if ((int)($fail['until'] ?? 0) > 0 && (int)$fail['until'] <= time()) {
                $n = 0;
            }
            $n++;
            $until = $n >= 5 ? time() + 600 : 0;
            Cache::put($failKey, ['n' => $n, 'until' => $until], 3600);
            if ($until > 0) {
                return '账号或密码不正确，失败次数过多，已锁定 10 分钟';
            }
            return '账号或密码不正确';
        };

        $admin = DB::table('admin_users')->where('username', $username)->first();
        $ok = $admin && (int)$admin->status === 1 && password_verify($password, (string)$admin->password);

        if (!$ok) {
            // 后台账号被停用时不走 APP 密码兜底
            if ($admin && (int)$admin->status !== 1) {
                return back()->withErrors(['username' => $failLogin()])->withInput();
            }
            // 管理员、客服账号直接用 APP 账号密码也能登后台，密码在 APP 里改过后台跟着变
            $appUser = null;
            if ($admin) {
                if ((int)$admin->user_id > 0) {
                    $appUser = DB::table('users')->where('id', (int)$admin->user_id)->first();
                }
            } else {
                $appUser = DB::table('users')->where('username', $username)->first();
            }
            // 已有后台成员记录（含身份组管理里分配的自定义权限组）也允许 APP 密码登录并同步密码
            if ($appUser && ($this->backendRoleForUser($appUser) !== null || $admin !== null)
                && password_verify($password, (string)$appUser->password)) {
                if ($admin) {
                    DB::table('admin_users')->where('id', $admin->id)->update(['password' => (string)$appUser->password]);
                    $admin->password = (string)$appUser->password;
                } else {
                    $admin = $this->ensureBackendAccount($appUser);
                }
                $ok = $admin && (int)$admin->status === 1;
            }
        }
        if (!$ok) {
            return back()->withErrors(['username' => $failLogin()])->withInput();
        }
        Cache::forget($failKey);

        $request->session()->regenerate();
        $request->session()->put('admin_last_active', time());
        $request->session()->put('admin_id', (int)$admin->id);
        DB::table('admin_users')->where('id', $admin->id)->update(['last_login' => now()]);
        DB::table('admin_logs')->insert([
            'admin_id' => $admin->id,
            'admin_name' => $admin->nickname ?: $admin->username,
            'action' => '登录后台',
            'detail' => '来自 ' . $request->ip(),
            'ip' => (string)$request->ip(),
            'created_at' => now(),
        ]);

        if ((string)$admin->role === 'service') {
            return redirect('/admin/service');
        }
        return redirect('/admin');
    }

    public function logout(Request $request)
    {
        $request->session()->forget('admin_id');
        $request->session()->regenerateToken();
        return redirect('/admin/login');
    }
}
