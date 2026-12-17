<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * 论坛管理：节点 / 帖子（审核、置顶、精华、删除）/ 回复
 */
class ForumAdminController extends Controller
{
    use AdminOps;

    /* ------------------------------------------------------------ 节点 */

    public function nodes(Request $request)
    {
        $rows = DB::table('forum_nodes as n')
            ->select('n.*')
            ->selectSub(
                DB::table('forum_topics as t')->selectRaw('COUNT(*)')->whereColumn('t.node_id', 'n.id')->where('t.status', 1),
                'topic_count'
            )
            ->orderBy('n.sort')
            ->orderBy('n.id')
            ->get();

        $editing = null;
        $editId = (int)$request->query('edit', 0);
        if ($editId > 0) {
            $editing = DB::table('forum_nodes')->where('id', $editId)->first();
        }
        return view('admin.forum-nodes', compact('rows', 'editing'));
    }

    public function nodeStore(Request $request)
    {
        $data = $this->nodePayload($request);
        if (is_string($data)) {
            return back()->withInput()->with('err', $data);
        }
        if (DB::table('forum_nodes')->where('slug', $data['slug'])->exists()) {
            return back()->withInput()->with('err', '节点别名已存在，请换一个');
        }
        $id = DB::table('forum_nodes')->insertGetId($data + ['created_at' => now()]);
        $this->logAction($request, '新增论坛节点', "#{$id} {$data['name']}");
        return redirect('/admin/forum/nodes')->with('ok', '节点已添加');
    }

    public function nodeUpdate(Request $request, int $id)
    {
        $row = DB::table('forum_nodes')->where('id', $id)->first();
        abort_if(!$row, 404);
        $data = $this->nodePayload($request);
        if (is_string($data)) {
            return back()->withInput()->with('err', $data);
        }
        if (DB::table('forum_nodes')->where('slug', $data['slug'])->where('id', '!=', $id)->exists()) {
            return back()->withInput()->with('err', '节点别名已存在，请换一个');
        }
        DB::table('forum_nodes')->where('id', $id)->update($data);
        $this->logAction($request, '编辑论坛节点', "#{$id} {$data['name']}");
        return redirect('/admin/forum/nodes')->with('ok', '节点已保存');
    }

    public function nodeDelete(Request $request, int $id)
    {
        $row = DB::table('forum_nodes')->where('id', $id)->first();
        abort_if(!$row, 404);
        $count = DB::table('forum_topics')->where('node_id', $id)->count();
        if ($count > 0) {
            return back()->with('err', "该节点下还有 {$count} 篇帖子，请先在「论坛帖子」里处理后再删除");
        }
        DB::table('forum_nodes')->where('id', $id)->delete();
        $this->logAction($request, '删除论坛节点', "#{$id} {$row->name}");
        return redirect('/admin/forum/nodes')->with('ok', '节点已删除');
    }

