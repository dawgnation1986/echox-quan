<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    public function index()
    {
        $admin = DB::table('admin_users')->where('id', (int)session('admin_id'))->first();
        if ($admin && (string)$admin->role === 'service') {
            return redirect('/admin/service');
        }
        $count = fn(string $table) => DB::table($table)->count();
        $today = date('Y-m-d');

        $stats = [
            'users' => $count('users'),
            'sources' => $count('sources'),
            'comments' => $count('comments'),
            'orders' => $count('orders'),
            'feedbacks' => DB::table('feedbacks')->where('status', 0)->count(),
            'pending_sources' => DB::table('sources')->where('status', 0)->count(),
            'today_users' => DB::table('users')->where('created_at', '>=', $today . ' 00:00:00')->count(),
            'today_sources' => DB::table('sources')->where('created_at', '>=', $today . ' 00:00:00')->count(),
        ];

        $recentUsers = DB::table('users')->orderByDesc('id')->limit(6)->get();
        $recentSources = DB::table('sources')
            ->leftJoin('users', 'users.id', '=', 'sources.user_id')
            ->leftJoin('types', 'types.id', '=', 'sources.type_id')
            ->select('sources.*', 'users.nickname as author_nickname', 'users.username as author_username', 'types.name as type_name')
            ->orderByDesc('sources.id')
            ->limit(6)
            ->get();
        $recentLogs = DB::table('admin_logs')->orderByDesc('id')->limit(8)->get();

        return view('admin.dashboard', compact('stats', 'recentUsers', 'recentSources', 'recentLogs'));
    }
}
