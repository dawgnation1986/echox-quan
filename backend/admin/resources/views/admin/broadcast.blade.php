@extends('admin.layout')

@section('title', '通知群发')
@section('subtitle', '全体或多选用户，可带配图与回生点、余额、优惠券附件，用户在通知页领取')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>发送概况</h2>
            <span class="hint">今日已发 {{ $stats['sent_today'] }} 条</span>
        </div>
        <div class="stat-grid">
            <div class="stat-item">
                <div class="stat-label">可发送用户</div>
                <div class="stat-value">{{ $stats['users'] }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">待领取附件</div>
                <div class="stat-value">{{ $stats['unclaimed'] }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">今日发送</div>
                <div class="stat-value">{{ $stats['sent_today'] }}</div>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-head"><h2>写一条通知</h2><span class="hint">带附件的通知在 APP 里显示「领取」按钮</span></div>
        <form method="post" action="/admin/broadcast" enctype="multipart/form-data">
            @csrf
            <div class="form-row">
                <div class="field f-md">
                    <label>发送对象</label>
                    <select name="target">
                        <option value="ids">指定用户</option>
                        <option value="all">全体用户</option>
                    </select>
                </div>
                <div class="field f-xl">
                    <label>用户 ID（全体时忽略，逗号分隔）</label>
                    <input type="text" name="user_ids" placeholder="例如：8, 9, 15">
                </div>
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
            </div>
            <div class="form-row">
                <div class="field f-xl">
                    <label>附带优惠券（选「优惠券」时生效）</label>
                    <select name="attach_coupon">
                        <option value="0">不附带</option>
                        @foreach ($coupons as $coupon)
                            <option value="{{ $coupon->id }}">#{{ $coupon->id }} {{ $coupon->title }}</option>
                        @endforeach
                    </select>
                </div>
                <div class="field f-xl">
                    <label>附件文本（选「纯文本」时生效）</label>
                    <input type="text" name="attach_text" placeholder="例如：兑换码 ECHO-XXXX">
                </div>
            </div>
            <div class="field">
                <label>标题</label>
                <input type="text" name="title" placeholder="例如：版本更新礼包">
            </div>
            <div class="field">
                <label>正文</label>
                <textarea name="content" rows="3" placeholder="写给用户的内容，可留空"></textarea>
            </div>
            <div class="field">
                <label>配图（可选，最多 6 张，jpg / png / webp，单张 8MB 内）</label>
                <input type="file" name="images[]" accept="image/*" multiple>
            </div>
            <button class="btn" type="submit">发送通知</button>
        </form>
        <ul class="pay-hint-list">
            <li>附件在用户点「领取」时才真正发放，未被领取前可以一直保留。</li>
            <li>优惠券附件受券的发行上限约束：发完了领取会提示「已发完」，不会凭空多发。</li>
            <li>「全体用户」按当前状态正常的账号逐个写入，单次上限 5000 人。</li>
            <li>用户端支持单条领取、一键领取，也可以一键清空全部通知。</li>
            <li>配图会跟着通知正文一起展示，点开通知详情能看大图。</li>
        </ul>
    </div>
@endsection
