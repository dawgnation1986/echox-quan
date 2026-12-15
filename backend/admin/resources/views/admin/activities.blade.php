@extends('admin.layout')

@section('title', '活动中心')
@section('subtitle', '图文活动、大转盘、砸金蛋、抽签，奖品按权重和库存发放')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>新建活动</h2>
            <span class="hint">图文活动只要填正文；抽奖类活动创建后去配奖品</span>
        </div>
        <form method="post" action="/admin/activities" enctype="multipart/form-data">
            @csrf
            <div class="form-row">
                <div class="field f-xl">
                    <label>活动标题</label>
                    <input type="text" name="title" placeholder="例如：冬日源码节 · 幸运转盘">
                </div>
                <div class="field f-md">
                    <label>形态</label>
                    <select name="kind">
                        @foreach ($kinds as $key => $label)
                            <option value="{{ $key }}">{{ $label }}</option>
                        @endforeach
                    </select>
                </div>
                <div class="field f-sm">
                    <label>排序（大的在前）</label>
                    <input type="number" name="sort" value="0">
                </div>
                <div class="field f-sm">
                    <label>状态</label>
                    <select name="status">
                        <option value="1">上架</option>
                        <option value="0">下架</option>
                    </select>
                </div>
            </div>
            <div class="form-row">
                <div class="field f-xl">
                    <label>副标题（一句话说明）</label>
                    <input type="text" name="subtitle" placeholder="例如：每天三次，抽完为止">
                </div>
                <div class="field f-md">
                    <label>封面（上传）</label>
                    <input type="file" name="cover_file" accept="image/*">
                </div>
                <div class="field f-md">
                    <label>或封面路径</label>
                    <input type="text" name="cover" placeholder="如 covers/xxx.jpg">
                </div>
            </div>
            <div class="form-row">
                <div class="field f-sm">
                    <label>每次消耗回生点</label>
                    <input type="number" name="cost_coin" value="0" min="0">
                </div>
                <div class="field f-sm">
                    <label>每人每天次数（0 不限）</label>
                    <input type="number" name="per_day" value="3" min="0" max="50">
                </div>
                <div class="field f-md">
                    <label>开始时间（可空）</label>
                    <input type="text" name="start_at" placeholder="2026-12-16 00:00:00">
                </div>
                <div class="field f-md">
                    <label>结束时间（可空）</label>
                    <input type="text" name="end_at" placeholder="2026-12-31 23:59:59">
                </div>
            </div>
            <div class="field">
                <label>正文（图文活动用，支持换行）</label>
                <textarea name="content" rows="4" placeholder="活动说明、规则之类的文字"></textarea>
            </div>
            <div class="field">
                <label>配图（可多选，最多 9 张，jpg / png / webp，单张 8MB 内）</label>
                <input type="file" name="image_files[]" accept="image/*" multiple>
            </div>
            <button class="btn" type="submit">创建活动</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>活动列表</h2>
            <span class="hint">共 {{ count($rows) }} 个</span>
        </div>
        <table>
            <thead>
            <tr>
                <th>活动</th><th>形态</th><th>次数</th><th>消耗</th><th>奖品</th><th>时间</th><th>状态</th><th>操作</th>
            </tr>
            </thead>
            <tbody>
            @forelse ($rows as $row)
                <tr>
                    <td>
                        <div class="cell-title">{{ $row->title }}</div>
                        <div class="cell-sub">{{ $row->subtitle ?: '—' }}</div>
                    </td>
                    <td><span class="badge blue">{{ $kinds[$row->kind] ?? $row->kind }}</span></td>
                    <td>{{ (int)$row->per_day > 0 ? '每日 ' . $row->per_day . ' 次' : '不限' }}</td>
                    <td>{{ (int)$row->cost_coin > 0 ? $row->cost_coin . ' 点' : '免费' }}</td>
                    <td>{{ $prizeCount[$row->id] ?? 0 }} 个</td>
                    <td class="muted nowrap">
                        {{ $row->start_at ?: '即时' }}
                        <div class="cell-sub">至 {{ $row->end_at ?: '长期' }}</div>
                    </td>
                    <td>
                        <span class="badge {{ (int)$row->status === 1 ? 'green' : '' }}">{{ (int)$row->status === 1 ? '上架' : '下架' }}</span>
                    </td>
                    <td>
                        <div class="inline-form">
                            <form method="post" action="/admin/activities/{{ $row->id }}" enctype="multipart/form-data" class="pkg-form">
                                @csrf
                                <div class="field f-md">
                                    <input type="text" name="title" value="{{ $row->title }}" placeholder="标题">
                                </div>
                                <div class="field f-sm">
                                    <select name="kind">
                                        @foreach ($kinds as $key => $label)
                                            <option value="{{ $key }}" @selected($row->kind === $key)>{{ $label }}</option>
                                        @endforeach
                                    </select>
                                </div>
                                <div class="field f-sm">
                                    <select name="status">
                                        <option value="1" @selected((int)$row->status === 1)>上架</option>
                                        <option value="0" @selected((int)$row->status === 0)>下架</option>
                                    </select>
                                </div>
                                <button class="btn btn-sm" type="submit">保存</button>
                            </form>
                            <form method="post" action="/admin/activities/{{ $row->id }}/delete" onsubmit="return confirm('删除活动会连同奖品一起删掉，参与记录保留。确认删除？');">
                                @csrf
                                <button class="btn btn-light btn-sm" type="submit">删除</button>
                            </form>
                        </div>
                    </td>
                </tr>
                <tr>
                    <td colspan="8" class="pkg-cell">
                        <details>
                            <summary class="pkg-summary">编辑活动详情（副标题、封面、正文、配图、次数）</summary>
                            <form method="post" action="/admin/activities/{{ $row->id }}" enctype="multipart/form-data" class="pkg-form">
                                @csrf
                                <div class="form-row">
                                    <div class="field f-xl">
                                        <label>标题</label>
                                        <input type="text" name="title" value="{{ $row->title }}">
                                    </div>
                                    <div class="field f-md">
                                        <label>形态</label>
                                        <select name="kind">
                                            @foreach ($kinds as $key => $label)
                                                <option value="{{ $key }}" @selected($row->kind === $key)>{{ $label }}</option>
                                            @endforeach
                                        </select>
                                    </div>
                                    <div class="field f-sm">
                                        <label>排序</label>
                                        <input type="number" name="sort" value="{{ $row->sort }}">
                                    </div>
                                    <div class="field f-sm">
                                        <label>状态</label>
                                        <select name="status">
                                            <option value="1" @selected((int)$row->status === 1)>上架</option>
                                            <option value="0" @selected((int)$row->status === 0)>下架</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="field f-xl">
                                        <label>副标题</label>
                                        <input type="text" name="subtitle" value="{{ $row->subtitle }}">
                                    </div>
                                    <div class="field f-md">
                                        <label>封面（上传会覆盖原封面）</label>
                                        <input type="file" name="cover_file" accept="image/*">
                                    </div>
                                    <div class="field f-sm">
                                        <label>每人每天次数</label>
                                        <input type="number" name="per_day" value="{{ (int)$row->per_day }}" min="0" max="50">
                                    </div>
                                    <div class="field f-md">
                                        <label>结束时间</label>
                                        <input type="text" name="end_at" value="{{ $row->end_at }}">
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="field f-sm">
                                        <label>每次消耗回生点</label>
                                        <input type="number" name="cost_coin" value="{{ (int)$row->cost_coin }}" min="0">
                                    </div>
                                    <div class="field f-md">
                                        <label>开始时间</label>
                                        <input type="text" name="start_at" value="{{ $row->start_at }}">
                                    </div>
                                </div>
                                <div class="field">
                                    <label>正文</label>
                                    <textarea name="content" rows="3">{{ $row->content }}</textarea>
                                </div>
                                <div class="field">
                                    <label>配图（再传会追加，最多 9 张；现有 {{ count(json_decode((string)$row->images, true) ?: []) }} 张）</label>
                                    <input type="file" name="image_files[]" accept="image/*" multiple>
                                </div>
                                <button class="btn btn-sm" type="submit">保存活动</button>
                            </form>
                        </details>
                    </td>
                </tr>
                @if (($row->kind ?? 'post') !== 'post')
                    <tr>
                        <td colspan="8" class="pkg-cell">
                            <details>
                                <summary class="pkg-summary">奖品配置（{{ $prizeCount[$row->id] ?? 0 }} 个，点开查看/添加）</summary>
                                <table>
                                    <thead>
                                    <tr><th>奖品</th><th>类型</th><th>数值</th><th>权重</th><th>库存</th><th>已发</th><th>操作</th></tr>
                                    </thead>
                                    <tbody>
                                    @forelse ($prizes[$row->id] ?? [] as $prize)
                                        <tr>
                                            <td>{{ $prize->name }}</td>
                                            <td>{{ $prizeKinds[$prize->kind] ?? $prize->kind }}</td>
                                            <td>{{ $prize->kind === 'balance' ? '￥' . number_format((float)$prize->value, 2) : ($prize->kind === 'coin' ? (int)$prize->value : '—') }}</td>
                                            <td>{{ $prize->weight }}</td>
                                            <td>{{ (int)$prize->stock < 0 ? '不限' : $prize->stock }}</td>
                                            <td>{{ $prize->issued }}</td>
                                            <td>
                                                <form method="post" action="/admin/activities/prize/{{ $prize->id }}/delete">
                                                    @csrf
                                                    <button class="btn btn-light btn-sm" type="submit">删除</button>
                                                </form>
                                            </td>
                                        </tr>
                                    @empty
                                        <tr><td colspan="7" class="muted">还没有奖品，抽了也是谢谢参与</td></tr>
                                    @endforelse
                                    </tbody>
                                </table>
                                <form method="post" action="/admin/activities/{{ $row->id }}/prizes" class="pkg-form">
                                    @csrf
                                    <div class="form-row">
                                        <div class="field f-md">
                                            <label>奖品名称</label>
                                            <input type="text" name="name" placeholder="例如：50 回生点">
                                        </div>
                                        <div class="field f-sm">
                                            <label>类型</label>
                                            <select name="kind">
                                                @foreach ($prizeKinds as $key => $label)
                                                    <option value="{{ $key }}">{{ $label }}</option>
                                                @endforeach
                                            </select>
                                        </div>
                                        <div class="field f-sm">
                                            <label>数值</label>
                                            <input type="number" name="value" value="0" min="0" step="0.01">
                                        </div>
                                        <div class="field f-md">
                                            <label>优惠券（类型选优惠券时）</label>
                                            <select name="coupon_id">
                                                <option value="0">不选择</option>
                                                @foreach ($coupons as $coupon)
                                                    <option value="{{ $coupon->id }}">#{{ $coupon->id }} {{ $coupon->title }}</option>
                                                @endforeach
                                            </select>
                                        </div>
                                        <div class="field f-sm">
                                            <label>权重</label>
                                            <input type="number" name="weight" value="10" min="1">
                                        </div>
                                        <div class="field f-sm">
                                            <label>库存（-1 不限）</label>
                                            <input type="number" name="stock" value="-1">
                                        </div>
                                    </div>
                                    <button class="btn btn-sm" type="submit">添加奖品</button>
                                </form>
                            </details>
                        </td>
                    </tr>
                @endif
            @empty
                <tr><td colspan="8" class="muted">还没有活动，上面建一个</td></tr>
            @endforelse
            </tbody>
        </table>
    </div>

    <div class="card">
        <div class="card-head"><h2>最近中奖记录</h2><span class="hint">最近 30 条</span></div>
        <table>
            <thead><tr><th>活动</th><th>用户</th><th>奖品</th><th>时间</th></tr></thead>
            <tbody>
            @forelse ($logs as $log)
                <tr>
                    <td>#{{ $log->activity_id }}</td>
                    <td>{{ $log->nickname ?: $log->username }} <span class="cell-sub">ID {{ $log->user_id }}</span></td>
                    <td>{{ $log->prize_name }}</td>
                    <td class="muted nowrap">{{ $log->created_at }}</td>
                </tr>
            @empty
                <tr><td colspan="4" class="muted">还没有人参与</td></tr>
            @endforelse
            </tbody>
        </table>
    </div>
@endsection
