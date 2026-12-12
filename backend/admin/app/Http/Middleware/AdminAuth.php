<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class AdminAuth
{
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
        view()->share('adminUser', $admin);
        return $next($request);
    }
}
