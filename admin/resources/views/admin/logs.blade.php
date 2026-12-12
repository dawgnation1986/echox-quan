@extends('admin.layout')

@section('title', '操作日志')
@section('subtitle', '最近 200 条后台操作记录')

@section('content')
    <div class="card">
        <div class="table-wrap">
            <table>
                <thead><tr><th style="width:150px;">时间</th><th style="width:120px;">操作人</th><th style="width:150px;">动作</th><th>详情</th><th style="width:120px;">IP</th></tr></thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td class="muted nowrap">{{ $row->created_at }}</td>
                        <td>{{ $row->admin_name }}</td>
                        <td><span class="badge blue">{{ $row->action }}</span></td>
                        <td>{{ $row->detail }}</td>
                        <td class="mono muted">{{ $row->ip }}</td>
                    </tr>
                @empty
                    <tr><td colspan="5"><div class="empty">还没有操作记录</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
