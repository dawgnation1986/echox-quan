@extends('admin.layout')

@section('title', '论坛节点')
@section('subtitle', '论坛管理 · 节点（板块）配色、排序与启停')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>{{ $editing ? '编辑节点 #' . $editing->id : '新增节点' }}</h2>
            @if ($editing)
                <a class="btn btn-light btn-sm" href="/admin/forum/nodes">返回新增</a>
            @else
                <span class="hint">共 {{ $rows->count() }} 个节点</span>
            @endif
        </div>
        <form method="post" action="{{ $editing ? '/admin/forum/nodes/' . $editing->id : '/admin/forum/nodes' }}">
            @csrf
            <div class="form-row">
                <div class="field f-md">
                    <label>节点名称</label>
                    <input type="text" name="name" maxlength="30" required value="{{ old('name', $editing->name ?? '') }}" placeholder="例如：技术交流">
                </div>
                <div class="field f-md">
                    <label>节点别名（英文 slug）</label>
                    <input type="text" name="slug" maxlength="24" value="{{ old('slug', $editing->slug ?? '') }}" placeholder="tech">
                </div>
                <div class="field f-xl">
                    <label>描述</label>
                    <input type="text" name="description" maxlength="120" value="{{ old('description', $editing->description ?? '') }}" placeholder="前后端、移动端与工程实践">
                </div>
                <div class="field f-sm">
                    <label>颜色</label>
                    <input type="text" name="color" maxlength="7" value="{{ old('color', $editing->color ?? '#2563eb') }}" placeholder="#2563eb">
                </div>
                <div class="field f-120">
                    <label>排序</label>
                    <input type="number" name="sort" value="{{ old('sort', $editing->sort ?? 0) }}">
                </div>
                <div class="field f-120">
                    <label>状态</label>
                    <select name="active">
                        <option value="1" {{ (int)old('active', $editing->active ?? 1) === 1 ? 'selected' : '' }}>启用</option>
                        <option value="0" {{ (int)old('active', $editing->active ?? 1) === 0 ? 'selected' : '' }}>停用</option>
                    </select>
                </div>
            </div>
            <div class="banner-form-actions">
                <button class="btn" type="submit">{{ $editing ? '保存修改' : '添加节点' }}</button>
                @if ($editing)
                    <a class="btn btn-light" href="/admin/forum/nodes">取消编辑</a>
                @endif
            </div>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>节点列表</h2>
            <span class="hint">排序小的在前；停用后发帖页不再可选</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>ID</th>
                    <th>节点</th>
                    <th>别名</th>
                    <th>描述</th>
                    <th>帖子数</th>
                    <th>排序</th>
                    <th>状态</th>
                    <th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>{{ $row->id }}</td>
                        <td><span class="forum-badge">{{ $row->color }}</span> {{ $row->name }}</td>
                        <td class="muted">{{ $row->slug }}</td>
                        <td class="forum-table-muted">{{ $row->description }}</td>
                        <td>{{ $row->topic_count }}</td>
                        <td>{{ $row->sort }}</td>
                        <td>
                            @if ((int)$row->active === 1)
                                <span class="forum-badge ok">启用</span>
                            @else
                                <span class="forum-badge del">停用</span>
                            @endif
                        </td>
                        <td>
                            <div class="forum-actions">
                                <a class="btn btn-light btn-sm" href="/admin/forum/nodes?edit={{ $row->id }}">编辑</a>
                                <form method="post" action="/admin/forum/nodes/{{ $row->id }}/delete" onsubmit="return confirm('确认删除节点「{{ $row->name }}」？');">
                                    @csrf
                                    <button class="btn btn-danger btn-sm" type="submit">删除</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="8"><div class="empty">还没有节点</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