    private function nodePayload(Request $request)
    {
        $name = mb_substr(trim((string)$request->input('name', '')), 0, 30);
        if ($name === '') {
            return '请填写节点名称';
        }
        $slug = strtolower(trim((string)$request->input('slug', '')));
        if ($slug === '') {
            $slug = 'node' . time();
        }
        if (!preg_match('/^[a-z0-9][a-z0-9-]{0,23}$/', $slug)) {
            return '节点别名只能是 1-24 位小写字母、数字或短横线';
        }
        $color = trim((string)$request->input('color', '#2563eb'));
        if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color)) {
            $color = '#2563eb';
        }
        return [
            'name' => $name,
            'slug' => $slug,
            'description' => mb_substr(trim((string)$request->input('description', '')), 0, 120),
            'color' => $color,
            'sort' => (int)$request->input('sort', 0),
            'active' => (int)$request->input('active', 1) === 1 ? 1 : 0,
        ];
    }

    /* ------------------------------------------------------------ 帖子 */

    public function topics(Request $request)
    {
        $keyword = trim((string)$request->query('q', ''));
        $nodeId = (int)$request->query('node', 0);
        $audit = $request->query('audit', '');
        $flag = (string)$request->query('flag', '');

        $query = DB::table('forum_topics as t')
            ->join('forum_nodes as n', 'n.id', '=', 't.node_id')
            ->join('users as u', 'u.id', '=', 't.user_id')
            ->select('t.*', 'n.name as node_name', 'n.color as node_color', 'u.nickname', 'u.username');

        if ($keyword !== '') {
            $like = '%' . $keyword . '%';
            $query->where(function ($w) use ($like) {
                $w->where('t.title', 'like', $like)->orWhere('t.content', 'like', $like);
            });
        }
        if ($nodeId > 0) {
            $query->where('t.node_id', $nodeId);
        }
        if ($audit !== '' && $audit !== null && in_array((int)$audit, [0, 1, 2], true)) {
            $query->where('t.audit_status', (int)$audit);
        }
        if ($flag === 'essence') {
            $query->where('t.essence', 1);
        } elseif ($flag === 'pinned') {
            $query->where('t.pinned', 1);
        } elseif ($flag === 'deleted') {
            $query->where('t.status', 0);
        } elseif ($flag !== 'all') {
            $query->where('t.status', 1);
        }

        $rows = $query->orderByDesc('t.pinned')->orderByDesc('t.id')->limit(120)->get();
        $nodes = DB::table('forum_nodes')->orderBy('sort')->orderBy('id')->get();
        $counts = [
            'all' => DB::table('forum_topics')->where('status', 1)->count(),
            'pending' => DB::table('forum_topics')->where('status', 1)->where('audit_status', 0)->count(),
            'rejected' => DB::table('forum_topics')->where('status', 1)->where('audit_status', 2)->count(),
            'essence' => DB::table('forum_topics')->where('status', 1)->where('essence', 1)->count(),
        ];
        return view('admin.forum-topics', compact('rows', 'nodes', 'keyword', 'nodeId', 'audit', 'flag', 'counts'));
    }

    public function topicAction(Request $request, int $id)
    {
        $row = DB::table('forum_topics')->where('id', $id)->first();
        abort_if(!$row, 404);
        $action = (string)$request->input('action', '');
        $title = mb_substr((string)$row->title, 0, 40);

        switch ($action) {
            case 'pin':
                $next = (int)$row->pinned === 1 ? 0 : 1;
                DB::table('forum_topics')->where('id', $id)->update(['pinned' => $next, 'updated_at' => now()]);
                $this->logAction($request, $next ? '置顶帖子' : '取消置顶', "#{$id} {$title}");
                return back()->with('ok', $next ? '已置顶' : '已取消置顶');
            case 'essence':
                $next = (int)$row->essence === 1 ? 0 : 1;
                DB::table('forum_topics')->where('id', $id)->update(['essence' => $next, 'updated_at' => now()]);
                $this->logAction($request, $next ? '设为精华' : '取消精华', "#{$id} {$title}");
                return back()->with('ok', $next ? '已设为精华' : '已取消精华');
            case 'approve':
                DB::table('forum_topics')->where('id', $id)->update(['audit_status' => 1, 'audit_reason' => '', 'status' => 1, 'updated_at' => now()]);
                $this->pushNotify((int)$row->user_id, 'audit', '你的帖子已通过审核', $title, $id);
                $this->logAction($request, '审核通过帖子', "#{$id} {$title}");
                return back()->with('ok', '已通过审核，帖子对外展示');
            case 'pending':
                DB::table('forum_topics')->where('id', $id)->update(['audit_status' => 0, 'updated_at' => now()]);
                $this->logAction($request, '设为待审核', "#{$id} {$title}");
                return back()->with('ok', '已设为待审核（仅作者可见）');
            case 'reject':
                $reason = mb_substr(trim((string)$request->input('reason', '')), 0, 200);
                if ($reason === '') {
                    return back()->with('err', '拒绝时请填写理由，方便作者修改');
                }
                DB::table('forum_topics')->where('id', $id)->update(['audit_status' => 2, 'audit_reason' => $reason, 'updated_at' => now()]);
                $this->pushNotify((int)$row->user_id, 'audit', '你的帖子未通过审核', $reason, $id);
                $this->logAction($request, '拒绝帖子', "#{$id} {$title}：{$reason}");
                return back()->with('ok', '已拒绝并通知作者');
            case 'delete':
                DB::table('forum_topics')->where('id', $id)->update(['status' => 0, 'updated_at' => now()]);
                $this->logAction($request, '删除论坛帖子', "#{$id} {$title}");
                return back()->with('ok', '帖子已下架（作者可在「我的帖子」看到状态）');
            case 'restore':
                DB::table('forum_topics')->where('id', $id)->update(['status' => 1, 'updated_at' => now()]);
                $this->logAction($request, '恢复论坛帖子', "#{$id} {$title}");
                return back()->with('ok', '帖子已恢复');
            default:
                return back()->with('err', '未知操作');
        }
    }

    /* ------------------------------------------------------------ 回复 */

    public function replies(Request $request)
    {
        $keyword = trim((string)$request->query('q', ''));
        $query = DB::table('forum_replies as r')
            ->join('forum_topics as t', 't.id', '=', 'r.topic_id')
            ->join('users as u', 'u.id', '=', 'r.user_id')
            ->select('r.*', 't.title as topic_title', 'u.nickname', 'u.username');
        if ($keyword !== '') {
            $like = '%' . $keyword . '%';
            $query->where(function ($w) use ($like) {
                $w->where('r.content', 'like', $like)->orWhere('t.title', 'like', $like)->orWhere('u.nickname', 'like', $like);
            });
        }
        $rows = $query->orderByDesc('r.id')->limit(120)->get();
        return view('admin.forum-replies', compact('rows', 'keyword'));
    }

    public function replyDelete(Request $request, int $id)
    {
        $row = DB::table('forum_replies')->where('id', $id)->first();
        abort_if(!$row, 404);
        if ((int)$row->status === 1) {
            DB::table('forum_replies')->where('id', $id)->update(['status' => 0]);
            DB::table('forum_topics')->where('id', $row->topic_id)->update([
                'replies_count' => DB::raw('GREATEST(replies_count - 1, 0)'),
                'updated_at' => now(),
            ]);
            $this->logAction($request, '删除论坛回复', "#{$id} 帖子#{$row->topic_id}");
        }
        return back()->with('ok', '回复已删除');
    }
}
