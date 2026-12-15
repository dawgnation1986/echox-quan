@extends('admin.layout')

@section('title', '通知群发')
@section('subtitle', '可带配图与回生点、余额、优惠券附件，用户在通知页里点领取')

@section('content')
    <div class="card">
        <div class="stat-strip">
            <div class="stat-pill">
                <b>{{ $stats['users'] }}</b>
                <span>可发送用户</span>
            </div>
            <div class="stat-pill">
                <b>{{ $stats['unclaimed'] }}</b>
                <span>待领取附件</span>
            </div>
            <div class="stat-pill">
                <b>{{ $stats['sent_today'] }}</b>
                <span>今日已发通知</span>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>写一条通知</h2>
            <span class="hint">带附件的通知在 APP 里显示「立即领取」按钮</span>
        </div>
        <form method="post" action="/admin/broadcast" enctype="multipart/form-data">
            @csrf

            <div class="form-block">
                <div class="form-block-title">发给谁<span class="form-block-hint">选「全体用户」时不用再挑人</span></div>
                <div class="form-row">
                    <div class="field f-sm">
                        <label>发送对象</label>
                        <select name="target" data-target-select>
                            <option value="ids">指定用户</option>
                            <option value="all">全体用户</option>
                        </select>
                    </div>
                    <div class="field f-xl">
                        <label>选择用户（可搜索、多选）</label>
                        <div data-target-picker>
                            <div class="user-picker" data-multi="1" data-selected="{{ json_encode($selectedNames ?? [], JSON_UNESCAPED_UNICODE) }}">
                                <input type="hidden" name="user_ids" value="">
                                <div class="picker-chips" data-chips></div>
                                <button class="btn btn-light btn-sm" type="button" data-picker-open>选择用户</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="form-block">
                <div class="form-block-title">通知内容<span class="form-block-hint">正文可留空，配图最多 6 张</span></div>
                <div class="field">
                    <label>标题</label>
                    <input type="text" name="title" placeholder="例如：版本更新礼包" required>
                </div>
                <div class="field">
                    <label>正文</label>
                    <textarea name="content" rows="3" placeholder="写给用户的内容，可留空"></textarea>
                </div>
                <div class="field">
                    <label>配图（jpg / png / webp，单张 8MB 内）</label>
                    <input type="file" name="images[]" accept="image/*" multiple>
                </div>
            </div>

            <div class="form-block">
                <div class="form-block-title">附件<span class="form-block-hint">回生点、余额、优惠券需要用户在通知里点领取</span></div>
                <div class="form-row">
                    <div class="field f-md">
                        <label>附件类型</label>
                        <select name="attach_type">
                            <option value="none">无附件</option>
                            <option value="coin">回生点</option>
                            <option value="balance">余额（元）</option>
                            <option value="coupon">优惠券</option>
                            <option value="text">纯文本（兑换码等）</option>
                        </select>
                    </div>
                    <div class="field f-sm">
                        <label>数值</label>
                        <input type="number" name="attach_value" value="0" step="0.01" min="0">
                    </div>
                    <div class="field f-xl">
                        <label>附带优惠券（类型选「优惠券」时生效）</label>
                        <select name="attach_coupon">
                            <option value="0">不附带</option>
                            @foreach ($coupons as $coupon)
                                <option value="{{ $coupon->id }}">#{{ $coupon->id }} {{ $coupon->title }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div class="field f-xl">
                        <label>附件文本（类型选「纯文本」时生效）</label>
                        <input type="text" name="attach_text" placeholder="例如：兑换码 ECHO-XXXX">
                    </div>
                </div>
            </div>

            <button class="btn" type="submit">发送通知</button>
        </form>

        <ul class="pay-hint-list">
            <li>回生点、余额、优惠券要在用户点「领取」时才真正发放，没领之前一直留着。</li>
            <li>优惠券附件受券的发行上限约束：发完了领取会提示「已发完」，不会凭空多发。</li>
            <li>「全体用户」按当前状态正常的账号逐个写入，单次上限 5000 人，超过请分批发。</li>
            <li>用户在通知列表顶部可以一键领取全部，也能一键清空通知。</li>
        </ul>
    </div>
@endsection
