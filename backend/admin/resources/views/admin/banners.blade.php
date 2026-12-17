@extends('admin.layout')

@section('title', '首页横幅')
@section('subtitle', '论坛首页顶部轮播横幅：按权重从大到小展示，可配背景图与跳转链接')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>{{ $editing ? '编辑横幅 #' . $editing->id : '添加横幅' }}</h2>
            @if ($editing)
                <a class="btn btn-light btn-sm" href="/admin/banners">返回新建</a>
            @else
                <span class="hint">共 {{ $rows->count() }} 条</span>
            @endif
        </div>

        @if ($editing && $editing->preview)
            <div class="banner-current">
                <img class="banner-preview-img" src="{{ $editing->preview }}" alt="当前背景图">
                <span>当前背景图</span>
            </div>
        @endif

        <form method="post" action="{{ $editing ? '/admin/banners/' . $editing->id : '/admin/banners' }}" enctype="multipart/form-data">
            @csrf
            <div class="form-row">
                <div class="field f-sm">
                    <label>顶部胶囊文字（可选）</label>
                    <input type="text" name="badge" maxlength="50" value="{{ old('badge', $editing->badge ?? '') }}" placeholder="欢迎来到 Echox">
                </div>
                <div class="field f-xl">
                    <label>横幅标题（必填，支持换行）</label>
                    <textarea name="title" rows="2" maxlength="100" required placeholder="在这里，&#10;遇见更有趣的自己">{{ old('title', $editing->title ?? '') }}</textarea>
                </div>
                <div class="field f-md">
                    <label>副标题（可选）</label>
                    <input type="text" name="subtitle" maxlength="200" value="{{ old('subtitle', $editing->subtitle ?? '') }}" placeholder="聊天 · 分享 · 交流 · 创作">
                </div>
            </div>

            <div class="form-row">
                <div class="field f-md">
                    <label>背景图（可选）</label>
                    <input type="file" name="image_file" accept="image/jpeg,image/png,image/webp">
                    <span class="form-block-hint">jpg / png / webp，≤ 8MB；不传就走渐变底色</span>
                </div>
                <div class="field f-md">
                    <label>或粘贴图片地址（可选）</label>
                    <input type="text" name="image_url" maxlength="255" placeholder="https://...">
                    @if ($editing && $editing->preview)
                        <label class="check banner-remove-check">
                            <input type="checkbox" name="image_remove" value="1">
                            <span>移除当前背景图</span>
                        </label>
                    @endif
                </div>
                <div class="field f-md">
                    <label>跳转链接（可选）</label>
                    <input type="text" name="link" maxlength="255" value="{{ old('link', $editing->link ?? '') }}" placeholder="https://… 或 forum:compose">
                    <span class="form-block-hint">https:// 外链；站内可填 forum:compose / forum:node:2 / forum:topic:1 / forum:search</span>
                </div>
                <div class="field f-120">
                    <label>排序权重</label>
                    <input type="number" name="sort_order" value="{{ old('sort_order', $editing->sort_order ?? 0) }}">
                </div>
                <div class="field f-120">
                    <label>状态</label>
                    <select name="status">
                        <option value="1" {{ (int)old('status', $editing->status ?? 1) === 1 ? 'selected' : '' }}>展示</option>
                        <option value="0" {{ (int)old('status', $editing->status ?? 1) === 0 ? 'selected' : '' }}>隐藏</option>
                    </select>
                </div>
            </div>

            <div class="banner-form-actions">
                <button class="btn" type="submit">{{ $editing ? '保存修改' : '添加横幅' }}</button>
                @if ($editing)
                    <a class="btn btn-light" href="/admin/banners">取消编辑</a>
                @endif
            </div>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>横幅列表</h2>
            <span class="hint">论坛首页按权重从大到小轮播展示中的横幅</span>
        </div>
        <table>
            <thead>
            <tr>
                <th>预览</th>
                <th>文字内容</th>
                <th>跳转链接</th>
                <th>排序</th>
                <th>状态</th>
                <th>操作</th>
            </tr>
            </thead>
            <tbody>
            @forelse ($rows as $index => $row)
                @php
                    $grad = ['grad-a', 'grad-b', 'grad-c'][$index % 3];
                    $firstLine = \Illuminate\Support\Str::limit(str_replace(["\r\n", "\r", "\n"], ' ', (string)$row->title), 22);
                @endphp
                <tr>
                    <td>
                        <div class="banner-thumb {{ $row->preview ? '' : $grad }}">
                            @if ($row->preview)
                                <img class="banner-thumb-img" src="{{ $row->preview }}" alt="">
                            @else
                                <span class="banner-thumb-text">{{ $firstLine }}</span>
                            @endif
                        </div>
                    </td>
                    <td>
                        <div class="cell-title">{{ $firstLine }}</div>
                        @if ($row->badge !== '')
                            <div class="cell-sub">胶囊：{{ $row->badge }}</div>
                        @endif
                        @if ($row->subtitle !== '')
                            <div class="cell-sub">{{ $row->subtitle }}</div>
                        @endif
                    </td>
                    <td>
                        @if ($row->link !== '')
                            <span class="cell-link">{{ $row->link }}</span>
                        @else
                            <span class="muted">—</span>
                        @endif
                    </td>
                    <td>{{ $row->sort_order }}</td>
                    <td>
                        @if ((int)$row->status === 1)
                            <span class="badge">展示中</span>
                        @else
                            <span class="badge banner-badge-off">已隐藏</span>
                        @endif
                    </td>
                    <td>
                        <div class="actions">
                            <a class="btn btn-light btn-sm" href="/admin/banners?edit={{ $row->id }}">编辑</a>
                            <form method="post" action="/admin/banners/{{ $row->id }}/toggle">
                                @csrf
                                <button class="btn btn-light btn-sm" type="submit">{{ (int)$row->status === 1 ? '隐藏' : '展示' }}</button>
                            </form>
                            <form method="post" action="/admin/banners/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这条横幅？');">
                                @csrf
                                <button class="btn btn-danger btn-sm" type="submit">删除</button>
                            </form>
                        </div>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="6"><div class="empty">还没有横幅，先在上面添加一条</div></td>
                </tr>
            @endforelse
            </tbody>
        </table>
    </div>
@endsection
