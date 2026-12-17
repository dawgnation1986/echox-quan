@extends('admin.layout')

@section('title', '数据检查')
@section('subtitle', '检查升级脚本要建的表和字段是否都装过，缺了可以在本页直接补装')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>检查结果</h2>
            <div class="dk-head-actions">
                <a class="btn btn-light btn-sm" href="/admin/settings">返回设置</a>
                <a class="btn btn-light btn-sm" href="/admin/settings/data-check">重新检查</a>
            </div>
        </div>

        @if ($error)
            <div class="flash err">数据库连接或检查失败：{{ $error }}</div>
        @elseif ($result)
            <div class="dk-summary">
                <div class="dk-stat">
                    <span class="dk-num">{{ $result['total_tables'] - count($result['missing_tables']) }}/{{ $result['total_tables'] }}</span>
                    <span class="dk-label">数据表已安装</span>
                </div>
                <div class="dk-stat">
                    <span class="dk-num">{{ $result['total_columns'] - count($result['missing_columns']) }}/{{ $result['total_columns'] }}</span>
                    <span class="dk-label">关键字段已安装</span>
                </div>
                <div class="dk-stat">
                    <span class="dk-num dk-num-db">{{ $result['db'] }}</span>
                    <span class="dk-label">当前数据库</span>
                </div>
                <div class="dk-stat">
                    @if ($result['ok'])
                        <span class="badge green dk-badge">全部就绪</span>
                    @else
                        <span class="badge red dk-badge">缺 {{ count($result['missing_tables']) + count($result['missing_columns']) }} 项</span>
                    @endif
                    <span class="dk-label">状态</span>
                </div>
            </div>

            @if ($result['ok'])
                <p class="dk-okline">表与字段都齐全，这批升级已经装过，不需要再操作。</p>
            @else
                <div class="dk-notice">
                    <div class="dk-notice-title">需要补装</div>
                    @if (count($result['files']))
                        <div class="dk-script-list">
                            @foreach ($result['files'] as $file)
                                <span class="dk-script">{{ $file }}</span>
                            @endforeach
                        </div>
                    @endif
                    @if (count($result['manual']))
                        <p class="dk-manual">下面这些缺失来自初始 schema.sql（带着 DROP TABLE，不能自动跑），请手动导入或重新初始化数据库：
                            @foreach ($result['manual'] as $item)
                                <span class="dk-script">{{ $item['table'] }}{{ isset($item['name']) ? '.' . $item['name'] : '' }}</span>
                            @endforeach
                        </p>
                    @endif
                    @if (count($result['files']))
                        <form method="post" action="/admin/settings/data-check/repair" class="dk-repair-form">
                            @csrf
                            <button class="btn" type="submit">一键补装缺失的升级</button>
                            <span class="hint">只会执行缺失项对应的脚本，不会覆盖已有数据，重复点击也安全</span>
                        </form>
                    @endif
                </div>
            @endif
        @endif
    </div>

    @if (!$error && $result)
        @if (count($result['missing_tables']) || count($result['missing_columns']))
            <div class="card">
                <div class="card-head"><h2>缺失明细</h2><span class="hint">补装后点「重新检查」复查</span></div>
                <div class="dk-missing-grid">
                    @foreach ($result['missing_tables'] as $item)
                        <div class="dk-miss-item">
                            <span class="badge red">表</span>
                            <span class="dk-miss-name">{{ $item['name'] }}</span>
                            <span class="dk-script">{{ $item['file'] }}</span>
                        </div>
                    @endforeach
                    @foreach ($result['missing_columns'] as $item)
                        <div class="dk-miss-item">
                            <span class="badge amber">字段</span>
                            <span class="dk-miss-name">{{ $item['table'] }}.{{ $item['name'] }}</span>
                            <span class="dk-script">{{ $item['file'] }}</span>
                        </div>
                    @endforeach
                </div>
            </div>
        @endif

        <div class="card">
            <div class="card-head">
                <h2>全部数据表</h2>
                <span class="hint">共 {{ $result['total_tables'] }} 张，来源 schema.sql 与 upgrade_*.sql</span>
            </div>
            <div class="dk-grid">
                @foreach ($result['tables'] as $item)
                    <div class="dk-item {{ $item['exists'] ? 'is-ok' : 'is-missing' }}">
                        <span class="dk-dot"></span>
                        <span class="dk-name">{{ $item['name'] }}</span>
                        <span class="dk-file">{{ $item['file'] }}</span>
                    </div>
                @endforeach
            </div>
        </div>

        <div class="card">
            <div class="card-head">
                <h2>关键字段</h2>
                <span class="hint">共 {{ $result['total_columns'] }} 个，升级脚本补加的列</span>
            </div>
            <div class="dk-grid">
                @foreach ($result['columns'] as $item)
                    <div class="dk-item {{ $item['exists'] ? 'is-ok' : 'is-missing' }}">
                        <span class="dk-dot"></span>
                        <span class="dk-name">{{ $item['table'] }}.{{ $item['name'] }}</span>
                        <span class="dk-file">{{ $item['file'] }}</span>
                    </div>
                @endforeach
            </div>
        </div>
    @endif
@endsection
