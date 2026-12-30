/* Echox 模块工坊前端逻辑：Monaco 编辑器 + 实时编译预览 + 项目/发布/教程 */
(function () {
  'use strict';

  var $ = function (id) {
    return document.getElementById(id);
  };

  var state = {
    templates: [],
    projects: [],
    key: null,
    meta: null,
    metaUpdatedAt: '',
    source: '',
    dirty: false,
    monaco: null,
    model: null,
    editor: null,
    fallback: null,
    monacoDts: '',
    monacoTried: false,
    compileSeq: 0,
    compileTimer: null,
    suppressChange: false,
    outputs: [],
    theme: 'light',
    lastHtml: '',
    lastErrors: [],
    tutorialLoaded: false,
    tutorialOpen: false,
    confirmResolver: null,
    polling: false,
    lastProjectsJson: '',
  };

  // ---------------- 基础工具 ----------------
  function api(path, options) {
    var opts = options || {};
    var init = { method: opts.method || 'GET', headers: {} };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    }
    return fetch(path, init).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          if (!res.ok && data && data.ok === undefined) {
            throw new Error(data.error || '请求失败（' + res.status + '）');
          }
          if (!res.ok && data && data.ok === false && data.error) {
            throw new Error(data.error);
          }
          return data;
        });
    });
  }

  var toastTimer = null;
  function toast(text, bad) {
    var el = $('toast');
    el.textContent = String(text || '');
    el.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.className = 'toast';
    }, 2400);
  }

  function fmtSize(bytes) {
    var n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
  }

  function fmtTime(d) {
    var t = d instanceof Date ? d : new Date(d || Date.now());
    var p = function (n) {
      return n < 10 ? '0' + n : '' + n;
    };
    return p(t.getHours()) + ':' + p(t.getMinutes()) + ':' + p(t.getSeconds());
  }

  function fmtAgo(iso) {
    if (!iso) return '';
    var t = new Date(iso).getTime();
    if (!t) return '';
    var diff = Date.now() - t;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
    var d = new Date(t);
    return d.getMonth() + 1 + '月' + d.getDate() + '日';
  }

  function setDirty(v) {
    state.dirty = !!v;
    $('dirtyDot').className = 'dirty-dot' + (state.dirty ? ' on' : '');
  }

  function setBadge(text, kind) {
    var el = $('compileBadge');
    el.textContent = text;
    el.className = 'badge' + (kind ? ' ' + kind : '');
  }

  // ---------------- 输出面板 ----------------
  function addOutput(level, text, opts) {
    var o = opts || {};
    state.outputs.push({
      level: level,
      text: String(text == null ? '' : text),
      line: o.line || 0,
      column: o.column || 0,
      pos: !!o.pos,
      at: new Date(),
    });
    if (state.outputs.length > 120) state.outputs = state.outputs.slice(-120);
    renderOutput();
  }

  function renderOutput() {
    var box = $('outputList');
    box.innerHTML = '';
    if (!state.outputs.length) {
      var empty = document.createElement('div');
      empty.className = 'output-empty';
      empty.textContent = '还没有输出。改左边代码会自动编译，语法/类型错误会列在这里（点一下跳到对应行）。';
      box.appendChild(empty);
      return;
    }
    state.outputs.forEach(function (item) {
      var clickable = item.pos && item.line > 0;
      var el = document.createElement(clickable ? 'button' : 'div');
      if (clickable) el.type = 'button';
      el.className = 'output-item ' + item.level + (clickable ? ' clickable' : '');
      var time = document.createElement('span');
      time.className = 'output-time';
      time.textContent = fmtTime(item.at);
      var text = document.createElement('span');
      text.className = 'output-text';
      text.textContent = item.text;
      el.appendChild(time);
      el.appendChild(text);
      if (clickable) {
        var pos = document.createElement('span');
        pos.className = 'output-pos';
        pos.textContent = item.line + ':' + item.column;
        el.appendChild(pos);
        el.addEventListener('click', function () {
          revealLine(item.line, item.column);
        });
      }
      box.appendChild(el);
    });
    box.scrollTop = box.scrollHeight;
  }

  function clearOutput() {
    state.outputs = [];
    renderOutput();
  }

  function clearMarkers() {
    if (state.monaco && state.model) {
      state.monaco.editor.setModelMarkers(state.model, 'echox', []);
    }
  }

  function applyMarkers(errors) {
    if (!state.monaco || !state.model) return;
    var list = (errors || []).map(function (e) {
      var line = Math.max(1, Number(e.line) || 1);
      var col = Math.max(1, Number(e.column) || 1);
      var endLine = Math.max(line, Number(e.endLine) || line);
      var endCol = endLine === line ? Math.max(col + 1, Number(e.endColumn) || col + 1) : Math.max(1, Number(e.endColumn) || 1);
      return {
        severity: state.monaco.MarkerSeverity.Error,
        message: e.message || '错误',
        startLineNumber: line,
        startColumn: col,
        endLineNumber: endLine,
        endColumn: endCol,
      };
    });
    state.monaco.editor.setModelMarkers(state.model, 'echox', list);
  }

  function revealLine(line, column) {
    var l = Math.max(1, Number(line) || 1);
    var c = Math.max(1, Number(column) || 1);
    if (state.editor) {
      state.editor.revealLineInCenter(l);
      state.editor.setPosition({ lineNumber: l, column: c });
      state.editor.focus();
      return;
    }
    if (state.fallback) {
      var lines = state.fallback.value.split('\n');
      var offset = 0;
      for (var i = 0; i < Math.min(l - 1, lines.length); i++) offset += lines[i].length + 1;
      offset += Math.min(c - 1, (lines[l - 1] || '').length);
      state.fallback.focus();
      state.fallback.setSelectionRange(offset, offset);
      var lineHeight = 21;
      state.fallback.scrollTop = Math.max(0, (l - 6) * lineHeight);
    }
  }

  // ---------------- 编辑器 ----------------
  function setEditorValue(text) {
    state.source = text || '';
    if (state.model) {
      state.suppressChange = true;
      try {
        if (state.model.getValue() !== state.source) state.model.setValue(state.source);
      } finally {
        state.suppressChange = false;
      }
    } else if (state.fallback) {
      state.fallback.value = state.source;
    }
  }

  function onSourceChange(value) {
    if (state.suppressChange) return;
    state.source = value;
    setDirty(true);
    scheduleCompile();
  }

  function setupFallbackEditor() {
    if (state.fallback || state.model) return;
    var host = $('editorHost');
    host.innerHTML = '';
    var ta = document.createElement('textarea');
    ta.className = 'fallback-editor';
    ta.spellcheck = false;
    ta.value = state.source || '';
    ta.addEventListener('input', function () {
      onSourceChange(ta.value);
    });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        var s = ta.selectionStart;
        var end = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = s + 2;
        onSourceChange(ta.value);
      }
    });
    host.appendChild(ta);
    state.fallback = ta;
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () {
        resolve();
      };
      s.onerror = function () {
        reject(new Error('无法加载 ' + src));
      };
      document.head.appendChild(s);
    });
  }

  function initMonaco() {
    if (state.monacoTried) return;
    state.monacoTried = true;
    var timeout = setTimeout(function () {
      if (!state.monaco) setupFallbackEditor();
    }, 9000);

    loadScript('/vendor/monaco/vs/loader.js')
      .then(function () {
        if (!window.require || !window.require.config) throw new Error('Monaco loader 不可用');
        // 用 Monaco 默认的 worker 工厂（本地内置 vs/base/worker/workerMain.js + language/typescript/tsWorker.js，不联网）；
        // vs 路径必须是带 origin 的绝对地址，worker 里才解析得出 tsWorker.js
        window.require.config({ paths: { vs: window.location.origin + '/vendor/monaco/vs' } });
        return new Promise(function (resolve, reject) {
          var failed = false;
          window.require(
            ['vs/editor/editor.main'],
            function () {
              resolve(window.monaco);
            },
            function (err) {
              failed = true;
              reject(err || new Error('Monaco 加载失败'));
            },
          );
          setTimeout(function () {
            if (!failed && !window.monaco) reject(new Error('Monaco 加载超时'));
          }, 8000);
        });
      })
      .then(function (monaco) {
        clearTimeout(timeout);
        if (!monaco) throw new Error('Monaco 不可用');
        var tsDefaults = monaco.languages.typescript.typescriptDefaults;
        tsDefaults.setCompilerOptions({
          target: monaco.languages.typescript.ScriptTarget.ES2019,
          module: monaco.languages.typescript.ModuleKind.CommonJS,
          moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
          jsx: monaco.languages.typescript.JsxEmit.React,
          jsxFactory: '__echox.h',
          jsxFragmentFactory: '__echox.Fragment',
          esModuleInterop: true,
          allowNonTsExtensions: true,
          strict: false,
          skipLibCheck: true,
          noEmit: true,
        });
        // 报错行由本地编译服务统一给出（见 applyMarkers），这里只开类型提示/补全
        tsDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: true });
        if (state.monacoDts) {
          tsDefaults.addExtraLib(state.monacoDts, 'file:///node_modules/@echox/plugin/index.d.ts');
        }

        state.monaco = monaco;
        state.model = monaco.editor.createModel(state.source || '', 'typescript', monaco.Uri.parse('file:///main.tsx'));
        state.editor = monaco.editor.create($('editorHost'), {
          model: state.model,
          theme: 'vs',
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 13,
          lineHeight: 21,
          fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, 'PingFang SC', monospace",
          tabSize: 2,
          scrollBeyondLastLine: false,
          renderLineHighlight: 'line',
          padding: { top: 12, bottom: 12 },
          wordWrap: 'on',
          smoothScrolling: true,
        });
        state.model.onDidChangeContent(function () {
          if (state.suppressChange) return;
          onSourceChange(state.model.getValue());
        });
        state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, function () {
          saveProject();
        });
        if (state.lastErrors && state.lastErrors.length) applyMarkers(state.lastErrors);
      })
      .catch(function () {
        clearTimeout(timeout);
        setupFallbackEditor();
      });
  }

  // ---------------- 预览 ----------------
  function instrumentPreview(html, theme) {
    var inject =
      '<script>' +
      '(function(){' +
      'try{window.__ECHOX_THEME__=' +
      JSON.stringify(theme || 'light') +
      ';window.__ECHOX_USER__={"id":10001,"nickname":"预览用户","username":"preview","avatar":"","vip_level":2};}catch(e){}' +
      'function send(type,text){try{parent.postMessage({source:"echox-preview",type:type,text:String(text)},"*");}catch(e){}}' +
      'window.addEventListener("error",function(e){send("error",(e&&e.message?e.message:"脚本错误")+(e&&e.lineno?" · 第 "+e.lineno+" 行":""));});' +
      'window.addEventListener("unhandledrejection",function(e){send("error","未处理的 Promise 错误："+String(e&&e.reason&&(e.reason.message||e.reason)||e.reason));});' +
      'var oe=console.error;console.error=function(){var p=[];for(var i=0;i<arguments.length;i++){var a=arguments[i];p.push(a&&a.stack?a.stack:String(a));}send("error",p.join(" "));try{oe.apply(console,arguments);}catch(e){}};' +
      'var ow=console.warn;console.warn=function(){var p=[];for(var i=0;i<arguments.length;i++)p.push(String(arguments[i]));send("warn",p.join(" "));try{ow.apply(console,arguments);}catch(e){}};' +
      '})();' +
      '<\/script>';
    if (html.indexOf('<head>') >= 0) return html.replace('<head>', '<head>' + inject);
    return inject + html;
  }

  function updatePreview(html) {
    state.lastHtml = html;
    var frame = $('previewFrame');
    frame.srcdoc = instrumentPreview(html, state.theme);
  }

  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== 'echox-preview') return;
    addOutput(d.type === 'warn' ? 'warn' : 'error', String(d.text || ''));
  });

  // ---------------- 编译 ----------------
  function scheduleCompile() {
    clearTimeout(state.compileTimer);
    state.compileTimer = setTimeout(function () {
      compileNow();
    }, 550);
  }

  function compileNow() {
    if (!state.key) return Promise.resolve();
    var seq = ++state.compileSeq;
    setBadge('编译中…', 'busy');
    return api('/api/compile', {
      method: 'POST',
      body: {
        source: state.source,
        title: (state.meta && state.meta.name) || 'Echox 插件',
        libs: (state.meta && Array.isArray(state.meta.libs) && state.meta.libs) || [],
      },
    })
      .then(function (res) {
        if (seq !== state.compileSeq) return;
        var errors = res.errors || [];
        state.lastErrors = errors;
        state.outputs = [];
        applyMarkers(errors);
        if (errors.length) {
          var syntax = errors.some(function (e) {
            return e.kind === 'syntax';
          });
          errors.forEach(function (e) {
            addOutput('error', (e.kind === 'syntax' ? '语法错误：' : '类型错误：') + e.message, {
              pos: true,
              line: e.line,
              column: e.column,
            });
          });
          setBadge((syntax ? '语法错误 ' : '类型问题 ') + errors.length + ' 个', 'err');
          if (res.html) updatePreview(res.html);
        } else {
          updatePreview(res.html);
          addOutput('ok', '编译通过 · ' + fmtSize(res.size) + ' · ' + (res.ms || 0) + ' ms');
          setBadge('编译通过 · ' + fmtSize(res.size), 'ok');
        }
      })
      .catch(function (e) {
        if (seq !== state.compileSeq) return;
        setBadge('编译服务不可用', 'err');
        addOutput('error', '编译请求失败：' + (e && e.message ? e.message : e));
      });
  }

  // ---------------- 项目列表 ----------------
  function renderProjectList() {
    var list = $('projectList');
    list.innerHTML = '';
    $('projectCount').textContent = String(state.projects.length);
    if (!state.projects.length) {
      var em = document.createElement('div');
      em.className = 'project-empty';
      em.textContent = '还没有项目。点右上角「新建项目」，选模板开始写。';
      list.appendChild(em);
      return;
    }
    state.projects.forEach(function (p) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'project-item' + (p.key === state.key ? ' on' : '');
      btn.setAttribute('data-key', p.key);
      var name = document.createElement('div');
      name.className = 'project-name';
      name.textContent = p.name || p.key;
      var meta = document.createElement('div');
      meta.className = 'project-meta';
      meta.textContent = p.key + ' · v' + p.version + (p.updated_at ? ' · ' + fmtAgo(p.updated_at) : '');
      btn.appendChild(name);
      btn.appendChild(meta);
      btn.addEventListener('click', function () {
        selectProject(p.key);
      });
      list.appendChild(btn);
    });
  }

  function refreshProjects() {
    return api('/api/projects')
      .then(function (res) {
        state.projects = res.projects || [];
        state.lastProjectsJson = JSON.stringify(state.projects);
        renderProjectList();
      })
      .catch(function () {
        // 静默
      });
  }

  function setTopButtonsEnabled(on) {
    ['btnInfo', 'btnExport', 'btnPublish', 'btnSave', 'btnReload'].forEach(function (id) {
      $(id).disabled = !on;
    });
  }

  function showEmpty(on) {
    $('emptyState').className = on ? 'empty-state' : 'empty-state hidden';
    $('editorHost').className = on ? 'editor-host hidden' : 'editor-host';
  }

  function clearEditorContent() {
    setEditorValue('');
    clearMarkers();
    clearOutput();
    state.lastHtml = '';
    state.lastErrors = [];
    $('previewFrame').srcdoc = '';
    setBadge('等待选择项目');
  }

  function selectProject(key) {
    if (!key || key === state.key) return;
    if (state.dirty) {
      confirmDialog('切换项目', '当前项目有未保存的修改，切换后会丢失这些修改，确定切换吗？').then(function (ok) {
        if (ok) loadProject(key);
      });
      return;
    }
    loadProject(key);
  }

  function loadProject(key) {
    return api('/api/project?key=' + encodeURIComponent(key))
      .then(function (res) {
        if (!res.ok) throw new Error(res.error || '加载项目失败');
        state.key = key;
        state.meta = res.meta;
        state.metaUpdatedAt = res.meta.updated_at || '';
        state.source = res.source || '';
        setEditorValue(state.source);
        setDirty(false);
        showEmpty(false);
        setTopButtonsEnabled(true);
        clearOutput();
        state.lastErrors = [];
        clearMarkers();
        renderProjectList();
        try {
          localStorage.setItem('echox.studio.lastKey', key);
        } catch (e) {
          // 忽略
        }
        return compileNow();
      })
      .catch(function (e) {
        toast(e && e.message ? e.message : '加载项目失败', true);
      });
  }

  function saveProject() {
    if (!state.key || !state.meta) return Promise.resolve(false);
    return api('/api/project/save', {
      method: 'POST',
      body: { key: state.key, source: state.source, meta: state.meta },
    })
      .then(function (res) {
        if (!res.ok) throw new Error(res.error || '保存失败');
        state.meta = res.meta;
        state.metaUpdatedAt = res.meta.updated_at || '';
        setDirty(false);
        refreshProjects();
        toast('已保存');
        return true;
      })
      .catch(function (e) {
        toast('保存失败：' + (e && e.message ? e.message : e), true);
        return false;
      });
  }

  // ---------------- 对话框 ----------------
  function confirmDialog(title, text) {
    return new Promise(function (resolve) {
      state.confirmResolver = resolve;
      $('confirmTitle').textContent = title || '确认';
      $('confirmText').textContent = text || '';
      var dlg = $('dlgConfirm');
      if (dlg.open) dlg.close();
      dlg.showModal();
    });
  }

  function settleConfirm(value) {
    var dlg = $('dlgConfirm');
    if (dlg.open) dlg.close();
    var r = state.confirmResolver;
    state.confirmResolver = null;
    if (r) r(value);
  }

  function openNewDialog() {
    $('newKey').value = '';
    $('newName').value = '';
    $('newError').textContent = '';
    var sel = $('newTemplate');
    sel.innerHTML = '';
    state.templates.forEach(function (t) {
      var opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.name;
      sel.appendChild(opt);
    });
    updateTemplateDesc();
    $('dlgNew').showModal();
    setTimeout(function () {
      $('newKey').focus();
    }, 30);
  }

  function updateTemplateDesc() {
    var id = $('newTemplate').value;
    var t = state.templates.filter(function (x) {
      return x.id === id;
    })[0];
    $('newTemplateDesc').textContent = t ? t.desc : '';
  }

  function openInfoDialog() {
    if (!state.meta) return;
    var m = state.meta;
    $('infoKey').value = m.key || '';
    $('infoVersion').value = m.version || '1.0.0';
    $('infoName').value = m.name || '';
    $('infoCategory').value = m.category || '工具';
    $('infoIcon').value = m.icon || 'extension-puzzle-outline';
    $('infoColor').value = m.color || '#2563eb';
    $('infoAuthor').value = m.author || 'Echox Lab';
    $('infoSort').value = String(m.sort || 0);
    $('infoSummary').value = m.summary || '';
    $('infoDescription').value = m.description || '';
    $('infoThree').checked = !!(m.libs || []).includes('three');
    $('infoError').textContent = '';
    $('dlgInfo').showModal();
  }

  // ---------------- 导出 / 发布 ----------------
  function triggerDownload(fileName, content) {
    var blob = new Blob([content], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function showErrors(errors, prefix) {
    state.lastErrors = errors || [];
    applyMarkers(state.lastErrors);
    state.outputs = [];
    (errors || []).forEach(function (e) {
      addOutput('error', (prefix || '') + (e.kind === 'syntax' ? '语法错误：' : '类型错误：') + e.message, {
        pos: true,
        line: e.line,
        column: e.column,
      });
    });
  }

  function openExportDialog() {
    if (!state.key) return;
    $('dlgExport').showModal();
  }

  function exportHtml(encrypted) {
    if (!state.key) return;
    var btn = $('btnExport');
    btn.disabled = true;
    api('/api/project/export', {
      method: 'POST',
      body: { key: state.key, source: state.source, meta: state.meta, encrypted: !!encrypted },
    })
      .then(function (res) {
        if (!res.ok) {
          if (res.errors && res.errors.length) showErrors(res.errors);
          throw new Error(res.message || '导出失败');
        }
        state.meta = res.meta || state.meta;
        setDirty(false);
        addOutput('ok', (res.encrypted ? '已加密导出 ' : '已导出 ') + res.path + '（' + fmtSize(res.size) + '），并已开始下载 ' + res.fileName);
        triggerDownload(res.fileName || state.key + '.html', res.html);
        toast(res.encrypted ? '已加密导出 ' + res.fileName + '（Echox APP 登录后首次联网验证即可离线运行）' : '已导出 ' + res.fileName);
        refreshProjects();
      })
      .catch(function (e) {
        toast(e && e.message ? e.message : '导出失败', true);
      })
      .then(function () {
        btn.disabled = false;
      });
  }

  function publishProject() {
    if (!state.key || !state.meta) return;
    if (state.dirty) {
      // 发布前先保存提交的最新源码，避免漏掉刚改的内容
    }
    confirmDialog(
      '发布到插件商店',
      '将「' + state.meta.name + '」v' + state.meta.version + ' 编译后写入插件表并上架（status=1）。APP 插件商店刷新后就能看到并下载。',
    ).then(function (ok) {
      if (!ok) return;
      var btn = $('btnPublish');
      btn.disabled = true;
      btn.textContent = '发布中…';
      api('/api/project/publish', {
        method: 'POST',
        body: { key: state.key, source: state.source, meta: state.meta },
      })
        .then(function (res) {
          if (!res.ok) {
            if (res.errors && res.errors.length) showErrors(res.errors);
            throw new Error(res.message || '发布失败');
          }
          state.meta = res.meta || state.meta;
          state.metaUpdatedAt = state.meta.updated_at || '';
          setDirty(false);
          addOutput('ok', '已发布：' + res.message + ' · ' + fmtSize(res.size));
          toast(res.message || '已发布');
          refreshProjects();
        })
        .catch(function (e) {
          toast(e && e.message ? e.message : '发布失败', true);
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = '发布到插件商店';
        });
    });
  }

  function deleteProject() {
    if (!state.key || !state.meta) return;
    var key = state.key;
    var name = state.meta.name;
    $('dlgInfo').close();
    confirmDialog(
      '删除项目',
      '确定删除项目「' + name + '」吗？会删掉 plugin-studio/projects/' + key + '/ 和 dist 下的编译产物（不会下架已发布到商店的插件）。',
    ).then(function (ok) {
      if (!ok) return;
      api('/api/project/delete', { method: 'POST', body: { key: key } })
        .then(function (res) {
          if (!res.ok) throw new Error(res.error || '删除失败');
          state.key = null;
          state.meta = null;
          state.metaUpdatedAt = '';
          state.source = '';
          showEmpty(true);
          setTopButtonsEnabled(false);
          clearEditorContent();
          renderProjectList();
          refreshProjects().then(function () {
            if (state.projects.length) {
              var next = state.projects[0].key;
              // 不自动打开，保持空态，等用户自己点
              renderProjectList();
              void next;
            }
          });
          toast('已删除项目 ' + key);
        })
        .catch(function (e) {
          toast(e && e.message ? e.message : '删除失败', true);
        });
    });
  }

  // ---------------- 教程 ----------------
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function inlineMd(text) {
    var s = escapeHtml(text);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    return s;
  }

  function mdToHtml(md) {
    var lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    var out = [];
    var i = 0;
    function isTableSep(line) {
      return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
    }
    function splitRow(line) {
      var t = line.trim();
      if (t.charAt(0) === '|') t = t.slice(1);
      if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
      return t.split('|').map(function (c) {
        return c.trim();
      });
    }
    while (i < lines.length) {
      var line = lines[i];
      if (/^\s*```/.test(line)) {
        var buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        out.push('<pre><code>' + escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (/^\s*$/.test(line)) {
        i++;
        continue;
      }
      var h = /^(#{1,4})\s+(.*)$/.exec(line);
      if (h) {
        var lv = h[1].length;
        out.push('<h' + lv + '>' + inlineMd(h[2].trim()) + '</h' + lv + '>');
        i++;
        continue;
      }
      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
        out.push('<hr>');
        i++;
        continue;
      }
      if (/^\s*&gt;\s?/.test(line) || /^\s*>\s?/.test(line)) {
        var qb = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          qb.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push('<blockquote>' + inlineMd(qb.join(' ')) + '</blockquote>');
        continue;
      }
      // 表格
      if (line.indexOf('|') >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        var head = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf('|') >= 0 && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var t = '<table><thead><tr>';
        head.forEach(function (c) {
          t += '<th>' + inlineMd(c) + '</th>';
        });
        t += '</tr></thead><tbody>';
        rows.forEach(function (r) {
          t += '<tr>';
          head.forEach(function (_, idx) {
            t += '<td>' + inlineMd(r[idx] || '') + '</td>';
          });
          t += '</tr>';
        });
        t += '</tbody></table>';
        out.push(t);
        continue;
      }
      // 无序列表
      if (/^\s*[-*]\s+/.test(line)) {
        var ul = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          ul.push('<li>' + inlineMd(lines[i].replace(/^\s*[-*]\s+/, '')) + '</li>');
          i++;
        }
        out.push('<ul>' + ul.join('') + '</ul>');
        continue;
      }
      // 有序列表
      if (/^\s*\d+\.\s+/.test(line)) {
        var ol = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          ol.push('<li>' + inlineMd(lines[i].replace(/^\s*\d+\.\s+/, '')) + '</li>');
          i++;
        }
        out.push('<ol>' + ol.join('') + '</ol>');
        continue;
      }
      // 段落（合并到空行或块级起始为止）
      var para = [line.trim()];
      i++;
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !/^(#{1,4})\s+/.test(lines[i]) &&
        !/^\s*```/.test(lines[i]) &&
        !/^\s*[-*]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !(lines[i].indexOf('|') >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        para.push(lines[i].trim());
        i++;
      }
      out.push('<p>' + inlineMd(para.join(' ')) + '</p>');
    }
    return out.join('\n');
  }

  function toggleTutorial(force) {
    var pane = $('tutorialPane');
    state.tutorialOpen = typeof force === 'boolean' ? force : !state.tutorialOpen;
    pane.className = state.tutorialOpen ? 'tutorial-pane' : 'tutorial-pane hidden';
    if (!state.tutorialOpen) return;
    if (state.tutorialLoaded) return;
    $('tutorialBody').innerHTML = '<p>正在加载教程…</p>';
    api('/api/tutorial')
      .then(function (res) {
        state.tutorialLoaded = true;
        $('tutorialBody').innerHTML = mdToHtml(res.markdown || '');
      })
      .catch(function (e) {
        $('tutorialBody').innerHTML = '<p>加载教程失败：' + escapeHtml(e && e.message ? e.message : e) + '</p>';
      });
  }

  // ---------------- 轮询外部修改（MCP 等外部工具改了文件会自动同步） ----------------
  function pollOnce() {
    if (state.polling) return;
    state.polling = true;
    var jobs = [];
    if (state.key) {
      jobs.push(
        api('/api/project?key=' + encodeURIComponent(state.key))
          .then(function (res) {
            if (!res || !res.ok || state.key !== res.meta.key) return;
            var changed = res.meta.updated_at !== state.metaUpdatedAt || res.source !== state.source;
            if (!changed) return;
            if (state.dirty) return;
            state.meta = res.meta;
            state.metaUpdatedAt = res.meta.updated_at || '';
            setEditorValue(res.source || '');
            compileNow();
            toast('已同步外部修改');
          })
          .catch(function () {}),
      );
    }
    jobs.push(
      api('/api/projects')
        .then(function (res) {
          var list = res.projects || [];
          var json = JSON.stringify(list);
          if (json === state.lastProjectsJson) return;
          state.projects = list;
          state.lastProjectsJson = json;
          renderProjectList();
          // 当前项目被删掉了
          if (state.key && !list.some(function (p) {
            return p.key === state.key;
          })) {
            state.key = null;
            state.meta = null;
            state.metaUpdatedAt = '';
            showEmpty(true);
            setTopButtonsEnabled(false);
            clearEditorContent();
            toast('当前项目已被外部删除');
          }
        })
        .catch(function () {}),
    );
    Promise.all(jobs).then(function () {
      state.polling = false;
    });
  }

  // ---------------- 事件绑定 ----------------
  function bindEvents() {
    $('btnNew').addEventListener('click', openNewDialog);
    $('btnEmptyNew').addEventListener('click', openNewDialog);
    $('btnNewCancel').addEventListener('click', function () {
      $('dlgNew').close();
    });
    $('btnInfo').addEventListener('click', openInfoDialog);
    $('btnInfoCancel').addEventListener('click', function () {
      $('dlgInfo').close();
    });
    $('btnDeleteProject').addEventListener('click', deleteProject);
    $('btnSave').addEventListener('click', saveProject);
    $('btnReload').addEventListener('click', function () {
      compileNow();
    });
    $('btnExport').addEventListener('click', openExportDialog);
    $('btnExportPlain').addEventListener('click', function () {
      $('dlgExport').close();
      exportHtml(false);
    });
    $('btnExportEnc').addEventListener('click', function () {
      $('dlgExport').close();
      exportHtml(true);
    });
    $('btnExportCancel').addEventListener('click', function () {
      $('dlgExport').close();
    });
    $('dlgExport').addEventListener('cancel', function () {
      $('dlgExport').close();
    });
    $('btnPublish').addEventListener('click', publishProject);
    $('btnRefreshPreview').addEventListener('click', function () {
      if (state.lastHtml) updatePreview(state.lastHtml);
    });
    $('btnClearOutput').addEventListener('click', clearOutput);
    $('btnTutorial').addEventListener('click', function () {
      toggleTutorial();
    });
    $('btnCloseTutorial').addEventListener('click', function () {
      toggleTutorial(false);
    });
    $('btnThemeLight').addEventListener('click', function () {
      setPreviewTheme('light');
    });
    $('btnThemeDark').addEventListener('click', function () {
      setPreviewTheme('dark');
    });
    $('btnConfirmNo').addEventListener('click', function () {
      settleConfirm(false);
    });
    $('btnConfirmYes').addEventListener('click', function () {
      settleConfirm(true);
    });
    $('dlgConfirm').addEventListener('cancel', function (e) {
      e.preventDefault();
      settleConfirm(false);
    });
    $('dlgNew').addEventListener('cancel', function () {
      $('dlgNew').close();
    });
    $('dlgInfo').addEventListener('cancel', function () {
      $('dlgInfo').close();
    });

    $('newKey').addEventListener('input', function () {
      var v = $('newKey').value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (v !== $('newKey').value) $('newKey').value = v;
    });
    $('newTemplate').addEventListener('change', updateTemplateDesc);

    $('newForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var key = $('newKey').value.trim();
      var name = $('newName').value.trim();
      var template = $('newTemplate').value || 'starter';
      if (!/^[a-z0-9_-]{2,40}$/.test(key)) {
        $('newError').textContent = '项目标识只能用小写字母、数字、下划线、短横线（2-40 位）';
        return;
      }
      $('newError').textContent = '';
      api('/api/project/new', { method: 'POST', body: { key: key, name: name, template: template } })
        .then(function (res) {
          if (!res.ok) throw new Error(res.error || '创建失败');
          $('dlgNew').close();
          return refreshProjects().then(function () {
            return loadProject(key);
          });
        })
        .then(function () {
          toast('项目已创建：' + key);
        })
        .catch(function (err) {
          $('newError').textContent = err && err.message ? err.message : '创建失败';
        });
    });

    $('infoForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!state.key) return;
      var meta = {
        key: state.key,
        name: $('infoName').value.trim(),
        version: $('infoVersion').value.trim(),
        category: $('infoCategory').value.trim(),
        icon: $('infoIcon').value.trim(),
        color: $('infoColor').value.trim(),
        author: $('infoAuthor').value.trim(),
        sort: parseInt($('infoSort').value, 10) || 0,
        summary: $('infoSummary').value.trim(),
        description: $('infoDescription').value.trim(),
        libs: $('infoThree').checked ? ['three'] : [],
      };
      if (!meta.name) {
        $('infoError').textContent = '名称不能为空';
        return;
      }
      if (!/^\d+(\.\d+){0,3}$/.test(meta.version)) {
        $('infoError').textContent = '版本号请用数字和点，例如 1.0.0';
        return;
      }
      if (!/^#[0-9a-fA-F]{6}$/.test(meta.color)) {
        $('infoError').textContent = '主题色请用 #RRGGBB，例如 #2563eb';
        return;
      }
      $('infoError').textContent = '';
      api('/api/project/save', { method: 'POST', body: { key: state.key, source: state.source, meta: meta } })
        .then(function (res) {
          if (!res.ok) throw new Error(res.error || '保存失败');
          state.meta = res.meta;
          state.metaUpdatedAt = res.meta.updated_at || '';
          setDirty(false);
          $('dlgInfo').close();
          toast('插件信息已保存');
          refreshProjects();
          compileNow();
        })
        .catch(function (err) {
          $('infoError').textContent = err && err.message ? err.message : '保存失败';
        });
    });

    window.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        saveProject();
      }
    });

    window.addEventListener('beforeunload', function (e) {
      if (state.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  function setPreviewTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    $('btnThemeLight').className = 'seg-btn' + (state.theme === 'light' ? ' on' : '');
    $('btnThemeDark').className = 'seg-btn' + (state.theme === 'dark' ? ' on' : '');
    if (state.lastHtml) updatePreview(state.lastHtml);
  }

  // ---------------- 启动 ----------------
  function boot() {
    bindEvents();
    setTopButtonsEnabled(false);
    showEmpty(true);
    setBadge('准备中');

    api('/api/bootstrap')
      .then(function (res) {
        state.templates = res.templates || [];
        state.monacoDts = res.monacoDts || '';
        initMonaco();
        return refreshProjects();
      })
      .then(function () {
        var last = '';
        try {
          last = localStorage.getItem('echox.studio.lastKey') || '';
        } catch (e) {
          last = '';
        }
        var exists = state.projects.some(function (p) {
          return p.key === last;
        });
        if (exists) return loadProject(last);
        if (state.projects.length) return loadProject(state.projects[0].key);
        showEmpty(true);
        setTopButtonsEnabled(false);
        return null;
      })
      .catch(function (e) {
        setBadge('服务未连接', 'err');
        addOutput('error', '无法连接本地服务：' + (e && e.message ? e.message : e));
        toast('无法连接本地服务，请确认 server.mjs 已启动', true);
      });

    setInterval(pollOnce, 2500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
