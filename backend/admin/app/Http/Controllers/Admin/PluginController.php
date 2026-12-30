<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * 插件商店（实验性）后台：插件模块的上架 / 下架 / 编辑 / 删除。
 * 插件就是云端下发的独立 HTML 模块（内联 CSS/JS），APP 下载到本机后用 WebView 热加载运行。
 */
class PluginController extends Controller
{
    use AdminOps;

    public function index(Request $request)
    {
        $rows = DB::table('plugins')->orderBy('sort')->orderBy('id')->get();
        $editId = (int)$request->query('edit', 0);
        $editing = $editId > 0 ? DB::table('plugins')->where('id', $editId)->first() : null;
        $stats = [
            'total' => $rows->count(),
            'on' => $rows->where('status', 1)->count(),
            'off' => $rows->where('status', '!=', 1)->count(),
        ];
        return view('admin.plugins', compact('rows', 'editing', 'stats'));
    }

    public function save(Request $request)
    {
        $id = (int)$request->input('id', 0);
        $key = trim((string)$request->input('key'));
        $name = trim((string)$request->input('name'));
        $html = (string)$request->input('html', '');

        if (!preg_match('/^[a-z0-9_\-]{2,40}$/', $key)) {
            return back()->withInput()->with('err', '插件标识只能用小写字母、数字、下划线、短横线（2-40 位）');
        }
        if ($name === '' || mb_strlen($name) > 60) {
            return back()->withInput()->with('err', '请填写插件名称（60 字以内）');
        }
        if (trim($html) === '') {
            return back()->withInput()->with('err', '请填写插件 HTML 内容');
        }
        if (strlen($html) > 1000000) {
            return back()->withInput()->with('err', '插件内容超过 1MB 上限，请精简后再保存');
        }
        $dup = DB::table('plugins')
            ->where('key', $key)
            ->when($id > 0, function ($q) use ($id) {
                $q->where('id', '!=', $id);
            })
            ->first();
        if ($dup) {
            return back()->withInput()->with('err', '插件标识「' . $key . '」已被占用，换一个');
        }
        $version = trim((string)$request->input('version', '1.0.0')) ?: '1.0.0';
        if (!preg_match('/^\d+(\.\d+){0,3}$/', $version)) {
            return back()->withInput()->with('err', '版本号请用数字和点，例如 1.0.0');
        }
        $color = trim((string)$request->input('color', '#2563eb'));
        if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color)) {
            $color = '#2563eb';
        }
        $data = [
            'key' => $key,
            'name' => mb_substr($name, 0, 60),
            'summary' => mb_substr(trim((string)$request->input('summary', '')), 0, 160),
            'description' => trim((string)$request->input('description', '')),
            'category' => mb_substr(trim((string)$request->input('category', '工具')) ?: '工具', 0, 20),
            'icon' => mb_substr(trim((string)$request->input('icon', 'extension-puzzle-outline')) ?: 'extension-puzzle-outline', 0, 40),
            'color' => $color,
            'version' => $version,
            'author' => mb_substr(trim((string)$request->input('author', 'Echox Lab')) ?: 'Echox Lab', 0, 40),
            'html' => $html,
            'sort' => max(0, min(9999, (int)$request->input('sort', 0))),
            'status' => (int)$request->input('status', 1) === 1 ? 1 : 0,
            'updated_at' => now(),
        ];

        if ($id > 0) {
            $old = DB::table('plugins')->where('id', $id)->first();
            if (!$old) {
                return redirect('/admin/plugins')->with('err', '插件不存在或已被删除');
            }
            DB::table('plugins')->where('id', $id)->update($data);
            $this->logAction($request, '编辑插件', $key . ' · ' . $data['name'] . ' v' . $version . ($data['status'] ? '（上架）' : '（下架）'));
            return redirect('/admin/plugins?edit=' . $id)->with('ok', '插件已保存并' . ($data['status'] ? '上架' : '保持下架'));
        }
        $data['created_at'] = now();
        DB::table('plugins')->insert($data);
        $this->logAction($request, '新增插件', $key . ' · ' . $data['name'] . ' v' . $version);
        return redirect('/admin/plugins')->with('ok', '插件「' . $data['name'] . '」已创建' . ($data['status'] ? '并上架' : '（下架状态）'));
    }

    public function toggle(Request $request, int $id)
    {
        $row = DB::table('plugins')->where('id', $id)->first();
        if (!$row) {
            return back()->with('err', '插件不存在或已被删除');
        }
        $next = (int)$row->status === 1 ? 0 : 1;
        DB::table('plugins')->where('id', $id)->update(['status' => $next, 'updated_at' => now()]);
        $this->logAction($request, $next ? '上架插件' : '下架插件', $row->key . ' · ' . $row->name);
        return back()->with('ok', '「' . $row->name . '」已' . ($next ? '上架，APP 商店立即可见' : '下架，APP 商店不再显示'));
    }

    public function destroy(Request $request, int $id)
    {
        $row = DB::table('plugins')->where('id', $id)->first();
        if (!$row) {
            return back()->with('err', '插件不存在或已被删除');
        }
        DB::table('plugins')->where('id', $id)->delete();
        $this->logAction($request, '删除插件', $row->key . ' · ' . $row->name);
        return redirect('/admin/plugins')->with('ok', '已删除插件「' . $row->name . '」');
    }
}
