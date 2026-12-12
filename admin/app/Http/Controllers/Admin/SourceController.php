<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SourceController extends Controller
{
    use AdminOps;

    public function index(Request $request)
    {
        $per = 20;
        $page = max(1, (int)$request->query('page', 1));
        $keyword = trim((string)$request->query('q', ''));
        $status = $request->query('status', '');

        $query = DB::table('sources')
            ->leftJoin('users', 'users.id', '=', 'sources.user_id')
            ->leftJoin('types', 'types.id', '=', 'sources.type_id')
            ->select('sources.*', 'users.nickname as author_nickname', 'users.username as author_username', 'types.name as type_name');

        if ($keyword !== '') {
            $query->where(function ($q) use ($keyword) {
                $q->where('sources.title', 'like', "%{$keyword}%")
                    ->orWhere('sources.pkg', 'like', "%{$keyword}%")
                    ->orWhere('sources.id', $keyword);
            });
        }
        if ($status !== '' && $status !== null) {
            $query->where('sources.status', (int)$status);
        }

        $total = (clone $query)->count();
        $rows = $query->orderByDesc('sources.id')->forPage($page, $per)->get();
        $pager = $this->pagination($total, $per, $page);
        $types = DB::table('types')->orderBy('id')->get();

        return view('admin.sources.index', compact('rows', 'pager', 'keyword', 'status', 'types'));
    }

    public function update(Request $request, int $id)
    {
        $source = DB::table('sources')->where('id', $id)->first();
        abort_if(!$source, 404);

        $data = [
            'title' => mb_substr(trim((string)$request->input('title')), 0, 80),
            'type_id' => (int)$request->input('type_id'),
            'price' => max(0, (int)$request->input('price')),
            'intro' => mb_substr(trim((string)$request->input('intro')), 0, 200),
            'version' => mb_substr(trim((string)$request->input('version')), 0, 24),
            'status' => (int)$request->input('status') === 1 ? 1 : 0,
        ];
        if ($data['title'] === '') {
            return back()->with('err', '标题不能为空');
        }
        DB::table('sources')->where('id', $id)->update($data);
        $this->logAction($request, '编辑源码', "#{$id} {$data['title']}");
        return back()->with('ok', '源码信息已保存');
    }

    public function toggle(Request $request, int $id)
    {
        $source = DB::table('sources')->where('id', $id)->first();
        abort_if(!$source, 404);

        $next = (int)$source->status === 1 ? 0 : 1;
        DB::table('sources')->where('id', $id)->update(['status' => $next]);
        $this->pushNotify(
            (int)$source->user_id,
            'audit',
            $next === 1 ? '你的源码已通过审核' : '你的源码已被下架',
            '《' . ($source->title ?? '') . '》' . ($next === 1 ? ' 已公开展示' : ' 请检查内容后重新提交'),
            $id
        );
        $this->logAction($request, $next === 1 ? '上架源码' : '下架源码', "#{$id} " . ($source->title ?? ''));
        return back()->with('ok', $next === 1 ? '已上架' : '已下架');
    }

    public function destroy(Request $request, int $id)
    {
        $source = DB::table('sources')->where('id', $id)->first();
        abort_if(!$source, 404);

        DB::transaction(function () use ($id) {
            DB::table('comments')->where('source_id', $id)->delete();
            DB::table('favorites')->where('source_id', $id)->delete();
            DB::table('downloads')->where('source_id', $id)->delete();
            DB::table('sources')->where('id', $id)->delete();
        });
        $this->pushNotify((int)$source->user_id, 'audit', '你的源码已被删除', '《' . ($source->title ?? '') . '》因违规被移除');
        $this->logAction($request, '删除源码', "#{$id} " . ($source->title ?? ''));
        return back()->with('ok', '源码已删除');
    }
}
