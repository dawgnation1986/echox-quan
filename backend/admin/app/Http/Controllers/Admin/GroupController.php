<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * 群聊管理后台：群列表 / 群成员（管理员、禁言、移出）/ 群消息删除 / 全员禁言 / 解散恢复 /
 * 全局附件额度与最大人数。全部直接改库，APP 端 2-4 秒轮询即时同步。
 */
class GroupController extends Controller
{
    use AdminOps;

    private function globalQuota(): int
    {
        $v = (int)DB::table('app_config')->where('k', 'group_file_quota_mb')->value('v');
        return max(1, min(200, $v ?: 20));
    }

    private function globalMaxMembers(): int
    {
        $v = (int)DB::table('app_config')->where('k', 'group_max_members')->value('v');
        return max(2, min(2000, $v ?: 200));
    }

    private function systemMessage(int $groupId, string $text): void
    {
        DB::table('chat_group_messages')->insert([
            'group_id' => $groupId,
            'user_id' => 0,
            'content' => mb_substr($text, 0, 200),
            'type' => 'system',
            'created_at' => now(),
        ]);
    }

    /** 后台操作后推一条 WS 事件（group_update），APP 端 2.5 秒内即时同步；失败静默忽略（前端还有轮询兜底） */
    private function emitGroup(int $groupId): void
    {
        try {
            $root = dirname(base_path());
            $secretFile = $root . '/ws/ws-secret.txt';
            $secret = is_file($secretFile) ? trim((string)file_get_contents($secretFile)) : '';
            if (strlen($secret) < 16) {
                return;
            }
            $body = json_encode(['uids' => [], 'broadcast' => true, 'payload' => ['type' => 'group_update', 'group_id' => $groupId]], JSON_UNESCAPED_UNICODE);
            $ctx = stream_context_create([
                'http' => [
                    'method' => 'POST',
                    'header' => "Content-Type: application/json\r\nX-Echox-Ws-Secret: {$secret}\r\n",
                    'content' => $body,
                    'timeout' => 0.35,
                    'ignore_errors' => true,
                ],
            ]);
            @file_get_contents('http://127.0.0.1:7890/emit', false, $ctx);
        } catch (\Throwable $e) {
            // 忽略
        }
    }

    public function index(Request $request)
    {
        $keyword = trim((string)$request->query('q', ''));
        $query = DB::table('chat_groups as g')
            ->leftJoin('users as u', 'u.id', '=', 'g.owner_id')
            ->select(
                'g.*',
                'u.username as owner_username',
                'u.nickname as owner_nickname',
                DB::raw('(SELECT COUNT(*) FROM chat_group_members m WHERE m.group_id = g.id AND m.status = 1) as member_count'),
                DB::raw('(SELECT COUNT(*) FROM chat_group_messages gm WHERE gm.group_id = g.id) as message_count')
            )
            ->orderByDesc('g.id');
        if ($keyword !== '') {
            $query->where(function ($q) use ($keyword) {
                $q->where('g.name', 'like', '%' . $keyword . '%')
                    ->orWhere('g.id', $keyword)
                    ->orWhere('u.username', 'like', '%' . $keyword . '%');
            });
        }
        $rows = $query->limit(100)->get();
        $stats = [
            'total' => DB::table('chat_groups')->count(),
            'alive' => DB::table('chat_groups')->where('status', 1)->count(),
            'members' => DB::table('chat_group_members')->where('status', 1)->count(),
            'messages' => DB::table('chat_group_messages')->count(),
        ];
        return view('admin.groups', [
            'rows' => $rows,
            'stats' => $stats,
            'keyword' => $keyword,
            'quota' => $this->globalQuota(),
            'maxMembers' => $this->globalMaxMembers(),
        ]);
    }

