<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * 首页横幅（论坛首页顶部轮播，对应 APP / 网页版论坛首页）
 */
class BannerController extends Controller
{
    use AdminOps;

    public function index(Request $request)
    {
        $rows = DB::table('forum_banners')
            ->orderByDesc('sort_order')
            ->orderBy('id')
            ->limit(60)
            ->get();
        $apiBase = rtrim($this->uploadsBase(), '/');
        foreach ($rows as $row) {
            $image = trim((string)$row->image);
            $row->preview = $image === '' ? '' : (preg_match('#^https?://#i', $image) ? $image : $apiBase . '/' . ltrim($image, '/'));
        }

        $editing = null;
        $editId = (int)$request->query('edit', 0);
        if ($editId > 0) {
            $editing = DB::table('forum_banners')->where('id', $editId)->first();
            if ($editing) {
                $image = trim((string)$editing->image);
                $editing->preview = $image === '' ? '' : (preg_match('#^https?://#i', $image) ? $image : $apiBase . '/' . ltrim($image, '/'));
            }
        }
        return view('admin.banners', compact('rows', 'editing'));
    }

    public function store(Request $request)
    {
        $built = $this->buildPayload($request, null);
        if (is_string($built)) {
            return back()->withInput()->with('err', $built);
        }
        $built['created_at'] = now();
        $built['updated_at'] = now();
        $id = DB::table('forum_banners')->insertGetId($built);
        $this->logAction($request, '新增首页横幅', "#{$id} " . $built['title']);
        return redirect('/admin/banners')->with('ok', '横幅已添加，论坛首页会立即展示');
    }

    public function update(Request $request, int $id)
    {
        $row = DB::table('forum_banners')->where('id', $id)->first();
        abort_if(!$row, 404);
        $built = $this->buildPayload($request, $row);
        if (is_string($built)) {
            return back()->withInput()->with('err', $built);
        }
        $built['updated_at'] = now();
        DB::table('forum_banners')->where('id', $id)->update($built);
        $this->logAction($request, '编辑首页横幅', "#{$id} " . $built['title']);
        return redirect('/admin/banners')->with('ok', '横幅已保存');
    }

    public function toggle(Request $request, int $id)
    {
        $row = DB::table('forum_banners')->where('id', $id)->first();
        abort_if(!$row, 404);
        $next = (int)$row->status === 1 ? 0 : 1;
        DB::table('forum_banners')->where('id', $id)->update(['status' => $next, 'updated_at' => now()]);
        $this->logAction($request, $next ? '展示首页横幅' : '隐藏首页横幅', "#{$id}");
        return back()->with('ok', $next ? '已设为展示' : '已隐藏');
    }

    public function destroy(Request $request, int $id)
    {
        DB::table('forum_banners')->where('id', $id)->delete();
        $this->logAction($request, '删除首页横幅', "#{$id}");
        return redirect('/admin/banners')->with('ok', '横幅已删除');
    }

    /** 表单 → 入库字段；校验失败返回错误文案 */
    private function buildPayload(Request $request, ?object $row)
    {
        $title = str_replace(["\r\n", "\r"], "\n", trim((string)$request->input('title', '')));
        $title = trim(preg_replace('/\n{3,}/', "\n\n", $title));
        if ($title === '') {
            return '请填写横幅标题';
        }
        if (mb_strlen($title) > 100) {
            return '标题最多 100 个字';
        }
        $badge = mb_substr(trim((string)$request->input('badge', '')), 0, 50);
        $subtitle = mb_substr(trim((string)$request->input('subtitle', '')), 0, 200);
        $link = mb_substr(trim((string)$request->input('link', '')), 0, 255);
        $sort = (int)$request->input('sort_order', 0);
        $status = (int)$request->input('status', 1) === 1 ? 1 : 0;

        $image = $row ? (string)$row->image : '';
        $imageUrl = trim((string)$request->input('image_url', ''));
        if ($imageUrl !== '') {
            $image = mb_substr($imageUrl, 0, 255);
        }
        if ($request->filled('image_remove')) {
            $image = '';
        }
        $file = $request->file('image_file');
        if ($file && $file->isValid()) {
            $ext = strtolower((string)$file->getClientOriginalExtension());
            if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true)) {
                return '背景图只支持 jpg / png / webp';
            }
            if ((int)$file->getSize() > 8 * 1024 * 1024) {
                return '背景图不能超过 8MB';
            }
            $dir = base_path('../storage/uploads/banners');
            if (!is_dir($dir)) {
                mkdir($dir, 0777, true);
            }
            $name = 'banner_' . date('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
            $file->move($dir, $name);
            $image = 'banners/' . $name;
        }

        return [
            'badge' => $badge,
            'title' => $title,
            'subtitle' => $subtitle,
            'image' => $image,
            'link' => $link,
            'sort_order' => $sort,
            'status' => $status,
        ];
    }

    /** 后台直传图片的访问前缀（由接口基地址拼出） */
    private function uploadsBase(): string
    {
        $base = trim($this->configGet('api_base', ''));
        if ($base === '') {
            $base = trim((string)config('app.api_base'));
        }
        if ($base === '') {
            $base = trim((string)env('ECHOX_API_BASE'));
        }
        if (!preg_match('#^https?://#i', $base)) {
            $base = 'http://127.0.0.1:8090';
        }
        return rtrim($base, '/') . '/uploads';
    }
}
