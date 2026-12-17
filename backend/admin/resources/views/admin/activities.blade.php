@extends('admin.layout')

@section('title', '活动中心')
@section('subtitle', '图文活动、大转盘、砸金蛋、抽签，奖品按权重和库存发放')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>新建活动</h2>
            <span class="hint">图文活动只要填正文；转盘、金蛋、抽签创建完再配奖品</span>
        </div>
        <form method="post" action="/admin/activities" enctype="multipart/form-data">
            @csrf

            <div class="form-block">
                <div class="form-block-title">基本信息</div>
                <div class="form-row">
                    <div class="field f-xl">
                        <label>活动标题</label>
                        <input type="text" name="title" placeholder="例如：冬日源码节 · 幸运转盘" required>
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
                    <div class="field f-md">
                        <label>仅指定用户可见（用户 ID，0 所有人）</label>
                        <input type="number" name="audience_user_id" value="0" min="0">
                        <div class="hint">填用户 ID（如 demo 是 8）则只有该用户能看到并参与，用于单独测试</div>
                    </div>
                </div>
            </div>

            <div class="form-block">
                <div class="form-block-title">时间与次数<span class="form-block-hint">图文活动用不到这几项</span></div>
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
            </div>

            <div class="form-block">
                <div class="form-block-title">内容</div>
                <div class="field">
                    <label>正文（图文活动用，支持换行）</label>
                    <textarea name="content" rows="4" placeholder="活动说明、规则之类的文字"></textarea>
                </div>
                <div class="field">
                    <label>配图（可多选，最多 9 张，jpg / png / webp，单张 8MB 内）</label>
                    <input type="file" name="image_files[]" accept="image/*" multiple>
                </div>
            </div>

            <button class="btn" type="submit">创建活动</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>活动列表</h2>
            <span class="hint">共 {{ count($rows) }} 个</span>
        </div>

        @forelse ($rows as $row)
            <div class="activity-card">
                <div class="activity-card-head">
                    <div>
                        <div class="activity-title">{{ $row->title }}</div>
                        <div class="activity-meta">
                            <span class="tag tag-blue">{{ $kinds[$row->kind] ?? $row->kind }}</span>
                            <span class="tag {{ (int)$row->status === 1 ? 'tag-green' : 'tag-grey' }}">{{ (int)$row->status === 1 ? '上架' : '下架' }}</span>
                            {{ (int)$row->per_day > 0 ? '每日 ' . $row->per_day . ' 次' : '不限次数' }}
                            · {{ (int)$row->cost_coin > 0 ? '每次 ' . $row->cost_coin . ' 点' : '免费' }}
                            · 奖品 {{ $prizeCount[$row->id] ?? 0 }} 个
                        </div>
                        <div class="activity-meta">
                            {{ $row->subtitle ?: '（没有副标题）' }}
                            · {{ $row->start_at ?: '即时开始' }} ~ {{ $row->end_at ?: '长期有效' }}
                        </div>
                    </div>
                    <div class="activity-ops">
                        <form method="post" action="/admin/activities/{{ $row->id }}" enctype="multipart/form-data">
                            @csrf
                            <input type="hidden" name="title" value="{{ $row->title }}">
                            <input type="hidden" name="kind" value="{{ $row->kind }}">
                            <input type="hidden" name="status" value="{{ (int)$row->status === 1 ? 0 : 1 }}">
                            <button class="btn btn-light btn-sm" type="submit">{{ (int)$row->status === 1 ? '下架' : '上架' }}</button>
                        </form>
                        <form method="post" action="/admin/activities/{{ $row->id }}/delete" onsubmit="return confirm('删除活动会连同奖品一起删掉，参与记录保留。确认删除？');">
                            @csrf
                            <button class="btn btn-light btn-sm" type="submit">删除</button>
                        </form>
                    </div>
                </div>

                <details class="activity-panel">
                    <summary class="pkg-summary">编辑活动详情（副标题、封面、正文、配图、次数、时间）</summary>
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
                            <div class="field f-sm">
                                <label>仅指定用户可见（ID，0 所有人）</label>
                                <input type="number" name="audience_user_id" value="{{ (int)($row->audience_user_id ?? 0) }}" min="0">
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
                            <label>配图（再传会追加，现有 {{ count(json_decode((string)$row->images, true) ?: []) }} 张）</label>
                            <input type="file" name="image_files[]" accept="image/*" multiple>
                        </div>
                        <button class="btn btn-sm" type="submit">保存活动</button>
                    </form>
                </details>

                @if (($row->kind ?? 'post') !== 'post')
                    <details class="activity-panel" @if ($editPrize && (int)$editPrize->activity_id === (int)$row->id) open @endif>
                        <summary class="pkg-summary">奖品配置（{{ $prizeCount[$row->id] ?? 0 }} 个）</summary>
                        <table>
                            <thead>
                            <tr><th>奖品</th><th>类型</th><th>数值</th><th>权重（中奖概率）</th><th>库存</th><th>已发</th><th>操作</th></tr>
                            </thead>
                            <tbody>
                            @forelse ($prizes[$row->id] ?? [] as $prize)
                                <tr>
                                    <td>{{ $prize->name }}</td>
                                    <td>{{ $prizeKinds[$prize->kind] ?? $prize->kind }}</td>
                                    <td>{{ $prize->kind === 'balance' ? '￥' . number_format((float)$prize->value, 2) : ($prize->kind === 'coin' ? (int)$prize->value : '—') }}</td>
                                    <td>
                                        {{ $prize->weight }}
                                        <span class="cell-sub">{{ $prizeOdds[$prize->id] ?? 0 }}%</span>
                                    </td>
                                    <td>{{ (int)$prize->stock < 0 ? '不限' : $prize->stock }}</td>
                                    <td>{{ $prize->issued }}</td>
                                    <td>
                                        <div class="prize-ops">
                                            <a class="btn btn-light btn-sm" href="/admin/activities?edit_prize={{ $prize->id }}#prize-edit">编辑</a>
                                            <form method="post" action="/admin/activities/prize/{{ $prize->id }}/delete">
                                                @csrf
                                                <button class="btn btn-light btn-sm" type="submit">删除</button>
                                            </form>
                                        </div>
                                    </td>
                                </tr>
                            @empty
                                <tr><td colspan="7" class="muted">还没有奖品，抽了也是谢谢参与</td></tr>
                            @endforelse
                            </tbody>
                        </table>

                        @if ($editPrize && (int)$editPrize->activity_id === (int)$row->id)
                            <form method="post" action="/admin/activities/prize/{{ $editPrize->id }}" class="pkg-form prize-edit-form" id="prize-edit">
                                @csrf
                                <div class="prize-edit-title">
                                    编辑奖品 #{{ $editPrize->id }} · {{ $editPrize->name }}
                                    <span class="cell-sub">已发 {{ (int)$editPrize->issued }} 个</span>
                                </div>
                                <div class="form-row">
                                    <div class="field f-md">
                                        <label>奖品名称</label>
                                        <input type="text" name="name" value="{{ $editPrize->name }}" required>
                                    </div>
                                    <div class="field f-sm">
                                        <label>类型</label>
                                        <select name="kind">
                                            @foreach ($prizeKinds as $key => $label)
                                                <option value="{{ $key }}" @selected($editPrize->kind === $key)>{{ $label }}</option>
                                            @endforeach
                                        </select>
                                    </div>
                                    <div class="field f-sm">
                                        <label>数值</label>
                                        <input type="number" name="value" value="{{ (float)$editPrize->value }}" min="0" step="0.01">
                                    </div>
                                    <div class="field f-md">
                                        <label>优惠券（类型选优惠券时）</label>
                                        <select name="coupon_id">
                                            <option value="0">不选择</option>
                                            @foreach ($coupons as $coupon)
                                                <option value="{{ $coupon->id }}" @selected((int)$editPrize->coupon_id === (int)$coupon->id)>#{{ $coupon->id }} {{ $coupon->title }}</option>
                                            @endforeach
                                        </select>
                                    </div>
                                    <div class="field f-sm">
                                        <label>权重（越大越易中）</label>
                                        <input type="number" name="weight" value="{{ (int)$editPrize->weight }}" min="0" max="100000">
                                    </div>
                                    <div class="field f-sm">
                                        <label>库存（-1 不限）</label>
                                        <input type="number" name="stock" value="{{ (int)$editPrize->stock }}">
                                    </div>
                                </div>
                                <div class="hint prize-edit-hint">
                                    当前有效奖品权重合计 {{ $activityWeights[$row->id] ?? 0 }}，这个奖品现在的中奖概率约 {{ $prizeOdds[$editPrize->id] ?? 0 }}%。
                                    权重填 0 等于暂时不中这个奖；库存填 -1 不限量，填 0 或已发数量即停发；库存不能小于已发数量。
                                </div>
                                <div class="prize-edit-actions">
                                    <button class="btn btn-sm" type="submit">保存奖品</button>
                                    <a class="btn btn-light btn-sm" href="/admin/activities">取消编辑</a>
                                </div>
                            </form>
                        @endif

                        <form method="post" action="/admin/activities/{{ $row->id }}/prizes" class="pkg-form">
                            @csrf
                            <div class="prize-edit-title">添加奖品</div>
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
                @endif
            </div>
        @empty
            <p class="muted">还没有活动，上面建一个。</p>
        @endforelse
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