    public function show($id)
    {
        $group = DB::table('chat_groups as g')
            ->leftJoin('users as u', 'u.id', '=', 'g.owner_id')
            ->select('g.*', 'u.username as owner_username', 'u.nickname as owner_nickname')
            ->where('g.id', (int)$id)
            ->first();
        if (!$group) {
            return redirect('/admin/groups')->with('err', '群聊不存在');
        }
        $members = DB::table('chat_group_members as m')
            ->join('users as u', 'u.id', '=', 'm.user_id')
            ->select('m.*', 'u.username', 'u.nickname', 'u.avatar')
            ->where('m.group_id', (int)$id)
            ->whereIn('m.status', [1, 2])
            ->orderByDesc('m.role')
            ->orderBy('m.id')
            ->limit(300)
            ->get();
        $messages = DB::table('chat_group_messages as gm')
            ->leftJoin('users as u', 'u.id', '=', 'gm.user_id')
            ->select('gm.*', 'u.username', 'u.nickname')
            ->where('gm.group_id', (int)$id)
            ->orderByDesc('gm.id')
            ->limit(120)
            ->get();
        $files = DB::table('chat_group_files as f')
            ->join('users as u', 'u.id', '=', 'f.user_id')
            ->select('f.*', 'u.username', 'u.nickname')
            ->where('f.group_id', (int)$id)
            ->orderByDesc('f.id')
            ->limit(100)
            ->get();
        return view('admin.group-show', [
            'group' => $group,
            'members' => $members,
            'messages' => $messages,
            'files' => $files,
            'quota' => $this->globalQuota(),
        ]);
    }

    public function settings(Request $request)
    {
        $quota = max(1, min(200, (int)$request->input('group_file_quota_mb', 20)));
        $maxMembers = max(2, min(2000, (int)$request->input('group_max_members', 200)));
        DB::table('app_config')->updateOrInsert(['k' => 'group_file_quota_mb'], ['v' => (string)$quota]);
        DB::table('app_config')->updateOrInsert(['k' => 'group_max_members'], ['v' => (string)$maxMembers]);
        $this->logAction($request, '群聊全局设置', '附件默认/上限 ' . $quota . 'MB，最大成员 ' . $maxMembers);
        return back()->with('ok', '全局设置已保存：附件上限 ' . $quota . 'MB、最大成员 ' . $maxMembers . '（APP 端轮询即时生效）');
    }

    public function update(Request $request, $id)
    {
        $group = DB::table('chat_groups')->where('id', (int)$id)->first();
        if (!$group) {
            return back()->with('err', '群聊不存在');
        }
        $setting = trim((string)$request->input('setting', ''));
        if ($setting === 'mute_all') {
            $on = (int)$request->input('value', 0) ? 1 : 0;
            DB::table('chat_groups')->where('id', (int)$id)->update(['muted_all' => $on, 'updated_at' => now()]);
            $this->systemMessage((int)$id, $on ? '管理员在后台开启了全员禁言' : '管理员在后台关闭了全员禁言');
            $this->emitGroup((int)$id);
            $this->logAction($request, '群聊全员禁言', '#' . $id . ' ' . $group->name . ' → ' . ($on ? '开启' : '关闭'));
            return back()->with('ok', $on ? '已开启全员禁言' : '已关闭全员禁言');
        }
        if ($setting === 'quota') {
            $q = max(0, min($this->globalQuota(), (int)$request->input('value', 0)));
            DB::table('chat_groups')->where('id', (int)$id)->update(['file_quota_mb' => $q, 'updated_at' => now()]);
            $this->logAction($request, '群聊附件额度', '#' . $id . ' ' . $group->name . ' → ' . ($q ?: '跟随全局'));
            return back()->with('ok', '本群附件上限已设为：' . ($q ? $q . 'MB' : '跟随全局'));
        }
        if ($setting === 'status') {
            $on = (int)$request->input('value', 1) ? 1 : 0;
            DB::table('chat_groups')->where('id', (int)$id)->update(['status' => $on, 'updated_at' => now()]);
            $this->systemMessage((int)$id, $on ? '群聊已恢复' : '管理员解散了群聊');
            $this->logAction($request, $on ? '恢复群聊' : '解散群聊', '#' . $id . ' ' . $group->name);
            return back()->with('ok', $on ? '群聊已恢复' : '群聊已解散');
        }
        if ($setting === 'notice') {
            $notice = mb_substr(trim((string)$request->input('value', '')), 0, 500);
            DB::table('chat_groups')->where('id', (int)$id)->update(['notice' => $notice, 'updated_at' => now()]);
            $this->systemMessage((int)$id, '管理员更新了群公告');
            $this->emitGroup((int)$id);
            return back()->with('ok', '群公告已更新');
        }
        return back()->with('err', '未知操作');
    }

