<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * 用户等级管理（B 站 LV0-LV6 经验体系）
 * 列出用户等级/经验、等级分布、今日经验、经验流水，并可按真实经验重算等级。
 */
class LevelController extends Controller
{
    use AdminOps;

    /** 与后端 level.php 的 LEVEL_EXP_TABLE 保持一致：下标即等级 */
    private const LEVEL_EXP = [0 => 0, 1 => 0, 2 => 200, 3 => 1500, 4 => 4500, 5 => 10800, 6 => 28800];

    public function index(Request $request)
    {
        $per = 20;
        $page = max(1, (int)$request->query('page', 1));
        $keyword = trim((string)$request->query('q', ''));
        $level = $request->query('level', '');
        $verified = $request->query('verified', '');

        $query = DB::table('users');
        if ($keyword !== '') {
            $query->where(function ($q) use ($keyword) {
                $q->where('username', 'like', "%{$keyword}%")
                    ->orWhere('nickname', 'like', "%{$keyword}%")
                    ->orWhere('email', 'like', "%{$keyword}%")
                    ->orWhere('id', $keyword);
            });
        }
        if ($level !== '' && $level !== null && is_numeric($level)) {
            $query->where('level', (int)$level);
        }
        if ($verified === '1' || $verified === '0') {
            $query->where('level_verified', (int)$verified);
        }

        $total = (clone $query)->count();
        $rows = $query->orderByDesc('exp')->orderByDesc('id')->forPage($page, $per)
            ->get(['id', 'username', 'nickname', 'email', 'avatar', 'level', 'exp', 'level_verified', 'status']);
        $pager = $this->pagination($total, $per, $page);

        $userIds = $rows->pluck('id')->all();
        $lastLogs = [];
        if (!empty($userIds)) {
            $recent = DB::table('level_exp_logs')->whereIn('user_id', $userIds)->orderByDesc('id')->limit(300)->get();
            foreach ($recent as $log) {
                if (!isset($lastLogs[$log->user_id])) {
                    $lastLogs[$log->user_id] = $log;
                }
            }
        }

        $distRaw = DB::table('users')->selectRaw('level, COUNT(*) as c')->groupBy('level')->pluck('c', 'level');
        $levelDist = [];
        for ($i = 0; $i <= 6; $i++) {
            $levelDist[$i] = (int)($distRaw[$i] ?? 0);
        }

        $today = date('Y-m-d');
        $stats = [
            'users' => DB::table('users')->count(),
            'verified' => DB::table('users')->where('level_verified', 1)->count(),
            'exp_total' => (int)DB::table('users')->sum('exp'),
            'today_exp' => (int)DB::table('level_exp_logs')->where('day', $today)->sum('amount'),
            'today_logs' => DB::table('level_exp_logs')->where('day', $today)->count(),
            'log_total' => DB::table('level_exp_logs')->count(),
        ];

        $logs = DB::table('level_exp_logs as l')
            ->leftJoin('users as u', 'u.id', '=', 'l.user_id')
            ->orderByDesc('l.id')
            ->limit(50)
            ->get([
                'l.id', 'l.user_id', 'l.action', 'l.amount', 'l.day', 'l.note', 'l.created_at',
                'u.username', 'u.nickname',
            ]);

        return view('admin.levels.index', compact(
            'rows', 'pager', 'keyword', 'level', 'verified', 'lastLogs', 'levelDist', 'stats', 'logs', 'today'
        ));
    }

    /** 按 exp / level_verified 重新计算 users.level（只修正等级字段，不改经验） */
    public function recalc(Request $request)
    {
        $changed = 0;
        $users = DB::table('users')->get(['id', 'exp', 'level', 'level_verified']);
        foreach ($users as $u) {
            $lv = 0;
            if ((int)$u->level_verified === 1) {
                $lv = 1;
                for ($i = 2; $i <= 6; $i++) {
                    if ((int)$u->exp >= self::LEVEL_EXP[$i]) {
                        $lv = $i;
                    }
                }
            }
            if ((int)$u->level !== $lv) {
                DB::table('users')->where('id', $u->id)->update(['level' => $lv]);
                $changed++;
            }
        }
        $this->logAction($request, '重算用户等级', "按真实经验重新计算用户等级，修正 {$changed} 个账号");
        return back()->with('ok', "已按真实经验重新计算等级，修正 {$changed} 个账号");
    }
}
