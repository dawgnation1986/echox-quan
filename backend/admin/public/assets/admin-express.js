/* 订单物流 / 地图轨迹弹层：点「查看物流 / 地图」后像快递 App 那样看，
 * 时间线放在可滚动的弹层里，不再直接铺在订单表格中。 */
(function () {
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  var xm = null;

  function closeExpress() {
    if (xm) xm.mask.classList.remove('open');
  }

  function buildExpressModal() {
    var mask = el('div', 'xmask');
    var panel = el('div', 'xpanel');
    var head = el('div', 'xhead');
    head.appendChild(el('div', 'xtitle', '物流详情'));
    var closeBtn = el('button', 'picker-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭');
    head.appendChild(closeBtn);
    var body = el('div', 'xbody');
    panel.appendChild(head);
    panel.appendChild(body);
    mask.appendChild(panel);
    document.body.appendChild(mask);
    closeBtn.addEventListener('click', closeExpress);
    mask.addEventListener('click', function (evt) {
      if (evt.target === mask) closeExpress();
    });
    document.addEventListener('keydown', function (evt) {
      if (evt.key === 'Escape') closeExpress();
    });
    xm = { mask: mask, body: body };
  }

  function renderLoading() {
    xm.body.innerHTML = '';
    xm.body.appendChild(el('div', 'xempty', '正在查询物流…'));
  }

  function renderError(message) {
    xm.body.innerHTML = '';
    xm.body.appendChild(el('div', 'xempty is-red', message));
  }

  function render(data, mapData) {
    var b = xm.body;
    b.innerHTML = '';

    var hero = el('div', 'xhero');
    var tag = el('span', 'xtag', data.state_text || '运输中');
    if (data.state === 3) tag.classList.add('is-done');
    hero.appendChild(tag);
    if (data.company_name) hero.appendChild(el('span', 'xcompany', data.company_name));
    b.appendChild(hero);

    var traces = data.traces || [];
    if (traces.length) {
      b.appendChild(el('div', 'xlatest', traces[0].station));
      b.appendChild(el('div', 'xlatest-time', traces[0].time || ''));
    }

    var meta = el('div', 'xmeta');
    meta.appendChild(el('span', null, '运单号 ' + (data.no || '')));
    if (data.courier) {
      meta.appendChild(el('span', null, '快递员 ' + data.courier + (data.courier_phone ? ' ' + data.courier_phone : '')));
    }
    if (data.take_time) {
      meta.appendChild(el('span', null, '耗时 ' + data.take_time));
    }
    b.appendChild(meta);

    if (mapData && mapData.route) {
      var route = el('div', 'xroute');
      route.appendChild(el('span', 'xroute-node', mapData.route.from || '发货地'));
      route.appendChild(el('span', 'xroute-arrow', '→'));
      route.appendChild(el('span', 'xroute-node', mapData.route.cur || ''));
      route.appendChild(el('span', 'xroute-arrow', '→'));
      route.appendChild(el('span', 'xroute-node', mapData.route.to || '收货地'));
      b.appendChild(route);
    }

    if (mapData && mapData.trail_url) {
      var mapBtn = el('a', 'xmapbtn', '在地图中查看轨迹（' + ((mapData.points || []).length) + ' 个节点）');
      mapBtn.href = mapData.trail_url;
      mapBtn.target = '_blank';
      mapBtn.rel = 'noopener noreferrer';
      b.appendChild(mapBtn);
    }

    if (!traces.length) {
      b.appendChild(el('div', 'xempty', '暂无物流轨迹，快递公司可能还没揽收'));
      return;
    }
    var list = el('ul', 'xtraces');
    traces.forEach(function (trace, index) {
      var li = el('li', index === 0 ? 'xtrace is-latest' : 'xtrace');
      li.appendChild(el('div', 'xtime', trace.time || ''));
      li.appendChild(el('div', 'xstation', trace.station || ''));
      list.appendChild(li);
    });
    b.appendChild(list);
  }

  function openExpress(orderId) {
    if (!xm) buildExpressModal();
    xm.mask.classList.add('open');
    renderLoading();
    Promise.all([
      fetch('/admin/orders/' + orderId + '/express', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).catch(function () { return { error: '物流查询失败' }; }),
      fetch('/admin/orders/' + orderId + '/express-map', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).catch(function () { return {}; }),
    ]).then(function (results) {
      var data = results[0] || {};
      var mapData = results[1] || {};
      if (data.error) {
        renderError(data.error);
        if (mapData.trail_url) {
          var a = el('a', 'xmapbtn', '尝试直接打开地图轨迹');
          a.href = mapData.trail_url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          xm.body.appendChild(a);
        }
        return;
      }
      render(data, mapData);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    Array.prototype.forEach.call(document.querySelectorAll('[data-express]'), function (box) {
      var btn = box.querySelector('[data-express-open]');
      if (!btn) return;
      btn.addEventListener('click', function () {
        openExpress(box.getAttribute('data-express'));
      });
    });
  });
})();
