<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CommentController extends Controller
{
    use AdminOps;

    public function index(Request $request)
    {
        $per = 20;
        $page = max(1, (int)$request->query('page', 1));
        $keyword = trim((string)$request->query('q', ''));

        $query = DB::table('comments')
            ->leftJoin('users', 'users.id', '=', 'comments.user_id')
            ->leftJoin('sources', 'sources.id', '=', 'comments.source_id')
            ->select('comments.*', 'users.nickname as nickname', 'users.username as username', 'sources.title as source_title');

        if ($keyword !== '') {
            $query->where(function ($q) use ($keyword) {
                $q->where('comments.content', 'like', "%{$keyword}%")
                    ->orWhere('users.username', 'like', "%{$keyword}%")
                    ->orWhere('comments.id', $keyword);
            });
        }

        $total = (clone $query)->count();
        $rows = $query->orderByDesc('comments.id')->forPage($page, $per)->get();
        $pager = $this->pagination($total, $per, $page);

        return view('admin.comments.index', compact('rows', 'pager', 'keyword'));
    }

    public function toggle(Request $request, int $id)
    {
        $row = DB::table('comments')->where('id', $id)->first();
        abort_if(!$row, 404);

        $next = (int)$row->status === 1 ? 0 : 1;
        DB::table('comments')->where('id', $id)->update(['status' => $next]);
        $this->logAction($request, $next === 1 ? '恢复评论' : '隐藏评论', "#{$id}");
        return back()->with('ok', $next === 1 ? '评论已恢复显示' : '评论已隐藏');
    }

    public function destroy(Request $request, int $id)
    {
        $row = DB::table('comments')->where('id', $id)->first();
        abort_if(!$row, 404);

        DB::table('comments')->where('id', $id)->delete();
        DB::table('sources')->where('id', (int)$row->source_id)->where('comment_count', '>', 0)
            ->decrement('comment_count');
        $this->logAction($request, '删除评论', "#{$id}：" . mb_substr((string)$row->content, 0, 40));
        return back()->with('ok', '评论已删除');
    }
}
