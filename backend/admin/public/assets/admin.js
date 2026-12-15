/* 后台通用的选人弹层：搜索用户、单选/多选，结果写回隐藏字段。
 * 页面里这样写：
 * <div class="user-picker" data-multi="1">
 *   <input type="hidden" name="user_ids" value="8,9">
 *   <div class="picker-chips" data-chips></div>
 *   <button type="button" class="btn btn-light btn-sm" data-picker-open>选择用户</button>
 * </div>
 */
(function () {
  var modal = null;
  var active = null;
  var searchTimer = null;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function buildModal() {
    var mask = el('div', 'picker-mask');
    var panel = el('div', 'picker-panel');
    var head = el('div', 'picker-head');
    head.appendChild(el('strong', null, '选择用户'));
    var close = el('button', 'picker-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭');
    head.appendChild(close);

    var search = el('input', 'picker-search');
    search.type = 'text';
    search.placeholder = '搜昵称、用户名或 ID';

    var list = el('div', 'picker-list');
    var foot = el('div', 'picker-foot');
    var count = el('span', 'picker-count', '已选 0 人');
    var cancel = el('button', 'btn btn-light btn-sm', '取消');
    cancel.type = 'button';
    var ok = el('button', 'btn btn-sm', '确定');
    ok.type = 'button';
    foot.appendChild(count);
    foot.appendChild(cancel);
    foot.appendChild(ok);

    panel.appendChild(head);
    panel.appendChild(search);
    panel.appendChild(list);
    panel.appendChild(foot);
    mask.appendChild(panel);
    document.body.appendChild(mask);

    var checked = new Map();

    function renderCount() {
      count.textContent = '已选 ' + checked.size + ' 人';
    }

    function load(keyword) {
      list.innerHTML = '';
      list.appendChild(el('div', 'picker-empty', '搜索中…'));
      fetch('/admin/users/picker?keyword=' + encodeURIComponent(keyword || ''), {
        headers: { Accept: 'application/json' },
      })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          list.innerHTML = '';
          var rows = (data && data.list) || [];
          if (!rows.length) {
            list.appendChild(el('div', 'picker-empty', '没有匹配的用户'));
            return;
          }
          rows.forEach(function (user) {
            var row = el('label', 'picker-row');
            var box = el('input');
            box.type = 'checkbox';
            box.checked = checked.has(user.id);
            box.addEventListener('change', function () {
              if (!active.multi) {
                checked.clear();
                Array.prototype.forEach.call(list.querySelectorAll('input[type=checkbox]'), function (other) {
                  if (other !== box) other.checked = false;
                });
              }
              if (box.checked) checked.set(user.id, user.nickname || user.username);
              else checked.delete(user.id);
              renderCount();
            });
            var info = el('div', 'picker-info');
            info.appendChild(el('div', 'picker-name', user.nickname || user.username));
            var meta = '#' + user.id + ' @' + user.username;
            if (user.vip_level > 0) meta += ' · VIP' + user.vip_level;
            if (user.role === 'super') meta += ' · 超级管理员';
            else if (user.role === 'admin') meta += ' · 管理员';
            info.appendChild(el('div', 'picker-meta', meta));
            row.appendChild(box);
            row.appendChild(info);
            list.appendChild(row);
          });
        })
        .catch(function () {
          list.innerHTML = '';
          list.appendChild(el('div', 'picker-empty', '用户列表加载失败'));
        });
    }

    search.addEventListener('input', function () {
      clearTimeout(searchTimer);
      var keyword = search.value.trim();
      searchTimer = setTimeout(function () { load(keyword); }, 220);
    });

    function close() {
      mask.classList.remove('open');
      active = null;
    }

    close.addEventListener('click', close);
    mask.addEventListener('click', function (evt) {
      if (evt.target === mask) close();
    });
    cancel.addEventListener('click', close);
    ok.addEventListener('click', function () {
      if (!active) return close();
      active.selected.clear();
      checked.forEach(function (name, id) { active.selected.set(String(id), name); });
      active.sync();
      close();
    });

    modal = {
      open: function (root) {
        active = root;
        checked.clear();
        root.selected.forEach(function (name, id) { checked.set(Number(id), name); });
        renderCount();
        search.value = '';
        load('');
        mask.classList.add('open');
        setTimeout(function () { search.focus(); }, 30);
      },
    };
  }

  function initPicker(root) {
    var hidden = root.querySelector('input[type="hidden"]');
    var chips = root.querySelector('[data-chips]');
    var openBtn = root.querySelector('[data-picker-open]');
    if (!hidden || !openBtn) return;

    var state = {
      multi: root.getAttribute('data-multi') !== '0',
      selected: new Map(),
      sync: function () {
        hidden.value = Array.from(state.selected.keys()).join(',');
        chips.innerHTML = '';
        state.selected.forEach(function (name, id) {
          var chip = el('span', 'picker-chip', name + ' #' + id);
          var x = el('button', 'picker-x', '×');
          x.type = 'button';
          x.setAttribute('aria-label', '移除 ' + name);
          x.addEventListener('click', function () {
            state.selected.delete(id);
            state.sync();
          });
          chip.appendChild(x);
          chips.appendChild(chip);
        });
      },
    };

    // 服务端回显：data-selected='{"8":"体验官"}'，没有映射时退化成 #id
    var preset = {};
    try {
      preset = JSON.parse(root.getAttribute('data-selected') || '{}');
    } catch (err) {
      preset = {};
    }
    (hidden.value || '')
      .split(',')
      .map(function (s) { return s.trim(); })
      .filter(Boolean)
      .forEach(function (id) {
        state.selected.set(String(id), preset[id] || '用户');
      });
    state.sync();

    openBtn.addEventListener('click', function () {
      if (!modal) buildModal();
      modal.open(state);
    });
  }

  function initTargetToggle() {
    var select = document.querySelector('[data-target-select]');
    if (!select) return;
    var picker = document.querySelector('[data-target-picker]');
    if (!picker) return;
    function sync() {
      var all = select.value === 'all';
      picker.classList.toggle('is-hidden', all);
    }
    select.addEventListener('change', sync);
    sync();
  }

  /* 订单物流：点「查看物流」调后台代理接口，展开时间线 */
  function initExpress() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-express]'), function (box) {
      var btn = box.querySelector('[data-express-open]');
      var body = box.querySelector('.express-body');
      if (!btn || !body) return;
      btn.addEventListener('click', function () {
        if (box.classList.contains('is-open')) {
          box.classList.remove('is-open');
          btn.textContent = '查看物流';
          return;
        }
        box.classList.add('is-open');
        btn.textContent = '收起物流';
        if (body.childElementCount) return;
        body.innerHTML = '';
        body.appendChild(el('div', 'express-loading', '正在查询物流…'));
        fetch('/admin/orders/' + box.getAttribute('data-express') + '/express', {
          headers: { Accept: 'application/json' },
        })
          .then(function (res) { return res.json(); })
          .then(function (data) {
            body.innerHTML = '';
            if (data.error) {
              body.appendChild(el('div', 'express-error', data.error));
              return;
            }
            var head = el('div', 'express-head');
            head.appendChild(el('span', 'tag ' + (data.state === 3 ? 'tag-green' : 'tag-blue'), data.state_text || '运输中'));
            if (data.company_name) head.appendChild(el('span', 'express-company', data.company_name));
            if (data.courier) head.appendChild(el('span', 'express-company', '快递员 ' + data.courier + (data.courier_phone ? ' ' + data.courier_phone : '')));
            if (data.take_time) head.appendChild(el('span', 'express-company', '耗时 ' + data.take_time));
            body.appendChild(head);
            var list = el('ul', 'express-traces');
            (data.traces || []).forEach(function (trace, index) {
              var li = el('li', index === 0 ? 'express-trace is-latest' : 'express-trace');
              li.appendChild(el('div', 'express-time', trace.time || ''));
              li.appendChild(el('div', 'express-station', trace.station || ''));
              list.appendChild(li);
            });
            if (!(data.traces || []).length) {
              body.appendChild(el('div', 'express-empty', '暂无物流轨迹，快递公司可能还没揽收'));
            } else {
              body.appendChild(list);
            }
            if (data.cached) body.appendChild(el('div', 'express-cached', '结果来自缓存'));
          })
          .catch(function () {
            body.innerHTML = '';
            body.appendChild(el('div', 'express-error', '查询失败，请稍后再试'));
          });
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.user-picker'), initPicker);
    initTargetToggle();
    initExpress();
  });
})();