    public function muteMember(Request $request, $id)
    {
        $uid = (int)$request->input('user_id', 0);
        $minutes = max(0, min(43200, (int)$request->input('minutes', 0)));
        $member = DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)->first();
        if (!$member || (int)$member->status !== 1) {
            return back()->with('err', '该成员不在群里');
        }
        if ((int)$member->role === 2) {
            return back()->with('err', '不能禁言群主');
        }
        if ($minutes <= 0) {
            DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)->update(['muted_until' => null]);
            $this->logAction($request, '解除群成员禁言', '群 #' . $id . ' 用户 #' . $uid);
            return back()->with('ok', '已解除禁言');
        }
        $until = date('Y-m-d H:i:s', time() + $minutes * 60);
        DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)->update(['muted_until' => $until]);
        $this->systemMessage((int)$id, '管理员在后台禁言了一位成员 ' . $minutes . ' 分钟');
        $this->emitGroup((int)$id);
        $this->logAction($request, '后台禁言群成员', '群 #' . $id . ' 用户 #' . $uid . ' ' . $minutes . ' 分钟');
        return back()->with('ok', '已禁言 ' . $minutes . ' 分钟（至 ' . $until . '）');
    }

    public function removeMember(Request $request, $id)
    {
        $uid = (int)$request->input('user_id', 0);
        $member = DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)->first();
        if (!$member || (int)$member->status !== 1) {
            return back()->with('err', '该成员不在群里');
        }
        if ((int)$member->role === 2) {
            return back()->with('err', '不能移出群主');
        }
        DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)
            ->update(['status' => 0, 'role' => 0, 'muted_until' => null]);
        $this->systemMessage((int)$id, '管理员在后台移出了一位成员');
        $this->emitGroup((int)$id);
        $this->logAction($request, '后台移出群成员', '群 #' . $id . ' 用户 #' . $uid);
        return back()->with('ok', '已移出群聊');
    }

    public function approve(Request $request, $id)
    {
        $uid = (int)$request->input('user_id', 0);
        $member = DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)->first();
        if (!$member || (int)$member->status !== 2) {
            return back()->with('err', '没有待审核的申请');
        }
        if ((int)$request->input('action', 'approve') === 'reject') {
            DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)->update(['status' => 0]);
            return back()->with('ok', '已拒绝入群申请');
        }
        DB::table('chat_group_members')->where('group_id', (int)$id)->where('user_id', $uid)->update(['status' => 1]);
        $this->systemMessage((int)$id, '管理员在后台同意了一位成员的入群申请');
        $this->emitGroup((int)$id);
        return back()->with('ok', '已同意入群');
    }

    public function deleteMessage(Request $request, $id, $messageId)
    {
        $msg = DB::table('chat_group_messages')->where('id', (int)$messageId)->where('group_id', (int)$id)->first();
        if (!$msg) {
            return back()->with('err', '消息不存在');
        }
        DB::table('chat_group_messages')->where('id', (int)$messageId)->delete();
        $this->emitGroup((int)$id);
        $this->logAction($request, '删除群消息', '群 #' . $id . ' 消息 #' . $messageId);
        return back()->with('ok', '消息已删除（成员端下一轮同步后消失）');
    }
}
