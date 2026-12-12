<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CategoryController extends Controller
{
    use AdminOps;

    public function index(Request $request)
    {
        $rows = DB::table('types')
            ->select('types.*', DB::raw('(SELECT COUNT(*) FROM sources WHERE sources.type_id = types.id) AS source_count'))
            ->orderBy('sort')
            ->orderBy('id')
            ->get();
        return view('admin.categories', compact('rows'));
    }

    public function store(Request $request)
    {
        $name = mb_substr(trim((string)$request->input('name')), 0, 32);
        if ($name === '') {
            return back()->with('err', '请填写分类名称');
        }
        if (DB::table('types')->where('name', $name)->exists()) {
            return back()->with('err', '分类「' . $name . '」已存在');
        }

        $id = DB::table('types')->insertGetId([
            'name' => $name,
            'slug' => $this->uniqueSlug($name),
            'color' => '#3b82f6',
            'sort' => (int)$request->input('sort', 0),
            'active' => (int)$request->input('active') === 0 ? 0 : 1,
        ]);
        $this->logAction($request, '新增分类', "#{$id} {$name}");
        return back()->with('ok', '分类「' . $name . '」已新增，APP 发布页立即可选');
    }

    public function update(Request $request, int $id)
    {
        $row = DB::table('types')->where('id', $id)->first();
        abort_if(!$row, 404);

        $name = mb_substr(trim((string)$request->input('name')), 0, 32);
        if ($name === '') {
            return back()->with('err', '分类名称不能为空');
        }
        if (DB::table('types')->where('name', $name)->where('id', '<>', $id)->exists()) {
            return back()->with('err', '分类「' . $name . '」已存在');
        }

        DB::table('types')->where('id', $id)->update([
            'name' => $name,
            'sort' => (int)$request->input('sort', $row->sort),
            'active' => (int)$request->input('active') === 0 ? 0 : 1,
        ]);
        $this->logAction($request, '编辑分类', "#{$id} {$name}");
        return back()->with('ok', '分类「' . $name . '」已保存');
    }

    public function toggle(Request $request, int $id)
    {
        $row = DB::table('types')->where('id', $id)->first();
        abort_if(!$row, 404);

        $active = (int)$row->active === 1 ? 0 : 1;
        DB::table('types')->where('id', $id)->update(['active' => $active]);
        $this->logAction($request, $active ? '启用分类' : '停用分类', "#{$id} {$row->name}");
        return back()->with('ok', '分类「' . $row->name . '」已' . ($active ? '启用' : '停用'));
    }

    public function destroy(Request $request, int $id)
    {
        $row = DB::table('types')->where('id', $id)->first();
        abort_if(!$row, 404);

        $used = DB::table('sources')->where('type_id', $id)->count();
        if ($used > 0) {
            return back()->with('err', '该分类下还有 ' . $used . ' 个源码，不能删除');
        }

        DB::table('types')->where('id', $id)->delete();
        $this->logAction($request, '删除分类', "#{$id} {$row->name}");
        return back()->with('ok', '分类「' . $row->name . '」已删除');
    }

    /** 中文名无法直接转 slug，这里生成一个未被占用的稳定标识 */
    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        $base = $base !== '' ? mb_substr($base, 0, 26) : 'cat';
        $slug = $base;
        $i = 1;
        while (DB::table('types')->where('slug', $slug)->exists()) {
            $slug = $base . '-' . (++$i);
        }
        return mb_substr($slug, 0, 32);
    }
}
