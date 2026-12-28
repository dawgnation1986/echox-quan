<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Admin\Concerns\BackendAccounts;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ServiceController extends Controller
{
    use AdminOps;
    use BackendAccounts;

    /** 当前接待客服账号 */
    private function serviceUserId(): int
    {
        $id = (int)$this->configGet('service_user_id', '1');
        if ($id <= 0) {
            return 0;
        }
        return DB::table('users')->where('id', $id)->exists() ? $id : 0;
    }

    /** 客服账号列表（app_config.service_accounts 保存 id 列表） */
    private function serviceAccounts(): array
    {
        $current = $this->serviceUserId();
        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        if ($current > 0) {
            $ids[] = $current;
        }
        $ids = array_values(array_unique($ids));
        if (!$ids) {
            return [];
        }
        return DB::table('users')->whereIn('id', $ids)->orderBy('id')->get(['id', 'username', 'nickname', 'avatar'])->all();
    }

    public function index(Request $request)
    {
        $serviceId = $this->serviceUserId();
        $serviceUser = $serviceId > 0 ? DB::table('users')->where('id', $serviceId)->first() : null;
        $accounts = $this->serviceAccounts();

        $status = (string)$request->query('status', '');
        $keyword = trim((string)$request->query('keyword', ''));

        $query = DB::table('service_sessions')
            ->leftJoin('users', 'users.id', '=', 'service_sessions.user_id')
            ->select(
                'service_sessions.*',
                'users.nickname',
                'users.username',
                'users.avatar'
            );
        if ($status === 'pending') {
            $query->where('service_sessions.service_unread', '>', 0);
        }
        if ($keyword !== '') {
            $query->where(function ($sub) use ($keyword) {
                $sub->where('users.username', 'like', '%' . $keyword . '%')
                    ->orWhere('users.nickname', 'like', '%' . $keyword . '%')
                    ->orWhere('service_sessions.title', 'like', '%' . $keyword . '%')
                    ->orWhere('service_sessions.last_message', 'like', '%' . $keyword . '%');
            });
        }
        $sessions = $query->orderByDesc('service_sessions.last_at')->limit(100)->get();
        // users.avatar 存的是相对路径，列表里必须换成可访问地址，否则头像是破图
        foreach ($sessions as $row) {
            $row->avatar_url = $this->uploadUrl((string)$row->avatar);
        }
        $serviceAvatar = $serviceUser ? $this->uploadUrl((string)$serviceUser->avatar) : '';

        $sessionId = (int)$request->query('session', 0);
        // view=list 时只显示会话列表（手机端从聊天返回列表用），不要自动打开最近一条会话
        $showList = (string)$request->query('view', '') === 'list';
        if (!$showList && $sessionId <= 0 && $sessions->count() > 0) {
            $sessionId = (int)$sessions->first()->id;
        }

        $chatSession = null;
        $chatUser = null;
        $order = null;
        $messages = collect();
        $chatAvatar = '';
        if ($sessionId > 0) {
            $chatSession = DB::table('service_sessions')->where('id', $sessionId)->first();
            if ($chatSession) {
                $chatUser = DB::table('users')->where('id', $chatSession->user_id)->first();
                $chatAvatar = $chatUser ? $this->uploadUrl((string)$chatUser->avatar) : '';
                if ((int)$chatSession->order_id > 0) {
                    $order = DB::table('orders')->where('id', $chatSession->order_id)->first();
                }
                DB::table('service_messages')
                    ->where('session_id', $sessionId)
                    ->where('from_id', $chatSession->user_id)
                    ->whereNull('read_at')
                    ->update(['read_at' => now()]);
                DB::table('service_sessions')->where('id', $sessionId)->update(['service_unread' => 0]);
                $messages = DB::table('service_messages')
                    ->where('session_id', $sessionId)
                    ->orderBy('id')
                    ->limit(300)
                    ->get();
                // 语音消息：解出可播放地址与时长，给 blade 渲染 audio 播放器
                foreach ($messages as $msg) {
                    $msg->voice_url = '';
                    $msg->voice_sec = 0;
                    if (($msg->msg_type ?? '') === 'voice' && !empty($msg->voice)) {
                        $voiceData = json_decode((string)$msg->voice, true);
                        if (is_array($voiceData) && !empty($voiceData['path'])) {
                            $msg->voice_url = $this->uploadUrl((string)$voiceData['path']);
                            $msg->voice_sec = max(1, (int)($voiceData['duration'] ?? 1));
                        }
                    }
                }
            }
        }

        // 一条会话可能被多个客服接待过，头像和名字要按每条消息的实际发送者取
        $senders = [];
        $senderIds = $messages->pluck('from_id')->unique()->values()->all();
        if ($senderIds) {
            foreach (DB::table('users')->whereIn('id', $senderIds)->get(['id', 'nickname', 'username', 'avatar']) as $u) {
                $senders[(int)$u->id] = [
                    'name' => $u->nickname ?: $u->username,
                    'avatar' => $this->uploadUrl((string)$u->avatar),
                ];
            }
        }

        $pendingCount = DB::table('service_sessions')->where('service_unread', '>', 0)->count();

        // 会话自己的接待客服（切换过接待员时以会话上的为准）
        $chatServiceId = $chatSession && (int)$chatSession->service_id > 0 ? (int)$chatSession->service_id : $serviceId;
        $chatServiceUser = $chatServiceId > 0 ? DB::table('users')->where('id', $chatServiceId)->first() : null;
        $chatServiceName = $chatServiceUser ? ($chatServiceUser->nickname ?: $chatServiceUser->username) : '';

        return view('admin.service', compact(
            'serviceId',
            'serviceUser',
            'serviceAvatar',
            'chatServiceId',
            'chatServiceName',
            'chatAvatar',
            'accounts',
            'sessions',
            'sessionId',
            'chatSession',
            'chatUser',
            'order',
            'messages',
            'senders',
            'status',
            'keyword',
            'pendingCount'
        ));
    }

    /** 客服列表：单独一页管理所有客服账号与后台登录状态 */
    public function accountIndex(Request $request)
    {
        $currentId = $this->serviceUserId();
        $ids = $this->serviceAccountIds();
        $roleNames = DB::table('admin_roles')->pluck('name', 'code')->all();
        $accounts = [];
        if ($ids) {
            $users = DB::table('users')->whereIn('id', $ids)->orderBy('id')->get();
            $admins = DB::table('admin_users')->whereIn('user_id', $ids)->get()->keyBy('user_id');
            foreach ($users as $u) {
                $uid = (int)$u->id;
                $adm = $admins[$uid] ?? null;
                $accounts[] = (object)[
                    'id' => $uid,
                    'username' => (string)$u->username,
                    'nickname' => (string)($u->nickname ?: $u->username),
                    'avatar_url' => $this->uploadUrl((string)$u->avatar),
                    'created_at' => (string)($u->created_at ?? ''),
                    'is_current' => $uid === $currentId,
                    'can_login' => $this->backendRoleForUser($u) !== null && (!$adm || (int)$adm->status === 1),
                    'backend_username' => $adm ? (string)$adm->username : '',
                    'backend_role_name' => $adm ? (string)($roleNames[$adm->role] ?? $adm->role) : '',
                    'backend_disabled' => $adm && (int)$adm->status !== 1,
                    'backend_last_login' => $adm ? (string)($adm->last_login ?? '') : '',
                ];
            }
        }
        return view('admin.service_accounts', compact('accounts', 'currentId'));
    }

    /** 工作台轮询：只返回新消息和未读数，前端直接追加，不用整页刷新 */
    public function feed(Request $request)
    {
        $sessionId = (int)$request->query('session', 0);
        $afterId = (int)$request->query('after_id', 0);

        $unread = [];
        foreach (DB::table('service_sessions')->limit(200)->get(['id', 'service_unread']) as $s) {
            $unread[(string)$s->id] = (int)$s->service_unread;
        }

        $session = $sessionId > 0 ? DB::table('service_sessions')->where('id', $sessionId)->first() : null;
        if (!$session) {
            return response()->json(['ok' => 1, 'items' => [], 'unread' => $unread]);
        }

        $chatUser = DB::table('users')->where('id', $session->user_id)->first();
        $chatName = $chatUser ? ($chatUser->nickname ?: $chatUser->username) : ('用户#' . $session->user_id);
        $chatAvatar = $chatUser ? $this->uploadUrl((string)$chatUser->avatar) : '';

        // 打开着的会话视为已读
        DB::table('service_messages')
            ->where('session_id', $sessionId)
            ->where('from_id', $session->user_id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);
        DB::table('service_sessions')->where('id', $sessionId)->update(['service_unread' => 0]);
        $unread[(string)$sessionId] = 0;

        $agentId = (int)$session->service_id > 0 ? (int)$session->service_id : $this->serviceUserId();
        $agent = $agentId > 0 ? DB::table('users')->where('id', $agentId)->first() : null;

        $rows = DB::table('service_messages')
            ->where('session_id', $sessionId)
            ->where('id', '>', $afterId)
            ->orderBy('id')
            ->limit(50)
            ->get();

        $senderIds = $rows->pluck('from_id')->unique()->values()->all();
        $senders = [];
        if ($senderIds) {
            foreach (DB::table('users')->whereIn('id', $senderIds)->get(['id', 'nickname', 'username', 'avatar']) as $u) {
                $senders[(int)$u->id] = [
                    'name' => $u->nickname ?: $u->username,
                    'avatar' => $this->uploadUrl((string)$u->avatar),
                ];
            }
        }

        $items = [];
        foreach ($rows as $msg) {
            $dt = \Carbon\Carbon::parse($msg->created_at);
            $mine = (int)$msg->from_id !== (int)$session->user_id;
            $sender = $senders[(int)$msg->from_id] ?? [];
            $name = $sender['name'] ?? ($mine ? ($agent ? ($agent->nickname ?: $agent->username) : '客服') : $chatName);
            $avatar = $mine
                ? (string)($sender['avatar'] ?? '')
                : $chatAvatar;

            $voiceUrl = '';
            $voiceSec = 0;
            if (($msg->msg_type ?? '') === 'voice' && !empty($msg->voice)) {
                $voiceData = json_decode((string)$msg->voice, true);
                if (is_array($voiceData) && !empty($voiceData['path'])) {
                    $voiceUrl = $this->uploadUrl((string)$voiceData['path']);
                    $voiceSec = max(1, (int)($voiceData['duration'] ?? 1));
                }
            }
            if ($msg->msg_type === 'order') {
                $bubbleHtml = '<div class="svc-order-msg"><div class="t">订单信息</div><div class="c">' . nl2br(e($msg->content)) . '</div></div>';
            } elseif ($voiceUrl !== '') {
                $bubbleHtml = '<div class="svc-bubble svc-bubble-voice"><audio controls preload="none" src="' . e($voiceUrl) . '"></audio><span class="svc-voice-dur">' . $voiceSec . '″</span></div>';
            } else {
                $bubbleHtml = '<div class="svc-bubble">' . nl2br(e($msg->content)) . '</div>';
            }
            $html = '<div class="svc-msg ' . ($mine ? 'out' : 'in') . '">'
                . '<div class="svc-msg-ava">'
                . ($avatar !== '' ? '<img src="' . e($avatar) . '" alt="">' : e(mb_substr($name, 0, 1)))
                . '</div><div class="svc-msg-body">'
                . $bubbleHtml
                . '<div class="svc-msg-time">' . $dt->format('H:i') . '</div>'
                . '</div></div>';

            $items[] = [
                'id' => (int)$msg->id,
                'day' => $dt->format('Y-m-d'),
                'day_label' => $dt->isToday() ? '今天' : ($dt->isYesterday() ? '昨天' : $dt->format('Y年m月d日')),
                'html' => $html,
            ];
        }

        return response()->json([
            'ok' => 1,
            'items' => $items,
            'unread' => $unread,
            'agent_name' => $agent ? ($agent->nickname ?: $agent->username) : '',
        ]);
    }

    public function reply(Request $request)
    {
        $serviceId = $this->serviceUserId();
        if ($serviceId <= 0) {
            return back()->with('err', '请先添加并选择客服账号');
        }
        $sessionId = (int)$request->input('session_id');
        $content = trim((string)$request->input('content'));
        $msgType = (string)$request->input('msg_type', 'text');
        $session = DB::table('service_sessions')->where('id', $sessionId)->first();
        if (!$session) {
            return back()->with('err', '会话不存在');
        }
        // 回复人按这条会话当前的接待客服算（切换过接待员时以会话上的为准）
        $senderId = (int)$session->service_id > 0 ? (int)$session->service_id : $serviceId;

        if ($msgType === 'order') {
            if ((int)$session->order_id <= 0) {
                return back()->with('err', '当前会话没有关联订单');
            }
            $order = DB::table('orders')->where('id', $session->order_id)->first();
            if (!$order) {
                return back()->with('err', '订单已不存在');
            }
            $logistics = trim((string)$order->tracking_no) !== ''
                ? (trim((string)$order->express_company) . ' ' . $order->tracking_no)
                : '待发货';
            $statusText = ['待发货', '已发货', '已完成', '已取消'][(int)$order->status] ?? '待发货';
            $content = "【订单信息】\n订单号：" . $order->order_no
                . "\n商品：" . $order->goods_name . ' x' . (int)$order->quantity
                . "\n状态：" . $statusText
                . "\n物流：" . $logistics
                . "\n金额：" . (int)$order->amount . ' 回生点';
        } else {
            $content = mb_substr($content, 0, 500);
            if ($content === '') {
                return back()->with('err', '请填写回复内容');
            }
        }

        DB::table('service_messages')->insert([
            'session_id' => $sessionId,
            'from_id' => $senderId,
            'to_id' => $session->user_id,
            'content' => $content,
            'msg_type' => $msgType === 'order' ? 'order' : 'text',
            'order_id' => (int)$session->order_id,
            'created_at' => now(),
        ]);
        DB::table('service_sessions')->where('id', $sessionId)->update([
            'last_message' => mb_substr(preg_replace('/\s+/', ' ', $content), 0, 80),
            'last_at' => now(),
            'service_id' => $senderId,
            'user_unread' => DB::raw('user_unread + 1'),
            'service_unread' => 0,
        ]);

        $serviceUser = DB::table('users')->where('id', $senderId)->first();
        $name = $serviceUser ? ($serviceUser->nickname ?: $serviceUser->username) : '客服';
        $this->pushNotify(
            (int)$session->user_id,
            'service',
            $name . ' 回复了你的消息',
            mb_substr(preg_replace('/\s+/', ' ', $content), 0, 80),
            0,
            (int)$session->order_id,
            $serviceId
        );
        $this->logAction($request, '客服回复', '会话#' . $sessionId . ' ' . mb_substr($content, 0, 60));

        return redirect('/admin/service?session=' . $sessionId)->with('ok', '回复已发送，用户会收到站内通知');
    }

    /** 切换当前客服账号 */
    public function account(Request $request)
    {
        $userId = (int)$request->input('service_user_id');
        $user = $userId > 0 ? DB::table('users')->where('id', $userId)->first() : null;
        if (!$user) {
            return back()->with('err', '请选择有效的客服账号');
        }
        $name = $user->nickname ?: $user->username;

        // 被切换到的账号要留在客服账号列表里，方便随时切回
        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        if (!in_array($userId, $ids, true)) {
            $ids[] = $userId;
            $this->configSet('service_accounts', implode(',', array_values(array_unique($ids))));
        }

        $sessionId = (int)$request->input('session_id');
        $session = $sessionId > 0 ? DB::table('service_sessions')->where('id', $sessionId)->first() : null;

        // 没有指定会话时，改的是「默认接待」，只影响之后新进来的会话，不动已有会话
        if (!$session) {
            if ($this->serviceUserId() === $userId) {
                return back()->with('ok', '默认接待已经是「' . $name . '」');
            }
            $this->configSet('service_user_id', (string)$userId);
            $this->logAction($request, '设置默认接待客服', '#' . $userId);
            return back()->with('ok', '默认接待客服已改为「' . $name . '」，只对之后新进来的会话生效');
        }

        $oldId = (int)$session->service_id;
        if ($oldId === $userId) {
            return back()->with('ok', '这条会话已经由「' . $name . '」接待');
        }
        $oldUser = $oldId > 0 ? DB::table('users')->where('id', $oldId)->first() : null;
        $oldName = $oldUser ? ($oldUser->nickname ?: $oldUser->username) : '';
        $notice = $oldName !== ''
            ? '接待客服已由「' . $oldName . '」切换为「' . $name . '」，接下来由「' . $name . '」继续为您服务。'
            : '接待客服已切换为「' . $name . '」，接下来由我继续为您服务。';

        // 只改这一条会话，并给这位用户发一条交接提示
        DB::table('service_messages')->insert([
            'session_id' => (int)$session->id,
            'from_id' => $userId,
            'to_id' => (int)$session->user_id,
            'content' => $notice,
            'msg_type' => 'text',
            'order_id' => (int)$session->order_id,
            'created_at' => now(),
        ]);
        DB::table('service_sessions')->where('id', $session->id)->update([
            'service_id' => $userId,
            'last_message' => mb_substr($notice, 0, 80),
            'last_at' => now(),
            'user_unread' => DB::raw('user_unread + 1'),
            'service_unread' => 0,
        ]);
        $this->pushNotify(
            (int)$session->user_id,
            'service',
            '接待客服已切换为「' . $name . '」',
            $notice,
            0,
            (int)$session->order_id,
            $userId
        );

        $this->logAction($request, '切换会话接待', '会话#' . $session->id . ' → ' . $name);

        return back()->with('ok', '这条会话的接待客服已切换为「' . $name . '」，用户会收到一条交接提示');
    }

    /** 新增客服账号（可直接用该账号登录 APP） */
    public function accountStore(Request $request)
    {
        $username = trim((string)$request->input('username'));
        $password = (string)$request->input('password');
        $nickname = mb_substr(trim((string)$request->input('nickname')), 0, 20);
        if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{2,15}$/', $username)) {
            return back()->with('err', '客服账号需 3-16 位，字母开头，仅含字母数字下划线');
        }
        if (strlen($password) < 6) {
            return back()->with('err', '密码至少 6 位');
        }
        if (DB::table('users')->where('username', $username)->exists()) {
            return back()->with('err', '该账号已存在');
        }
        $id = DB::table('users')->insertGetId([
            'username' => $username,
            'email' => '',
            'password' => password_hash($password, PASSWORD_DEFAULT),
            'nickname' => $nickname !== '' ? $nickname : $username,
            'avatar' => '',
            'bio' => 'Echox 官方客服',
            'coin' => 0,
            'heat' => 0,
            'status' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        $ids[] = $id;
        $this->configSet('service_accounts', implode(',', array_unique($ids)));
        if ($this->serviceUserId() <= 0) {
            $this->configSet('service_user_id', (string)$id);
        }
        $user = DB::table('users')->where('id', $id)->first();
        if ($user) {
            $this->ensureBackendAccount($user);
        }
        $this->logAction($request, '新增客服账号', $username);
        return back()->with('ok', '客服账号已创建，可直接用这个账号密码登录后台（客服权限组）');
    }

    /** 把已有用户设为客服账号（用户管理里的「设为客服」） */
    public function accountAttach(Request $request, int $id)
    {
        $user = DB::table('users')->where('id', $id)->first();
        if (!$user) {
            return back()->with('err', '用户不存在');
        }
        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        $ids[] = $id;
        $this->configSet('service_accounts', implode(',', array_values(array_unique($ids))));
        if ($this->serviceUserId() <= 0) {
            $this->configSet('service_user_id', (string)$id);
        }
        $this->ensureBackendAccount($user);
        $this->logAction($request, '设为客服账号', '#' . $id);
        return back()->with('ok', '已把「' . ($user->nickname ?: $user->username) . '」设为客服账号，现在可以用它登录后台');
    }

    /** 从选人弹层把已有用户设为客服 */
    public function accountAttachExisting(Request $request)
    {
        $ids = array_filter(array_map('intval', explode(',', (string)$request->input('user_ids', ''))));
        $id = (int)($ids[0] ?? 0);
        $user = $id > 0 ? DB::table('users')->where('id', $id)->first() : null;
        if (!$user) {
            return back()->with('err', '请先选一个要设为客服的用户');
        }
        $list = $this->serviceAccountIds();
        $list[] = $id;
        $this->configSet('service_accounts', implode(',', array_values(array_unique($list))));
        if ($this->serviceUserId() <= 0) {
            $this->configSet('service_user_id', (string)$id);
        }
        $this->ensureBackendAccount($user);
        $this->logAction($request, '设为客服账号', '#' . $id);
        return redirect('/admin/service/accounts')
            ->with('ok', '已把「' . ($user->nickname ?: $user->username) . '」设为客服账号，可在后台登录页用它的账号密码登录');
    }

    /** 取消客服身份，不影响该用户正常使用 APP */
    public function accountDetach(Request $request, int $id)
    {
        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        $ids = array_values(array_diff(array_unique($ids), [$id]));
        $this->configSet('service_accounts', implode(',', $ids));
        if ((int)$this->configGet('service_user_id', '0') === $id) {
            $this->configSet('service_user_id', (string)($ids[0] ?? 0));
        }
        $this->revokeBackendAccount($id);
        $this->logAction($request, '取消客服账号', '#' . $id);
        return back()->with('ok', '已取消该用户的客服身份');
    }

    /** 移除客服账号（仅移出客服列表，不删除用户） */
    public function accountDelete(Request $request, int $id)
    {
        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        $ids = array_values(array_diff(array_unique($ids), [$id]));
        $this->configSet('service_accounts', implode(',', $ids));
        if ($this->serviceUserId() === $id) {
            $this->configSet('service_user_id', (string)($ids[0] ?? 0));
        }
        $this->revokeBackendAccount($id);
        $this->logAction($request, '移除客服账号', '#' . $id);
        return back()->with('ok', '已移出客服列表');
    }
}
