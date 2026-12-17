@extends('admin.layout')

@section('title', '论坛帖子')
@section('subtitle', '论坛管理 · 帖子（审核、置顶、精华、下架/恢复），支持图片帖')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>筛选</h2>
            <div class="forum-stats">
                <span>在架 {{ $counts['all'] }}</span>
                <span>待审核 {{ $counts['pending'] }}</span>
                <span>已拒绝 {{ $counts['rejected'] }}</span>
                <span>精华 {{ $counts['essence'] }}</span>
            </div>
        </div>
        <form method="get" action="/admin/forum/topics" class="forum-filter">
            <div class="field f-md">
                <label>关键词</label>
                <input type="text" name="q" value="{{ $keyword }}" placeholder="标题 / 正文">
            </div>
            <div class="field f-sm">
                <label>节点</label>
                <select name="node">
                    <option value="0">全部节点</option>
                    @foreach ($nodes as $node)
                        <option value="{{ $node->id }}" {{ (int)$nodeId === (int)$node->id ? 'selected' : '' }}>{{ $node->name }}</option>
                    @endforeach
                </select>
            </div>
            <div class="field f-sm">
                <label>审核</label>
                <select name="audit">
                    <option value="" {{ $audit === '' ? 'selected' : '' }}>全部</option>
                    <option value="0" {{ (string)$audit === '0' ? 'selected' : '' }}>待审核</option>
                    <option value="1" {{ (string)$audit === '1' ? 'selected' : '' }}>已通过</option>
                    <option value="2" {{ (string)$audit === '2' ? 'selected' : '' }}>已拒绝</option>
                </select>
            </div>
            <div class="field f-sm">
                <label>范围</label>
                <select name="flag">
                    <option value="" {{ $flag === '' ? 'selected' : '' }}>在架帖</option>
                    <option value="all" {{ $flag === 'all' ? 'selected' : '' }}>全部（含已下架）</option>
                    <option value="pinned" {{ $flag === 'pinned' ? 'selected' : '' }}>置顶</option>
                    <option value="essence" {{ $flag === 'essence' ? 'selected' : '' }}>精华</option>
                    <option value="deleted" {{ $flag === 'deleted' ? 'selected' : '' }}>已下架</option>
                </select>
            </div>
            <div class="field f-120">
                <label>&nbsp;</label>
                <button class="btn" type="submit">筛选</button>
            </div>
            <div class="field f-120">
                <label>&nbsp;</label>
                <a class="btn btn-light" href="/admin/forum/topics">重置</a>
            </div>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>帖子列表</h2>
            <span class="hint">共 {{ $rows->count() }} 条（最多显示最近 120 条）</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>ID</th>
                    <th>标题 / 内容</th>
                    <th>节点</th>
                    <th>作者</th>
                    <th>数据</th>
                    <th>审核</th>
                    <th>时间</th>
                    <th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    @php
                        $images = json_decode((string)$row->images, true);
                        $imageCount = is_array($images) ? count($images) : 0;
                    @endphp
                    <tr>
                        <td>{{ $row->id }}</td>
                        <td class="forum-title-cell">
                            <div class="cell-title">
                                {{ \Illuminate\Support\Str::limit($row->title, 46) }}
                                @if ($imageCount > 0)
                                    <span class="forum-badge">图 {{ $imageCount }}</span>
                                @endif
                            </div>
                            <div class="forum-badges">
                                @if ((int)$row->pinned === 1)<span class="forum-badge pin">置顶</span>@endif
                                @if ((int)$row->essence === 1)<span class="forum-badge essence">精华</span>@endif
                                @if ((int)$row->status === 0)<span class="forum-badge del">已下架</span>@endif
                            </div>
                            <div class="forum-table-muted">{{ \Illuminate\Support\Str::limit(preg_replace('/\s+/u', ' ', (string)$row->content), 70) }}</div>
                        </td>
                        <td><span class="forum-badge">{{ $row->node_color }}</span> {{ $row->node_name }}</td>
                        <td>{{ $row->nickname ?: $row->username }}<div class="forum-table-muted">{{ '@' . $row->username }}</div></td>
                        <td class="forum-table-muted">浏览 {{ $row->views }}<br>赞 {{ $row->likes_count }} · 回复 {{ $row->replies_count }}</td>
                        <td>
                            @if ((int)$row->audit_status === 1)
                                <span class="forum-badge ok">已通过</span>
                            @elseif ((int)$row->audit_status === 0)
                                <span class="forum-badge pending">待审核</span>
                            @else
                                <span class="forum-badge rejected">已拒绝</span>
                                @if ($row->audit_reason !== '')
                                    <div class="forum-table-muted">{{ $row->audit_reason }}</div>
                                @endif
                            @endif
                        </td>
                        <td class="forum-table-muted">{{ $row->created_at }}</td>
                        <td>
                            <div class="forum-actions">
                                <form method="post" action="/admin/forum/topics/{{ $row->id }}/action">
                                    @csrf
                                    <input type="hidden" name="action" value="pin">
                                    <button class="btn btn-light btn-sm" type="submit">{{ (int)$row->pinned === 1 ? '取消置顶' : '置顶' }}</button>
                                </form>
                                <form method="post" action="/admin/forum/topics/{{ $row->id }}/action">
                                    @csrf
                                    <input type="hidden" name="action" value="essence">
                                    <button class="btn btn-light btn-sm" type="submit">{{ (int)$row->essence === 1 ? '取消精华' : '设精华' }}</button>
                                </form>
                                @if ((int)$row->audit_status !== 1)
                                    <form method="post" action="/admin/forum/topics/{{ $row->id }}/action">
                                        @csrf
                                        <input type="hidden" name="action" value="approve">
                                        <button class="btn btn-soft btn-sm" type="submit">通过</button>
                                    </form>
                                    <form method="post" action="/admin/forum/topics/{{ $row->id }}/action">
                                        @csrf
                                        <input type="hidden" name="action" value="reject">
                                        <input class="forum-reason-input" type="text" name="reason" maxlength="200" placeholder="拒绝理由" required>
                                        <button class="btn btn-danger btn-sm" type="submit">拒绝</button>
                                    </form>
                                @endif
                                @if ((int)$row->status === 1)
                                    <form method="post" action="/admin/forum/topics/{{ $row->id }}/action" onsubmit="return confirm('确认下架这篇帖子？');">
                                        @csrf
                                        <input type="hidden" name="action" value="delete">
                                        <button class="btn btn-danger btn-sm" type="submit">下架</button>
                                    </form>
                                @else
                                    <form method="post" action="/admin/forum/topics/{{ $row->id }}/action">
                                        @csrf
                                        <input type="hidden" name="action" value="restore">
                                        <button class="btn btn-soft btn-sm" type="submit">恢复</button>
                                    </form>
                                @endif
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="8"><div class="empty">没有符合条件的帖子</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
