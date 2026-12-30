@extends('admin.layout')

@section('title', '插件商店')
@section('subtitle', '实验性功能 · 上架 / 下架 / 编辑云端插件模块，APP 下载后热加载运行')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>插件商店（实验性）</h2>
            <span class="hint">共 {{ $stats['total'] }} 个 · 已上架 <strong>{{ $stats['on'] }}</strong> 个 · 已下架 {{ $stats['off'] }} 个</span>
        </div>
        <p class="muted">
            插件是一份完整的单文件 HTML（HTML + CSS + 原生 JS），由 APP 内置 WebView 加载运行；也支持用 <code>TSX</code> 写模块：源码放在 <code>plugin-sdk/</code>，本地运行 <code>node scripts/build-plugin.mjs 入口.tsx</code> 编译出单文件 HTML 后再在这里上传（不需要后台编译）。保存并上架后，APP 的「插件商店」刷新即可看到，用户下载后直接出现在「工具 → 我的模块」并按最近使用排序；启用 / 停用 / 删除即时生效，不用发版或重启 APP。模块里可用 <code>window.echox</code>：toast / copy / getUser / getTheme / close / setTitle。
        </p>
        <div class="plugin-tools">
            <a class="btn btn-light" href="/admin/plugins">新建插件</a>
            <a class="btn btn-light" href="/admin/features">去功能开关</a>
        </div>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>已上架 / 已下架插件</h2>
            <span class="hint">上架 = APP 可见可下载；下架 = APP 商店不再显示（已装用户不受影响）</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>#</th><th>插件</th><th>标识 key</th><th>分类</th><th>版本</th><th>作者</th><th>大小</th><th>排序</th><th>状态</th><th>操作</th></tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>{{ $row->id }}</td>
                        <td>
                            <div class="cell-title">{{ $row->name }}</div>
                            <div class="cell-sub">{{ \Illuminate\Support\Str::limit($row->summary, 40) }}</div>
                        </td>
                        <td><code>{{ $row->key }}</code></td>
                        <td>{{ $row->category }}</td>
                        <td>v{{ $row->version }}</td>
                        <td>{{ $row->author }}</td>
                        <td>{{ strlen((string)$row->html) >= 1024 ? round(strlen((string)$row->html) / 1024, 1) . ' KB' : strlen((string)$row->html) . ' B' }}</td>
                        <td>{{ $row->sort }}</td>
                        <td>
                            <span class="plugin-state {{ $row->status == 1 ? 'on' : 'off' }}">{{ $row->status == 1 ? '已上架' : '已下架' }}</span>
                        </td>
                        <td>
                            <div class="actions">
                                <a class="btn btn-light btn-sm" href="/admin/plugins?edit={{ $row->id }}">编辑</a>
                                <form method="post" action="/admin/plugins/{{ $row->id }}/toggle"
                                      onsubmit="return confirm('{{ $row->status == 1 ? '确认下架' : '确认上架' }}「{{ $row->name }}」？');">
                                    @csrf
                                    <button class="btn {{ $row->status == 1 ? 'btn-light' : '' }} btn-sm" type="submit">
                                        {{ $row->status == 1 ? '下架' : '上架' }}
                                    </button>
                                </form>
                                <form method="post" action="/admin/plugins/{{ $row->id }}/delete"
                                      onsubmit="return confirm('确认删除插件「{{ $row->name }}」？删除后下载入口和已装用户的插件包都会被移除，无法恢复。');">
                                    @csrf
                                    <button class="btn btn-danger btn-sm" type="submit">删除</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="10"><div class="empty">还没有插件，点右上角「新建插件」上传第一个模块吧</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>

    <div class="card" id="pluginEditor">
        <div class="card-head">
            <h2>{{ $editing ? '编辑插件：' . $editing->name : '新建插件' }}</h2>
            <span class="hint">{{ $editing ? 'ID #' . $editing->id . ' · 已安装用户下次检查更新时可升级' : '填写基本信息 + 粘贴 HTML 代码' }}</span>
        </div>
        <form method="post" action="/admin/plugins/save" id="pluginForm">
            @csrf
            <input type="hidden" name="id" value="{{ old('id', $editing->id ?? 0) }}">
            <div class="form-row">
                <div class="field f-md">
                    <label>插件标识 key（英文，唯一）</label>
                    <input type="text" name="key" value="{{ old('key', $editing->key ?? '') }}" placeholder="例如 pomodoro" maxlength="40" required>
                </div>
                <div class="field f-md">
                    <label>名称</label>
                    <input type="text" name="name" value="{{ old('name', $editing->name ?? '') }}" placeholder="例如 番茄专注钟" maxlength="60" required>
                </div>
                <div class="field f-sm">
                    <label>版本号</label>
                    <input type="text" name="version" value="{{ old('version', $editing->version ?? '1.0.0') }}" placeholder="1.0.0">
                </div>
                <div class="field f-sm">
                    <label>分类</label>
                    <input type="text" name="category" list="pluginCategories" value="{{ old('category', $editing->category ?? '工具') }}" placeholder="工具">
                </div>
                <div class="field f-sm">
                    <label>作者</label>
                    <input type="text" name="author" value="{{ old('author', $editing->author ?? 'Echox Lab') }}" placeholder="Echox Lab" maxlength="40">
                </div>
                <div class="field f-sm">
                    <label>图标（Ionicons 名称）</label>
                    <input type="text" name="icon" value="{{ old('icon', $editing->icon ?? 'extension-puzzle-outline') }}" placeholder="extension-puzzle-outline" maxlength="40">
                </div>
                <div class="field f-xs">
                    <label>主题色</label>
                    <input type="color" name="color" value="{{ old('color', $editing->color ?? '#2563eb') }}" title="插件图标的主题色">
                </div>
                <div class="field f-xs">
                    <label>排序（小的在前）</label>
                    <input type="number" name="sort" value="{{ old('sort', $editing->sort ?? 10) }}" min="0" max="9999">
                </div>
                <div class="field f-xs">
                    <label>状态</label>
                    <select name="status">
                        <option value="1" @selected((int)old('status', $editing->status ?? 1) === 1)>立即上架</option>
                        <option value="0" @selected((int)old('status', $editing->status ?? 1) === 0)>先存为下架</option>
                    </select>
                </div>
            </div>
            <div class="form-row">
                <div class="field f-xl">
                    <label>一句话简介（列表页展示，160 字以内）</label>
                    <input type="text" name="summary" value="{{ old('summary', $editing->summary ?? '') }}" placeholder="例如：25 分钟专注 + 5 分钟休息，简单好用的番茄钟" maxlength="160">
                </div>
            </div>
            <div class="field">
                <label>详细说明（详情页展示）</label>
                <textarea name="description" rows="3" placeholder="说明插件能做什么、怎么用、数据存在哪里">{{ old('description', $editing->description ?? '') }}</textarea>
            </div>

            <div class="plugin-code-head">
                <label for="pluginHtml">插件代码（完整 HTML 文件，内联 CSS / JS）</label>
                <div class="plugin-code-tools">
                    <label class="btn btn-light btn-sm plugin-file-btn">
                        选择本地 HTML
                        <input type="file" id="pluginFile" class="plugin-file-input" accept=".html,.htm,text/html">
                    </label>
                    <button class="btn btn-light btn-sm" type="button" id="pluginStarterBtn">填入示例模板</button>
                    <button class="btn btn-light btn-sm" type="button" id="pluginPreviewBtn">预览效果</button>
                </div>
            </div>
            <textarea name="html" id="pluginHtml" class="plugin-code" rows="20" spellcheck="false" placeholder="<!doctype html>...">{{ old('html', $editing->html ?? '') }}</textarea>
            <div class="plugin-code-tip" id="pluginHtmlCount"></div>

            <div id="pluginPreviewWrap" class="plugin-preview is-hidden">
                <div class="plugin-preview-title">效果预览（沙箱运行，不会上传或执行后台操作）</div>
                <iframe id="pluginPreview" class="plugin-preview-frame" title="插件预览" sandbox="allow-scripts allow-forms allow-modals allow-popups"></iframe>
            </div>

            <div class="plugin-actions">
                <button class="btn" type="submit">{{ $editing ? '保存修改' : '创建并发布' }}</button>
                @if ($editing)
                    <a class="btn btn-light" href="/admin/plugins">取消编辑</a>
                @endif
            </div>
            <datalist id="pluginCategories">
                <option value="工具"></option>
                <option value="效率"></option>
                <option value="开发"></option>
                <option value="生活"></option>
                <option value="趣味"></option>
            </datalist>
        </form>
    </div>

    <textarea id="pluginStarter" class="plugin-hidden" readonly>
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>示例插件</title>
<style>
  body{margin:0;padding:18px;font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;background:#f5f6f8;color:#111827}
  .card{max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:18px;box-shadow:0 4px 18px rgba(15,23,42,.06)}
  h1{font-size:18px;margin:0 0 12px}
  button{border:0;border-radius:12px;padding:12px 18px;font-size:14px;font-weight:700;background:#111827;color:#fff}
  .num{font-size:56px;font-weight:800;text-align:center;margin:16px 0}
</style>
</head>
<body>
<div class="card">
  <h1>计数器示例</h1>
  <div class="num" id="num">0</div>
  <button id="btn">点我 +1</button>
</div>
<script>
  var n = 0, el = document.getElementById('num');
  document.getElementById('btn').onclick = function () { n += 1; el.textContent = n; };
</script>
</body>
</html>
    </textarea>

    <script>
        (function () {
            var htmlInput = document.getElementById('pluginHtml');
            var countEl = document.getElementById('pluginHtmlCount');
            var previewWrap = document.getElementById('pluginPreviewWrap');
            var previewFrame = document.getElementById('pluginPreview');
            var previewBtn = document.getElementById('pluginPreviewBtn');
            var fileInput = document.getElementById('pluginFile');
            var starterBtn = document.getElementById('pluginStarterBtn');
            var starter = document.getElementById('pluginStarter');

            function refreshCount() {
                var len = (htmlInput.value || '').length;
                countEl.textContent = len ? ('当前 ' + len + ' 个字符 · 约 ' + (Math.round(len / 102.4) / 10) + ' KB（上限约 1MB）') : '还没填写代码';
            }
            htmlInput.addEventListener('input', refreshCount);
            refreshCount();

            if (fileInput) {
                fileInput.addEventListener('change', function () {
                    var f = fileInput.files && fileInput.files[0];
                    if (!f) return;
                    if (f.size > 1000000) {
                        alert('文件超过 1MB，请精简后再上传');
                        fileInput.value = '';
                        return;
                    }
                    var reader = new FileReader();
                    reader.onload = function () {
                        htmlInput.value = String(reader.result || '');
                        refreshCount();
                    };
                    reader.readAsText(f);
                    fileInput.value = '';
                });
            }

            if (starterBtn) {
                starterBtn.addEventListener('click', function () {
                    if (htmlInput.value.trim() && !confirm('用示例模板覆盖当前代码？')) return;
                    htmlInput.value = starter.value.replace(/^\n/, '');
                    refreshCount();
                });
            }

            if (previewBtn) {
                previewBtn.addEventListener('click', function () {
                    var open = !previewWrap.classList.contains('is-hidden');
                    if (open) {
                        previewWrap.classList.add('is-hidden');
                        previewBtn.textContent = '预览效果';
                        return;
                    }
                    if (!htmlInput.value.trim()) {
                        alert('先填写或粘贴插件 HTML 代码');
                        return;
                    }
                    previewFrame.srcdoc = htmlInput.value;
                    previewWrap.classList.remove('is-hidden');
                    previewBtn.textContent = '关闭预览';
                    previewWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
            }
        })();
    </script>
@endsection
