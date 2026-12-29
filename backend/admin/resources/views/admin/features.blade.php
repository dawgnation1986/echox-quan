@extends('admin.layout')

@section('title', '功能开关')
@section('subtitle', '单独开启或关闭 APP 的每一个功能模块，改动即时生效')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>功能开关</h2>
            <span class="hint">共 {{ $total }} 项 · 已关闭 <strong>{{ $off }}</strong> 项</span>
        </div>
        <div class="feat-toolbar">
            <div class="feat-search">
                <input type="search" id="featSearch" placeholder="搜索功能名称 / key / 说明…" autocomplete="off">
            </div>
            <form method="post" action="/admin/features/reset" onsubmit="return confirm('确认把所有功能开关恢复为开启？');">
                @csrf
                <button class="btn btn-light" type="submit">全部开启</button>
            </form>
        </div>
        <p class="muted">开关直接写入 app_config（feature.*），APP 启动或从后台回到前台时拉取生效。红色为已关闭，蓝色为已开启；搜索只过滤显示，不影响开关状态。</p>
    </div>

    <div id="featEmpty" class="card feat-empty is-hidden">没有匹配的功能，换个关键词试试</div>

    @foreach ($groups as $group => $list)
        <div class="card feat-group" data-group>
            <div class="card-head">
                <h2>{{ $group }}</h2>
                <span class="hint">{{ count($list) }} 项</span>
            </div>
            <div class="feat-list">
                @foreach ($list as $item)
                    <form class="feat-item {{ $item['enabled'] ? 'is-on' : 'is-off' }}"
                          data-key="{{ $item['key'] }}"
                          data-text="{{ mb_strtolower($item['key'] . ' ' . $item['name'] . ' ' . $item['desc']) }}"
                          method="post" action="/admin/features/save">
                        @csrf
                        <input type="hidden" name="key" value="{{ $item['key'] }}">
                        <div class="feat-info">
                            <div class="feat-name">
                                {{ $item['name'] }}
                                <span class="feat-key">{{ $item['key'] }}</span>
                            </div>
                            <div class="feat-desc">{{ $item['desc'] }}</div>
                        </div>
                        <span class="feat-state">{{ $item['enabled'] ? '已开启' : '已关闭' }}</span>
                        <label class="feat-switch" title="点击切换">
                            <input type="checkbox" name="enabled" value="1"
                                   @checked($item['enabled'])
                                   onchange="toggleFeature(this)">
                            <span class="feat-slider" aria-hidden="true"></span>
                        </label>
                    </form>
                @endforeach
            </div>
        </div>
    @endforeach

    <script>
        function toggleFeature(cb) {
            var form = cb.closest('form');
            var state = form.querySelector('.feat-state');
            var fd = new FormData(form);
            fd.set('enabled', cb.checked ? '1' : '0');
            cb.disabled = true;
            fetch(form.action, {
                method: 'POST',
                headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
                body: fd,
                credentials: 'same-origin'
            }).then(function (r) { return r.json(); })
              .then(function (j) {
                  if (!j || !j.ok) throw new Error((j && j.message) || '保存失败');
                  if (state) state.textContent = j.enabled ? '已开启' : '已关闭';
                  form.classList.toggle('is-on', !!j.enabled);
                  form.classList.toggle('is-off', !j.enabled);
              })
              .catch(function (err) {
                  cb.checked = !cb.checked;
                  alert(err.message || '保存失败，请重试');
              })
              .finally(function () { cb.disabled = false; });
        }
        (function () {
            var input = document.getElementById('featSearch');
            if (!input) return;
            input.addEventListener('input', function () {
                var q = input.value.trim().toLowerCase();
                var visibleTotal = 0;
                document.querySelectorAll('.feat-group').forEach(function (group) {
                    var visible = 0;
                    group.querySelectorAll('.feat-item').forEach(function (item) {
                        var text = item.getAttribute('data-text') || '';
                        var hit = !q || text.indexOf(q) >= 0;
                        item.classList.toggle('is-hidden', !hit);
                        if (hit) visible++;
                    });
                    group.classList.toggle('is-hidden', visible === 0);
                    visibleTotal += visible;
                });
                var empty = document.getElementById('featEmpty');
                if (empty) empty.classList.toggle('is-hidden', visibleTotal !== 0 || !q);
            });
        })();
    </script>
@endsection
