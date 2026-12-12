@extends('admin.layout')

@section('title', '版本发布')
@section('subtitle', '上传 APK 或填写下载地址，APP 启动时会自动检测')

@section('content')
    <div class="detail-grid">
        <div class="card">
            <div class="card-head"><h2>发布新版本</h2></div>
            <form method="post" action="/admin/releases" enctype="multipart/form-data">
                @csrf
                <div class="form-row">
                    <div class="field">
                        <label>版本号（数字，必须递增）</label>
                        <input type="number" name="version_code" value="{{ (int)$config['version_code'] + 1 }}" min="1">
                    </div>
                    <div class="field">
                        <label>版本名称</label>
                        <input type="text" name="version_name" placeholder="例如 1.2.0">
                    </div>
                </div>
                <div class="field">
                    <label>更新说明</label>
                    <textarea name="notes" placeholder="每行一条更新内容"></textarea>
                </div>
                <div class="field">
                    <label>上传 APK（可选，上传后会保存到 public/releases）</label>
                    <input type="file" name="apk" accept=".apk">
                </div>
                <div class="field">
                    <label>或填写 APK 下载地址</label>
                    <input type="text" name="apk_url" value="{{ $config['apk_url'] }}" placeholder="https://github.com/.../app-release.apk">
                </div>
                <label class="check" style="margin-bottom:14px;">
                    <input type="checkbox" name="force" value="1"> 强制更新（用户必须升级才能继续使用）
                </label>
                <button class="btn" type="submit">发布并开启更新提示</button>
            </form>
        </div>

        <div class="card">
            <div class="card-head"><h2>当前线上配置</h2><a href="/admin/settings" class="hint">去调整</a></div>
            <div class="kv"><span>更新提示</span><span>{{ $config['enabled'] === '1' ? '已开启' : '已关闭' }}</span></div>
            <div class="kv"><span>最新版本</span><span>{{ $config['version_name'] }}（{{ $config['version_code'] }}）</span></div>
            <div class="kv"><span>强制更新</span><span>{{ $config['force'] === '1' ? '是' : '否' }}</span></div>
            <div class="kv"><span>下载地址</span><span style="max-width:220px;word-break:break-all;">{{ $config['apk_url'] ?: '未配置' }}</span></div>
            <div class="section-title">发布说明</div>
            <p class="muted" style="line-height:1.7;">
                APP 启动后请求 /api/app/version 对比版本号；版本号大于客户端即弹窗提示。国内下载慢时，用户可以在
                「设置 - 版本更新」切换加速镜像，镜像前缀在更新与镜像页面统一维护。
            </p>
        </div>
    </div>

    <div class="card">
        <div class="card-head"><h2>历史版本</h2><span class="hint">共 {{ $rows->count() }} 条</span></div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>版本</th><th>版本号</th><th>更新说明</th><th>下载地址</th><th>强制</th><th>发布时间</th><th>操作</th></tr></thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td class="cell-title">{{ $row->version_name }}</td>
                        <td>{{ $row->version_code }}</td>
                        <td style="max-width:300px;">{{ mb_substr((string)$row->notes, 0, 60) }}</td>
                        <td class="mono" style="max-width:220px;word-break:break-all;">{{ $row->apk_url }}</td>
                        <td>{{ (int)$row->force === 1 ? '是' : '否' }}</td>
                        <td class="muted nowrap">{{ $row->created_at }}</td>
                        <td>
                            <form method="post" action="/admin/releases/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这条版本记录？');">
                                @csrf
                                <button class="btn btn-danger btn-sm" type="submit">删除</button>
                            </form>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="7"><div class="empty">还没有发布记录</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
