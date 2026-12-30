/* Echox 插件轻量运行时（零依赖，约 10KB）：h / Fragment / useState / useEffect / useRef / useMemo + 极简 diff + 宿主桥接 window.echox
 * 由 scripts/build-plugin.mjs 内联进每个编译后的 TSX 插件 HTML 里，APP 端 WebView 直接运行。 */
(function () {
  'use strict';
  if (window.__echox) return;

  // ---------- 宿主桥接（基础能力：toast / copy / close / setTitle / getUser） ----------
  function post(msg) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
        return true;
      }
    } catch (e) {}
    return false;
  }
  function previewToast(text) {
    // 在浏览器里直接打开预览时的本地提示（APP 内由宿主 toast 显示）
    try {
      var el = document.getElementById('__echox_toast');
      if (!el) {
        el = document.createElement('div');
        el.id = '__echox_toast';
        el.style.cssText =
          'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:80%;padding:10px 16px;border-radius:12px;background:rgba(17,24,39,.9);color:#fff;font:600 13px/1.5 -apple-system,PingFang SC,sans-serif;z-index:2147483647;opacity:0;transition:opacity .18s ease;pointer-events:none;text-align:center;white-space:pre-wrap;';
        document.body.appendChild(el);
      }
      el.textContent = String(text);
      el.style.opacity = '1';
      clearTimeout(previewToast._t);
      previewToast._t = setTimeout(function () {
        el.style.opacity = '0';
      }, 1800);
    } catch (e) {}
  }
  var bridge = {
    toast: function (text) {
      var msg = String(text == null ? '' : text);
      if (!post({ type: 'toast', text: msg })) {
        previewToast(msg);
        return;
      }
      // APP 宿主会负责弹 toast，这里不再重复显示
    },
    copy: function (text) {
      var s = String(text == null ? '' : text);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).catch(function () {});
      } catch (e) {}
      if (!post({ type: 'copy', text: s })) previewToast('已复制');
    },
    getUser: function () {
      var u = window.__ECHOX_USER__ || null;
      return u && typeof u === 'object' ? u : null;
    },
    getTheme: function () {
      return (window.__ECHOX_THEME__ && typeof window.__ECHOX_THEME__ === 'string' && window.__ECHOX_THEME__) || 'light';
    },
    close: function () {
      if (!post({ type: 'close' })) previewToast('（APP 内会关闭当前插件）');
    },
    setTitle: function (title) {
      var t = String(title == null ? '' : title);
      if (!post({ type: 'setTitle', title: t })) {
        try {
          document.title = t;
        } catch (e) {}
      }
    },
  };
  // ---------- 一键授权（APP 宿主弹确认，WebView 回调 __echoxAuthResolve） ----------
  var pendingAuth = {};
  window.__echoxAuthResolve = function (id, res) {
    var fn = pendingAuth[id];
    if (!fn) return;
    delete pendingAuth[id];
    try { fn(res && typeof res === 'object' ? res : { ok: false, error: 'bad_response' }); } catch (e) {}
  };
  bridge.authorize = function (opts) {
    return new Promise(function (resolve) {
      var id = 'auth_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
      var msg = { type: 'auth', requestId: id };
      if (opts && typeof opts.reason === 'string' && opts.reason) msg.reason = opts.reason.slice(0, 80);
      if (post(msg)) {
        pendingAuth[id] = resolve;
        setTimeout(function () {
          if (pendingAuth[id]) {
            delete pendingAuth[id];
            resolve({ ok: false, error: 'timeout', message: '授权超时，请重试' });
          }
        }, 120000);
        return;
      }
      // 浏览器直接预览（非 APP 宿主）：模拟一键授权成功
      var u = window.__ECHOX_USER__ || { id: 10001, nickname: '预览用户', username: 'preview', avatar: '', vip_level: 2 };
      setTimeout(function () { resolve({ ok: true, user: u, preview: true }); }, 260);
    });
  };
  window.echox = bridge;

  // ---------- 虚拟 DOM ----------
  var FRAGMENT = '__fragment__';
  var HTML_ATTRS = { className: 'class', htmlFor: 'for' };
  function h(type, props) {
    var p = props || {};
    var key = p.key != null ? String(p.key) : null;
    var children = [];
    for (var i = 2; i < arguments.length; i++) pushChildren(children, arguments[i]);
    var props2 = {};
    for (var k in p) {
      if (k === 'children' || k === 'key') continue;
      props2[k] = p[k];
    }
    return { t: 'v', type: type, props: props2, children: children, key: key };
  }
  function Fragment(props) {
    return h(FRAGMENT, null, props && props.children);
  }
  function pushChildren(out, c) {
    if (c == null || c === false || c === true) return;
    if (Array.isArray(c)) {
      for (var i = 0; i < c.length; i++) pushChildren(out, c[i]);
      return;
    }
    if (typeof c === 'object' && c.t === 'v') {
      out.push(c);
      return;
    }
    out.push({ t: 'text', text: String(c), key: null });
  }
  function textVNode(text) {
    return { t: 'text', text: String(text == null ? '' : text), key: null };
  }
  function toSingleVNode(v) {
    // 组件返回值归一：数组 / null / 文本 → 用 display:contents 的 span 包一层，保证 diff 只处理单根
    if (v == null || v === false || v === true) return h('span', { style: { display: 'contents' } });
    if (Array.isArray(v)) return h('span', { style: { display: 'contents' } }, v);
    if (typeof v === 'object' && v.t === 'v') return v;
    return textVNode(v);
  }

  // ---------- Hooks ----------
  var currentInst = null;
  var pendingEffects = [];
  function useState(init) {
    var inst = currentInst;
    if (!inst) return [typeof init === 'function' ? init() : init, function () {}];
    var i = inst.hookIndex++;
    if (i >= inst.hooks.length) inst.hooks[i] = typeof init === 'function' ? init() : init;
    var set = function (value) {
      var next = typeof value === 'function' ? value(inst.hooks[i]) : value;
      if (Object.is(next, inst.hooks[i])) return;
      inst.hooks[i] = next;
      schedule();
    };
    return [inst.hooks[i], set];
  }
  function useEffect(fn, deps) {
    var inst = currentInst;
    if (!inst) return;
    var i = inst.hookIndex++;
    var slot = inst.hooks[i];
    var changed = !slot || !deps || !slot.deps || deps.length !== slot.deps.length || deps.some(function (d, k) { return !Object.is(d, slot.deps[k]); });
    if (changed) {
      if (!slot) {
        slot = { deps: undefined, cleanup: null, fn: null };
        inst.hooks[i] = slot;
      }
      slot.deps = deps;
      slot.fn = fn;
      if (pendingEffects.indexOf(slot) < 0) pendingEffects.push(slot);
    }
  }
  function useRef(init) {
    var inst = currentInst;
    if (!inst) return { current: init };
    var i = inst.hookIndex++;
    if (i >= inst.hooks.length) inst.hooks[i] = { current: init };
    return inst.hooks[i];
  }
  function useMemo(fn, deps) {
    var inst = currentInst;
    if (!inst) return fn();
    var i = inst.hookIndex++;
    var slot = inst.hooks[i];
    var changed = !slot || !deps || !slot.deps || deps.length !== slot.deps.length || deps.some(function (d, k) { return !Object.is(d, slot.deps[k]); });
    if (changed) {
      slot = { value: fn(), deps: deps };
      inst.hooks[i] = slot;
    }
    return slot.value;
  }
  function flushEffects() {
    var list = pendingEffects.slice();
    pendingEffects.length = 0;
    for (var i = 0; i < list.length; i++) {
      var slot = list[i];
      if (!slot.fn) continue;
      try {
        if (typeof slot.cleanup === 'function') slot.cleanup();
        var ret = slot.fn();
        slot.cleanup = typeof ret === 'function' ? ret : null;
      } catch (e) {
        console.error('[echox plugin effect]', e);
      }
      slot.fn = null;
    }
  }

  // ---------- DOM 属性 ----------
  var UNITLESS = { opacity: 1, zIndex: 1, fontWeight: 1, lineHeight: 1, flex: 1, flexGrow: 1, flexShrink: 1, order: 1, gridRow: 1, gridColumn: 1, animationIterationCount: 1 };
  function setStyle(dom, value) {
    if (typeof value === 'string') {
      dom.style.cssText = value;
      return;
    }
    dom.style.cssText = '';
    if (!value || typeof value !== 'object') return;
    for (var k in value) {
      var v = value[k];
      if (v == null) continue;
      if (typeof v === 'number' && !UNITLESS[k] && k !== 'lineHeight') {
        dom.style[k] = v + 'px';
      } else {
        try { dom.style[k] = String(v); } catch (e) {}
      }
    }
  }
  function setEvent(dom, name, fn) {
    if (!dom.__echoxEv) dom.__echoxEv = {};
    if (!dom.__echoxEv[name]) {
      dom.__echoxEv[name] = true;
      dom.addEventListener(name, function (ev) {
        var cur = dom.__echoxHandlers && dom.__echoxHandlers[name];
        if (typeof cur === 'function') cur(ev);
      });
    }
    if (!dom.__echoxHandlers) dom.__echoxHandlers = {};
    dom.__echoxHandlers[name] = typeof fn === 'function' ? fn : null;
  }
  function setProp(dom, key, value) {
    if (key === 'children' || key === 'key' || key === 'ref') return;
    if (key === 'style') {
      setStyle(dom, value);
      return;
    }
    if (key.length > 2 && key[0] === 'o' && key[1] === 'n' && key[2] >= 'A' && key[2] <= 'Z') {
      setEvent(dom, key.slice(2).toLowerCase(), value);
      return;
    }
    var attr = HTML_ATTRS[key] || key;
    if (key === 'value') {
      try { if (dom.value !== String(value == null ? '' : value)) dom.value = String(value == null ? '' : value); } catch (e) {}
      return;
    }
    if (key === 'checked' || key === 'disabled' || key === 'selected' || key === 'readOnly' || key === 'autofocus' || key === 'autofocus') {
      try { dom[key === 'readOnly' ? 'readOnly' : key] = !!value; } catch (e) {}
      if (value) dom.setAttribute(attr, ''); else dom.removeAttribute(attr);
      return;
    }
    if (value == null || value === false) {
      try { dom.removeAttribute(attr); } catch (e) {}
      try { if (attr in dom) dom[attr] = ''; } catch (e) {}
      return;
    }
    if (value === true) {
      try { dom.setAttribute(attr, ''); } catch (e) {}
      return;
    }
    try { dom.setAttribute(attr, String(value)); } catch (e) {}
  }
  function updateProps(dom, oldProps, newProps) {
    oldProps = oldProps || {};
    newProps = newProps || {};
    for (var k in oldProps) {
      if (k === 'children' || k === 'key') continue;
      if (!(k in newProps)) {
        if (k === 'style') {
          dom.style.cssText = '';
        } else if (k.length > 2 && k[0] === 'o' && k[1] === 'n' && k[2] >= 'A' && k[2] <= 'Z') {
          if (dom.__echoxHandlers) dom.__echoxHandlers[k.slice(2).toLowerCase()] = null;
        } else {
          try { dom.removeAttribute(HTML_ATTRS[k] || k); } catch (e) {}
        }
      }
    }
    for (var key in newProps) {
      if (key === 'children' || key === 'key') continue;
      if (oldProps[key] !== newProps[key]) setProp(dom, key, newProps[key]);
    }
  }

  // ---------- 挂载 / 对比 ----------
  function sameVNode(a, b) {
    if (!a || !b) return false;
    if (a.t !== b.t) return false;
    if (a.t === 'text') return true;
    return a.type === b.type && a.key === b.key;
  }
  function createDom(vnode) {
    if (vnode.t === 'text') {
      var tn = document.createTextNode(vnode.text);
      vnode._dom = tn;
      return tn;
    }
    if (typeof vnode.type === 'function') {
      if (vnode.type === Fragment) {
        var wrap = h('span', { style: { display: 'contents' } }, vnode.children);
        var wd = createDom(wrap);
        vnode._dom = wd;
        vnode._child = wrap;
        return wd;
      }
      var inst = { hooks: [], hookIndex: 0, props: vnode.props };
      var prevInst = currentInst;
      currentInst = inst;
      var out;
      try {
        out = toSingleVNode(vnode.type(vnode.props));
      } finally {
        currentInst = prevInst;
      }
      var dom = createDom(out);
      vnode._inst = inst;
      vnode._child = out;
      vnode._dom = dom;
      return dom;
    }
    var tag = vnode.type === FRAGMENT ? 'span' : String(vnode.type);
    var el = document.createElement(tag);
    if (vnode.type === FRAGMENT) {
      el.style.display = 'contents';
    }
    vnode._dom = el;
    var props = vnode.props || {};
    for (var k in props) setProp(el, k, props[k]);
    var kids = vnode.children || [];
    for (var i = 0; i < kids.length; i++) {
      var c = createDom(kids[i]);
      el.appendChild(c);
    }
    return el;
  }
  function patchNode(prev, next, dom) {
    if (!prev) {
      var created = createDom(next);
      if (dom && dom.parentNode) dom.parentNode.replaceChild(created, dom);
      return created;
    }
    if (!sameVNode(prev, next)) {
      var fresh = createDom(next);
      if (dom && dom.parentNode) dom.parentNode.replaceChild(fresh, dom);
      return fresh;
    }
    if (next.t === 'text') {
      if (prev.text !== next.text) dom.nodeValue = next.text;
      next._dom = dom;
      return dom;
    }
    if (typeof next.type === 'function') {
      if (next.type === Fragment) {
        return patchNode(prev._child, h('span', { style: { display: 'contents' } }, next.children), dom);
      }
      var inst = prev._inst;
      inst.props = next.props;
      inst.hookIndex = 0;
      var prevInst = currentInst;
      currentInst = inst;
      var out;
      try {
        out = toSingleVNode(next.type(next.props));
      } finally {
        currentInst = prevInst;
      }
      var newDom = patchNode(prev._child, out, dom);
      next._inst = inst;
      next._child = out;
      next._dom = newDom;
      return newDom;
    }
    // 普通元素
    if (dom.nodeType !== 1) {
      var el = createDom(next);
      dom.parentNode.replaceChild(el, dom);
      return el;
    }
    updateProps(dom, prev.props, next.props);
    patchChildren(dom, prev.children || [], next.children || []);
    next._dom = dom;
    return dom;
  }
  function patchChildren(container, prevList, nextList) {
    var prevByKey = {};
    for (var i = 0; i < prevList.length; i++) {
      var pv = prevList[i];
      if (pv.key != null) prevByKey[pv.key] = pv;
      if (pv.type === Fragment) pv.key = pv.key || null;
    }
    var used = new Set();
    var newNodes = [];
    for (var n = 0; n < nextList.length; n++) {
      var nv = nextList[n];
      var pPrev = null;
      if (nv.key != null) {
        pPrev = prevByKey[nv.key] || null;
      } else if (n < prevList.length) {
        var cand = prevList[n];
        if (cand.key == null) pPrev = cand;
      }
      if (pPrev) used.add(pPrev);
      var prevDom = pPrev ? pPrev._dom : null;
      var node;
      if (pPrev && sameVNode(pPrev, nv)) {
        node = patchNode(pPrev, nv, prevDom);
      } else {
        node = createDom(nv);
      }
      newNodes.push(node);
    }
    // 重新排序 & 移除旧节点
    for (var j = 0; j < prevList.length; j++) {
      var oldV = prevList[j];
      if (!used.has(oldV)) {
        var od = oldV._dom;
        if (od && od.parentNode === container) container.removeChild(od);
      }
    }
    var cursor = container.firstChild;
    for (var k = 0; k < newNodes.length; k++) {
      var node2 = newNodes[k];
      if (node2 === cursor) {
        cursor = cursor.nextSibling;
      } else {
        container.insertBefore(node2, cursor || null);
      }
    }
    // 注意：不再清掉尾部的「非 vdom 节点」——插件可以往容器里放 canvas 等命令式 DOM（Three.js 等），
    // 重渲染时这些节点必须保留；真正的旧节点已经在上面按 prevList 逐个移除了。
  }

  // ---------- 调度 ----------
  var rootContainer = null;
  var rootVNode = null;
  var scheduled = false;
  function Root() {
    var def = Root._def;
    return def && typeof def.render === 'function' ? def.render() : '';
  }
  function rerender() {
    if (!rootContainer || !rootVNode) return;
    var nextRoot = { t: 'v', type: Root, props: {}, children: [], key: null };
    var prevInst = currentInst;
    // 注意：patchNode 返回 DOM 节点，根 vnode 要换成新的 nextRoot（带 _dom 引用）而不是把 DOM 当 vnode 存
    patchNode(rootVNode, nextRoot, rootVNode._dom);
    currentInst = prevInst;
    rootVNode = nextRoot;
    flushEffects();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    Promise.resolve().then(function () {
      scheduled = false;
      try {
        rerender();
      } catch (err) {
        console.error('[echox plugin render]', err && (err.stack || err.message || err));
      }
    });
  }

  function defineModule(def) {
    if (typeof def === 'function') def = { render: def };
    return def || { render: function () { return ''; } };
  }
  function mount(def, selector) {
    var container = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!container) container = document.getElementById('app') || document.body;
    container.innerHTML = '';
    Root._def = def;
    if (def && def.css) {
      var style = document.createElement('style');
      style.textContent = String(def.css);
      document.head.appendChild(style);
    }
    if (typeof window !== 'undefined') {
      window.__echoxModuleName = (def && def.name) || document.title || '';
    }
    rootContainer = container;
    var root = { t: 'v', type: Root, props: {}, children: [], key: null };
    var prevInst = currentInst;
    var dom = createDom(root);
    currentInst = prevInst;
    rootVNode = root;
    container.appendChild(dom);
    flushEffects();
    try {
      if (document && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('echox:ready'));
    } catch (e) {}
  }

  window.__echox = {
    h: h,
    Fragment: Fragment,
    useState: useState,
    useEffect: useEffect,
    useRef: useRef,
    useMemo: useMemo,
    defineModule: defineModule,
    mount: mount,
    createModule: defineModule,
  };
})();
