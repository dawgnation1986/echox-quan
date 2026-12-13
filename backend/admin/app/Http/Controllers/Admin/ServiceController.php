<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ServiceController extends Controller
{
    use AdminOps;

    /** 客服账号：APP 客服页会以该用户的身份与用户私信 */
    private function serviceUserId(): int
    {
        $id = (int)$this->configGet('service_user_id', '1');
        if ($id <= 0) {
            return 0;
        }
        return DB::table('users')->where('id', $id)->exists() ? $id : 0;
    }

    public function index(Request $request)
    {
        $serviceId = $this->serviceUserId();
        $serviceUser = $serviceId > 0 ? DB::table('users')->where('id', $serviceId)->first() : null;
        $accounts = DB::table('users')
            ->where('status', 1)
            ->orderByDesc('id')
            ->limit(300)
            ->get(['id', 'nickname', 'username']);

        $chatId = (int)$request->query('user', 0);
        $chatUser = null;
        $messages = [];
        if ($serviceId > 0 && $chatId > 0) {
            $chatUser = DB::table('users')->where('id', $chatId)->first();
            if ($chatUser) {
                DB::table('direct_messages')
                    ->where('from_id', $chatId)
                    ->where('to_id', $serviceId)
                    ->whereNull('read_at')
                    ->update(['read_at' => now()]);
                $messages = DB::select(
                    'SELECT * FROM direct_messages
                     WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)
                     ORDER BY id ASC LIMIT 300',
                    [$serviceId, $chatId, $chatId, $serviceId]
                );
            }
        }

        $rows = [];
        if ($serviceId > 0) {
            $rows = DB::select(
                'SELECT u.id, u.nickname, u.username, m.content AS last_message, m.created_at, m.from_id,
                        (SELECT COUNT(*) FROM direct_messages d
                         WHERE d.from_id = u.id AND d.to_id = ? AND d.read_at IS NULL) AS unread
                 FROM direct_messages m
                 INNER JOIN (
                    SELECT MAX(id) AS mid FROM direct_messages
                    WHERE from_id = ? OR to_id = ?
                    GROUP BY IF(from_id = ?, to_id, from_id)
                 ) t ON t.mid = m.id
                 INNER JOIN users u ON u.id = IF(m.from_id = ?, m.to_id, m.from_id)
                 ORDER BY m.id DESC LIMIT 100',
                [$serviceId, $serviceId, $serviceId, $serviceId, $serviceId]
            );
        }

        return view('admin.service', compact('serviceId', 'serviceUser', 'accounts', 'rows', 'chatUser', 'messages'));
    }

    public function reply(Request $request)
    {
        $serviceId = $this->serviceUserId();
        if ($serviceId <= 0) {
            return back()->with('err', '请先选择客服账号');
        }
        $userId = (int)$request->input('user_id');
        $content = mb_substr(trim((string)$request->input('content')), 0, 500);
        if ($userId <= 0 || $content === '') {
            return back()->with('err', '请填写回复内容');
        }
        $target = DB::table('users')->where('id', $userId)->first();
        if (!$target) {
            return back()->with('err', '用户不存在');
        }
        DB::table('direct_messages')->insert([
            'from_id' => $serviceId,
            'to_id' => $userId,
            'content' => $content,
            'created_at' => now(),
        ]);
        $serviceUser = DB::table('users')->where('id', $serviceId)->first();
        $name = $serviceUser ? ($serviceUser->nickname ?: $serviceUser->username) : '客服';
        // type=service：APP 通知列表点击后直接进入客服会话，不需要用户再手动找订单
        $this->pushNotify($userId, 'service', $name . ' 回复了你的消息', mb_substr($content, 0, 80), 0, 0, $serviceId);
        $this->logAction($request, '客服回复', '用户#' . $userId . ' ' . mb_substr($content, 0, 60));
        return redirect('/admin/service?user=' . $userId)->with('ok', '回复已发送，用户会收到站内通知');
    }

    public function account(Request $request)
    {
        $userId = (int)$request->input('service_user_id');
        if ($userId <= 0 || !DB::table('users')->where('id', $userId)->exists()) {
            return back()->with('err', '请选择有效的用户作为客服账号');
        }
        $this->configSet('service_user_id', (string)$userId);
        $this->logAction($request, '设置客服账号', '#' . $userId);
        return back()->with('ok', '客服账号已更新，APP 客服页会立即使用该账号');
    }
}
