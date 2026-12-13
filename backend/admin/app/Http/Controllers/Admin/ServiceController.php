<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ServiceController extends Controller
{
    use AdminOps;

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

        return view('admin.service', compact(
            'serviceId',
            'serviceUser',
            'serviceAvatar',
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
            'from_id' => $serviceId,
            'to_id' => $session->user_id,
            'content' => $content,
            'msg_type' => $msgType === 'order' ? 'order' : 'text',
            'order_id' => (int)$session->order_id,
            'created_at' => now(),
        ]);
        // 老版本 APP 的「联系客服」仍读私信，这里镜像一份，保证老客户端也能收到回复
        DB::table('direct_messages')->insert([
            'from_id' => $serviceId,
            'to_id' => (int)$session->user_id,
            'content' => $content,
            'created_at' => now(),
        ]);
        DB::table('service_sessions')->where('id', $sessionId)->update([
            'last_message' => mb_substr(preg_replace('/\s+/', ' ', $content), 0, 80),
            'last_at' => now(),
            'service_id' => $serviceId,
            'user_unread' => DB::raw('user_unread + 1'),
            'service_unread' => 0,
        ]);

        $serviceUser = DB::table('users')->where('id', $serviceId)->first();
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

        $oldId = $this->serviceUserId();
        if ($oldId === $userId) {
            return back()->with('ok', '当前已经是「' . ($user->nickname ?: $user->username) . '」接待');
        }

        // 新旧客服都留在客服账号列表里，切换后还能切回来
        $ids = array_filter(array_map('intval', explode(',', (string)$this->configGet('service_accounts', ''))));
        foreach ([$oldId, $userId] as $keep) {
            if ($keep > 0 && !in_array($keep, $ids, true)) {
                $ids[] = $keep;
            }
        }
        $this->configSet('service_accounts', implode(',', array_values(array_unique($ids))));
        $this->configSet('service_user_id', (string)$userId);

        $name = $user->nickname ?: $user->username;
        $oldUser = $oldId > 0 ? DB::table('users')->where('id', $oldId)->first() : null;
        $oldName = $oldUser ? ($oldUser->nickname ?: $oldUser->username) : '';
        $notice = $oldName !== ''
            ? '接待客服已由「' . $oldName . '」切换为「' . $name . '」，接下来由「' . $name . '」继续为您服务。'
            : '接待客服已切换为「' . $name . '」，接下来由我继续为您服务。';

        // 给最近一天还有互动的会话发一条交接提示，用户在 APP 里能直接看到
        $notified = 0;
        $recent = DB::table('service_sessions')
            ->where('user_id', '>', 0)
            ->where('last_at', '>=', now()->subDay())
            ->get();
        foreach ($recent as $session) {
            DB::table('service_messages')->insert([
                'session_id' => (int)$session->id,
                'from_id' => $userId,
                'to_id' => (int)$session->user_id,
                'content' => $notice,
                'msg_type' => 'text',
                'order_id' => (int)$session->order_id,
                'created_at' => now(),
            ]);
            // 老版本 APP 走私信，镜像一份保证也能收到
            DB::table('direct_messages')->insert([
                'from_id' => $userId,
                'to_id' => (int)$session->user_id,
                'content' => $notice,
                'created_at' => now(),
            ]);
            DB::table('service_sessions')->where('id', $session->id)->update([
                'service_id' => $userId,
                'last_message' => mb_substr($notice, 0, 80),
                'last_at' => now(),
                'user_unread' => DB::raw('user_unread + 1'),
            ]);
            $this->pushNotify(
                (int)$session->user_id,
                'service',
                '客服已切换为「' . $name . '」',
                $notice,
                0,
                (int)$session->order_id,
                $userId
            );
            $notified++;
        }

        $this->logAction($request, '设置当前客服账号', '#' . $userId . ' 并通知 ' . $notified . ' 个会话');

        return back()->with('ok', '当前客服账号已切换为「' . $name . '」，已给 ' . $notified . ' 个进行中的会话发送交接提示');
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
        $this->logAction($request, '新增客服账号', $username);
        return back()->with('ok', '客服账号已创建，可继续为该账号分配接待');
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
        $this->logAction($request, '设为客服账号', '#' . $id);
        return back()->with('ok', '已把「' . ($user->nickname ?: $user->username) . '」设为客服账号');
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
        $this->logAction($request, '移除客服账号', '#' . $id);
        return back()->with('ok', '已移出客服列表');
    }
}
