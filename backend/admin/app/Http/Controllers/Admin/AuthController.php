<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AuthController extends Controller
{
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

        $admin = DB::table('admin_users')->where('username', $username)->where('status', 1)->first();
        if (!$admin || !password_verify($password, $admin->password)) {
            return back()->withErrors(['username' => '账号或密码不正确'])->withInput();
        }

        $request->session()->regenerate();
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

        return redirect('/admin');
    }

    public function logout(Request $request)
    {
        $request->session()->forget('admin_id');
        $request->session()->regenerateToken();
        return redirect('/admin/login');
    }
}
