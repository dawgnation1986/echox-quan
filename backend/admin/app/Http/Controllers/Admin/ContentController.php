<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ContentController extends Controller
{
    use AdminOps;

    public function announcements(Request $request)
    {
        $rows = DB::table('announcements')->orderByDesc('id')->limit(80)->get();
        return view('admin.announcements', compact('rows'));
    }

    public function announcementStore(Request $request)
    {
        $title = mb_substr(trim((string)$request->input('title')), 0, 80);
        $content = trim((string)$request->input('content'));
        if ($title === '' || $content === '') {
            return back()->with('err', '公告标题和内容都要填写');
        }
        $id = DB::table('announcements')->insertGetId([
            'title' => $title,
            'content' => $content,
            'level' => (string)$request->input('level', 'info'),
            'active' => 1,
            'created_at' => now(),
        ]);
        $this->logAction($request, '发布公告', "#{$id} {$title}");
        return back()->with('ok', '公告已发布，APP 首页会立即展示');
    }

    public function announcementDelete(Request $request, int $id)
    {
        DB::table('announcements')->where('id', $id)->delete();
        $this->logAction($request, '删除公告', "#{$id}");
        return back()->with('ok', '公告已删除');
    }

    public function messages(Request $request)
    {
        $rows = DB::table('messages')
            ->leftJoin('users', 'users.id', '=', 'messages.user_id')
            ->select('messages.*', 'users.nickname', 'users.username')
            ->orderByDesc('messages.id')
            ->limit(120)
            ->get();
        return view('admin.messages', compact('rows'));
    }

    public function messageStore(Request $request)
    {
        $content = mb_substr(trim((string)$request->input('content')), 0, 500);
        if ($content === '') {
            return back()->with('err', '消息内容不能为空');
        }
        DB::table('messages')->insert([
            'user_id' => 0,
            'content' => $content,
            'type' => 'text',
            'created_at' => now(),
        ]);
        $this->logAction($request, '群聊发言', mb_substr($content, 0, 60));
        return back()->with('ok', '消息已发出');
    }

    public function messageDelete(Request $request, int $id)
    {
        DB::table('messages')->where('id', $id)->delete();
        $this->logAction($request, '删除群聊消息', "#{$id}");
        return back()->with('ok', '消息已删除');
    }

    public function feedbacks(Request $request)
    {
        $status = $request->query('status', '');
        $query = DB::table('feedbacks')
            ->leftJoin('users', 'users.id', '=', 'feedbacks.user_id')
            ->select('feedbacks.*', 'users.nickname', 'users.username');
        if ($status !== '' && $status !== null) {
            $query->where('feedbacks.status', (int)$status);
        }
        $rows = $query->orderByDesc('feedbacks.id')->limit(100)->get();
        return view('admin.feedbacks', compact('rows', 'status'));
    }

    public function feedbackReply(Request $request, int $id)
    {
        $row = DB::table('feedbacks')->where('id', $id)->first();
        abort_if(!$row, 404);

        $reply = mb_substr(trim((string)$request->input('reply')), 0, 500);
        if ($reply === '') {
            return back()->with('err', '请填写回复内容');
        }
        DB::table('feedbacks')->where('id', $id)->update(['reply' => $reply, 'status' => 1]);
        $this->pushNotify((int)$row->user_id, 'system', '你的反馈已收到回复', $reply);
        $this->logAction($request, '回复反馈', "#{$id}");
        return back()->with('ok', '回复已发送，用户会收到站内通知');
    }
}
