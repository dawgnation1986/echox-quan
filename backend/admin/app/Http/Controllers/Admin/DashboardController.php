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

        // 近 7 日趋势：新增用户、充值金额
        $labels = [];
        $start = date('Y-m-d', strtotime('-6 days'));
        for ($i = 6; $i >= 0; $i--) {
            $day = date('Y-m-d', strtotime("-{$i} days"));
            $labels[$day] = date('m/d', strtotime($day));
        }
        $userMap = DB::table('users')
            ->where('created_at', '>=', $start . ' 00:00:00')
            ->selectRaw('DATE(created_at) AS d, COUNT(*) AS c')
            ->groupBy('d')
            ->pluck('c', 'd')
            ->all();
        $rechargeMap = DB::table('recharge_orders')
            ->where('status', 1)
            ->whereRaw('COALESCE(paid_at, created_at) >= ?', [$start . ' 00:00:00'])
            ->selectRaw('DATE(COALESCE(paid_at, created_at)) AS d, COALESCE(SUM(amount),0) AS s')
            ->groupBy('d')
            ->pluck('s', 'd')
            ->all();

        $trendUsers = [];
        $trendRecharge = [];
        $maxUsers = 0;
        $maxRecharge = 0.0;
        foreach ($labels as $day => $label) {
            $uc = (int)($userMap[$day] ?? 0);
            $rs = (float)($rechargeMap[$day] ?? 0);
            $maxUsers = max($maxUsers, $uc);
            $maxRecharge = max($maxRecharge, $rs);
            $trendUsers[] = ['label' => $label, 'count' => $uc, 'bucket' => 0];
            $trendRecharge[] = ['label' => $label, 'amount' => $rs, 'bucket' => 0];
        }
        foreach ($trendUsers as &$row) {
            $row['bucket'] = $maxUsers > 0 ? (int)(round($row['count'] / $maxUsers * 20) * 5) : 0;
        }
        unset($row);
        foreach ($trendRecharge as &$row) {
            $row['bucket'] = $maxRecharge > 0 ? (int)(round($row['amount'] / $maxRecharge * 20) * 5) : 0;
            $row['text'] = rtrim(rtrim(number_format($row['amount'], 2, '.', ''), '0'), '.');
        }
        unset($row);
        $sumUsers = array_sum(array_column($trendUsers, 'count'));
        $sumRecharge = array_sum(array_column($trendRecharge, 'amount'));

        // 热门源码排行：按下载量，其次浏览量
        $hotSources = DB::table('sources')
            ->where('status', 1)
            ->orderByDesc('download_count')
            ->orderByDesc('view_count')
            ->limit(5)
            ->get(['id', 'title', 'download_count', 'view_count']);
        $hotMax = 0;
        foreach ($hotSources as $row) {
            $hotMax = max($hotMax, (int)$row->download_count);
        }

        return view('admin.dashboard', compact(
            'stats',
            'recentUsers',
            'recentSources',
            'recentLogs',
            'trendUsers',
            'trendRecharge',
            'sumUsers',
            'sumRecharge',
            'hotSources',
            'hotMax'
        ));
    }
}
