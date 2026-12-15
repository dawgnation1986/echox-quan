<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * APP 免密进后台。
 *
 * APP 端拿到的是后端签发的一次性票据（5 分钟、用一次就作废），
 * 这里兑换成后台会话，票据立刻置 used，重放没用。
 */
class SsoController extends Controller
{
    public function consume(Request $request)
    {
        $token = trim((string)$request->query('token', ''));
        if ($token === '' || strlen($token) < 32) {
            return redirect('/admin/login')->withErrors(['password' => '登录票据无效']);
        }

        $row = DB::table('admin_sso')
            ->where('token', $token)
            ->where('used', 0)
            ->where('expires_at', '>', now())
            ->first();
        if (!$row) {
            return redirect('/admin/login')->withErrors(['password' => '登录票据已失效，请回 APP 重新进入']);
        }

        // 抢行：只有把 used 从 0 改成 1 的那个请求能拿到会话
        $won = DB::table('admin_sso')->where('id', $row->id)->where('used', 0)->update(['used' => 1]);
        if (!$won) {
            return redirect('/admin/login')->withErrors(['password' => '登录票据已被使用']);
        }

        $admin = DB::table('admin_users')->where('user_id', (int)$row->user_id)->where('status', 1)->first();
        if (!$admin) {
            $admin = $this->provision((int)$row->user_id);
        }
        if (!$admin) {
            return redirect('/admin/login')->withErrors(['password' => '这个账号还不是后台成员']);
        }

        DB::table('admin_users')->where('id', $admin->id)->update(['last_login' => now()]);
        $request->session()->put('admin_id', (int)$admin->id);
        $request->session()->regenerate();

        return redirect('/admin');
    }

    /** APP 账户升级成管理员后，第一次进后台时补一个后台账号 */
    private function provision(int $userId): ?object
    {
        $user = DB::table('users')->where('id', $userId)->first();
        if (!$user) {
            return null;
        }
        $role = (string)($user->role ?? 'user');
        if (!in_array($role, ['admin', 'super'], true)) {
            return null;
        }

        $exists = DB::table('admin_users')->where('username', $user->username)->first();
        if ($exists) {
            DB::table('admin_users')->where('id', $exists->id)->update(['user_id' => $userId]);
            return DB::table('admin_users')->where('id', $exists->id)->first();
        }

        $id = DB::table('admin_users')->insertGetId([
            'user_id' => $userId,
            'username' => $user->username,
            'password' => bcrypt(Str::random(32)),
            'nickname' => $user->nickname ?: $user->username,
            'role' => $role === 'super' ? 'admin' : 'ops',
            'status' => 1,
            'created_at' => now(),
        ]);
        return DB::table('admin_users')->where('id', $id)->first();
    }
}
