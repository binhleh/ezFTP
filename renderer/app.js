(() => {
  'use strict';
  const api = window.api;
  const SEP = api.sep;
  const $ = (s, r = document) => r.querySelector(s);

  document.body.classList.add(api.platform === 'darwin' ? 'mac' : api.platform === 'win32' ? 'win' : 'linux');

  // ───────────────────────── Tiện ích DOM ─────────────────────────
  // Tên file từ server là dữ liệu không tin cậy → luôn dùng textContent, không dùng innerHTML với dữ liệu.
  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(kid));
    return e;
  }

  const ICONS = {
    folder: '<path d="M2 4.5h4l1.5 1.5H14v6.5H2z"/>',
    file: '<path d="M4 2h5l3 3v9H4z"/>',
    monitor: '<rect x="2" y="3" width="12" height="8" rx="1"/><path d="M5 14h6"/>',
    server: '<rect x="2" y="2.5" width="12" height="4.5" rx="1"/><rect x="2" y="9" width="12" height="4.5" rx="1"/>',
    up: '<path d="M8 13V4M4.5 7.5 8 4l3.5 3.5"/>',
    down: '<path d="M8 3v9M4.5 8.5 8 12l3.5-3.5"/>',
    folderPlus: '<path d="M2 4.5h4l1.5 1.5H14v6.5H2zM8 7.5v3.5M6.25 9.25h3.5"/>',
    refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5V5h-2.5"/>',
    eye: '<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/>',
    pencil: '<path d="M10.5 3.5l2 2L5 13H3v-2z"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    check: '<path d="m3.5 8.5 3 3 6-7"/>',
    arrowUp: '<path d="M8 13V3M4 7l4-4 4 4"/>',
    panel: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M6 3v10"/>',
  };
  function icon(name, cls) {
    const t = document.createElement('template');
    t.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${ICONS[name]}</svg>`;
    return t.content.firstChild;
  }
  function iconBtn(name, label, onclick) {
    const b = el('button', { class: 'icon-btn', title: label, 'aria-label': label, onclick });
    b.append(icon(name));
    return b;
  }

  function cleanErr(e) {
    return String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  }

  // ───────────────────────── Định dạng ─────────────────────────
  function fmtSize(n) {
    if (n == null) return '—';
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return n.toFixed(n < 10 ? 1 : 0).replace('.', ',') + ' ' + u[i];
  }
  function fmtDate(ms) {
    if (!ms) return '—';
    const d = new Date(ms);
    if (d.toDateString() === new Date().toDateString()) {
      return 'Hôm nay, ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString('vi-VN');
  }
  function kindOf(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (/^(php|py|rb|sh|sql|pl)$/.test(ext)) return 'k-script';
    if (/^(css|scss|js|mjs|ts|jsx|tsx|json|html|htm|xml|vue)$/.test(ext)) return 'k-web';
    if (/^(png|jpe?g|gif|webp|svg|ico|avif|bmp)$/.test(ext)) return 'k-img';
    if (/^(zip|rar|7z|gz|tar|tgz|bz2)$/.test(ext)) return 'k-zip';
    return '';
  }
  const hueOf = (s) => {
    let h = 0;
    for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h % 360;
  };

  // ───────────────────────── Đường dẫn ─────────────────────────
  const pjoin = (dir, name) => (dir.endsWith('/') ? dir + name : dir + '/' + name);
  const pparent = (dir) => {
    const t = dir.replace(/\/+$/, '');
    const i = t.lastIndexOf('/');
    return i <= 0 ? '/' : t.slice(0, i);
  };
  const ljoin = (dir, name) => (dir.endsWith(SEP) ? dir + name : dir + SEP + name);

  // ───────────────────────── Trạng thái ─────────────────────────
  const newPane = (side) => ({
    side, dir: '', parent: null, items: [], sel: new Set(), anchor: null,
    sortKey: 'name', sortDir: 1, loading: false, error: null, req: 0, filter: '',
  });
  const state = {
    sites: [],
    siteId: null,
    connected: false,
    connecting: false,
    showHidden: false,
    local: newPane('local'),
    remote: newPane('remote'),
    jobs: [],
    paused: false,
    stripOpen: false,
    temp: null,
    active: 'local',
    home: '',
  };
  const panes = { local: state.local, remote: state.remote };

  // ───────────────────────── Thông báo / hộp thoại ─────────────────────────
  function toast(msg, type) {
    const t = el('div', { class: 'toast' + (type === 'err' ? ' err' : ''), role: 'status', text: msg });
    $('#toasts').append(t);
    setTimeout(() => t.remove(), type === 'err' ? 7000 : 3500);
  }

  let askDone = null;
  function ask({ title, text = '', value = null, ok = 'OK', danger = false, noCancel = false }) {
    return new Promise((resolve) => {
      const modal = $('#ask-modal');
      const input = $('#ask-input');
      $('#ask-title').textContent = title;
      $('#ask-text').textContent = text;
      input.hidden = value === null;
      input.value = value || '';
      const btn = $('#ask-ok');
      btn.textContent = ok;
      btn.className = 'btn ' + (danger ? 'danger' : 'primary');
      modal.querySelector('[data-close]').hidden = noCancel;
      modal.hidden = false;
      const finish = (r) => {
        modal.hidden = true;
        askDone = null;
        resolve(r);
      };
      askDone = finish;
      $('#ask-form').onsubmit = (e) => {
        e.preventDefault();
        finish(value === null ? true : input.value.trim());
      };
      modal.onmousedown = (e) => {
        if (e.target === modal || e.target.closest('[data-close]')) finish(null);
      };
      if (value !== null) {
        input.focus();
        const dot = input.value.lastIndexOf('.');
        input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
      } else btn.focus();
    });
  }

  function validName(name) {
    if (!name) return false;
    if (/[\/\\]/.test(name) || name === '.' || name === '..') {
      toast('Tên không hợp lệ (không được chứa / hoặc \\).', 'err');
      return false;
    }
    return true;
  }

  // ───────────────────────── Header / kết nối ─────────────────────────
  const currentSite = () => state.sites.find((s) => s.id === state.siteId) || (state.siteId === 'temp' ? state.temp : null);

  function updateHeader() {
    $('#btn-disconnect').hidden = !state.connected;
    $('#conn-info').textContent = state.connecting ? 'Đang kết nối…' : '';
    renderSidebar();
    updateActions();
  }

  async function connect(arg) {
    if (state.connecting) return;
    const isTemp = typeof arg === 'object';
    state.siteId = isTemp ? 'temp' : arg;
    state.temp = isTemp ? { id: 'temp', name: arg.host, protocol: arg.protocol, host: arg.host } : null;
    state.connecting = true;
    state.connected = false;
    resetRemote();
    updateHeader();
    renderList(state.remote);
    closePop();
    try {
      const r = await api.remote.connect(arg);
      state.connected = true;
      state.home = r.home;
      state.connecting = false;
      updateHeader();
      if (r.site.localPath) await load(state.local, r.site.localPath);
      await load(state.remote, r.home);
    } catch (e) {
      state.connected = false;
      toast(cleanErr(e), 'err');
    } finally {
      state.connecting = false;
      updateHeader();
      renderList(state.remote);
    }
  }

  function resetRemote() {
    const r = state.remote;
    r.dir = ''; r.items = []; r.sel.clear(); r.error = null; r.anchor = null;
    if (r.pathInput) r.pathInput.value = '';
  }

  async function disconnect() {
    await api.remote.disconnect();
    state.connected = false;
    resetRemote();
    updateHeader();
    renderList(state.remote);
  }
  $('#btn-disconnect').addEventListener('click', disconnect);

  api.on('remote:status', ({ state: st }) => {
    if (st === 'disconnected' && state.connected && !state.connecting) {
      state.connected = false;
      resetRemote();
      updateHeader();
      renderList(state.remote);
    } else if (st === 'reconnected') toast('Đã tự nối lại với server.');
  });

  // ───────────────────────── Nạp danh sách ─────────────────────────
  async function load(p, dir, { keepSel = false } = {}) {
    if (p.side === 'remote' && !state.connected) return;
    const req = ++p.req;
    p.loading = true;
    p.error = null;
    renderList(p);
    try {
      let items;
      let resolved = dir;
      if (p.side === 'local') {
        const r = await api.local.list(dir);
        items = r.items; resolved = r.dir; p.parent = r.parent;
      } else {
        items = await api.remote.list(dir);
        p.parent = dir === '/' ? null : pparent(dir);
      }
      if (req !== p.req) return;
      p.dir = resolved;
      p.items = items;
      if (keepSel) {
        const names = new Set(items.map((i) => i.name));
        for (const n of [...p.sel]) if (!names.has(n)) p.sel.delete(n);
      } else { p.sel.clear(); p.anchor = null; }
      p.pathInput.value = p.dir;
    } catch (e) {
      if (req !== p.req) return;
      p.error = cleanErr(e);
      toast(p.error, 'err');
      if (p.pathInput && p.dir) p.pathInput.value = p.dir;
    }
    p.loading = false;
    renderList(p);
  }

  const reloadTimers = {};
  function reloadSoon(p) {
    clearTimeout(reloadTimers[p.side]);
    reloadTimers[p.side] = setTimeout(() => p.dir && load(p, p.dir, { keepSel: true }), 250);
  }

  // ───────────────────────── Dựng khung hai cột ─────────────────────────
  function visible(p) {
    let list = p.items;
    if (p.side === 'local' && !state.showHidden) list = list.filter((i) => !i.name.startsWith('.'));
    if (p.filter) { const q = p.filter.toLowerCase(); list = list.filter((i) => i.name.toLowerCase().includes(q)); }
    const k = p.sortKey;
    const cmp = {
      name: (a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true, sensitivity: 'base' }),
      size: (a, b) => (a.size || 0) - (b.size || 0),
      date: (a, b) => (a.mtime || 0) - (b.mtime || 0),
    }[k];
    return list.slice().sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : cmp(a, b) * p.sortDir));
  }

  function initPane(p) {
    const root = $('#pane-' + p.side);
    p.root = root;
    const isLocal = p.side === 'local';

    // Đầu cột
    const head = el('div', { class: 'pane-head' },
      icon(isLocal ? 'monitor' : 'server'),
      el('span', { class: 'pane-title', text: isLocal ? 'Máy này' : 'Server' }),
      el('span', { class: 'spacer' }));

    if (isLocal) {
      api.local.roots().then((roots) => {
        if (!roots.length) return;
        const sel = el('select', { 'aria-label': 'Ổ đĩa' }, roots.map((r) => el('option', { value: r, text: r })));
        sel.addEventListener('change', () => load(p, sel.value));
        head.insertBefore(sel, head.children[1].nextSibling);
      });
    }

    p.actBtn = el('button', { class: 'act', onclick: () => (isLocal ? uploadSelected() : downloadSelected()) });
    p.actBtn.append(icon(isLocal ? 'up' : 'down'), isLocal ? 'Tải lên' : 'Tải về');
    head.append(p.actBtn);
    head.append(iconBtn('folderPlus', 'Thư mục mới', () => newFolder(p)));
    if (isLocal) {
      p.hiddenBtn = iconBtn('eye', 'Hiện file ẩn', () => {
        state.showHidden = !state.showHidden;
        p.hiddenBtn.classList.toggle('on', state.showHidden);
        renderList(p);
      });
      head.append(p.hiddenBtn);
    }
    head.append(iconBtn('refresh', 'Làm mới', () => p.dir && load(p, p.dir, { keepSel: true })));

    // Thanh đường dẫn
    p.pathInput = el('input', { spellcheck: 'false', 'aria-label': 'Đường dẫn', placeholder: isLocal ? '' : 'Chưa kết nối' });
    p.pathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); const v = p.pathInput.value.trim(); if (v) load(p, v); p.root.focus(); }
      if (e.key === 'Escape') { p.pathInput.value = p.dir; p.root.focus(); }
    });
    p.upBtn = iconBtn('arrowUp', 'Lên thư mục cha', () => p.parent && load(p, p.parent));
    p.filterInput = el('input', { class: 'filter', placeholder: 'Lọc tên…', 'aria-label': 'Lọc theo tên', spellcheck: 'false' });
    p.filterInput.addEventListener('input', () => {
      p.filter = p.filterInput.value.trim();
      p.filterInput.classList.toggle('active', !!p.filter);
      renderList(p);
    });
    p.filterInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { p.filterInput.value = ''; p.filter = ''; p.filterInput.classList.remove('active'); renderList(p); p.root.focus(); }
    });
    const pathbar = el('div', { class: 'pathbar' }, p.upBtn, p.pathInput, p.filterInput);

    // Danh sách
    const cols = [
      ['name', 'Tên', ''],
      ['size', 'Dung lượng', 'c-size'],
      ['date', 'Ngày sửa', 'c-date'],
    ];
    p.ths = {};
    const headRow = el('tr');
    for (const [key, label, cls] of cols) {
      const th = el('th', { scope: 'col', class: 'sortable ' + cls, onclick: () => {
        if (p.sortKey === key) p.sortDir *= -1; else { p.sortKey = key; p.sortDir = 1; }
        renderList(p);
      } });
      th.append(label, el('span', { class: 'arrow' }));
      p.ths[key] = th;
      headRow.append(th);
    }
    p.tbody = el('tbody');
    const table = el('table', {}, el('thead', {}, headRow), p.tbody);
    p.empty = el('div', { class: 'empty' });
    p.list = el('div', { class: 'list' }, table, p.empty);
    p.foot = el('div', { class: 'pane-foot' });
    const hint = el('div', { class: 'drop-hint' });
    hint.append(icon('up'), el('span', { text: 'Thả để tải lên thư mục này' }));
    p.hint = hint;

    root.append(head, pathbar, p.list, p.foot, hint);

    // Chọn dòng
    p.tbody.addEventListener('click', (e) => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const name = tr.dataset.name;
      const list = visible(p);
      if (e.shiftKey && p.anchor != null) {
        const a = list.findIndex((i) => i.name === p.anchor);
        const b = list.findIndex((i) => i.name === name);
        if (a >= 0 && b >= 0) {
          p.sel.clear();
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) p.sel.add(list[i].name);
        }
      } else if (e.metaKey || e.ctrlKey) {
        if (p.sel.has(name)) p.sel.delete(name); else p.sel.add(name);
        p.anchor = name;
      } else { p.sel = new Set([name]); p.anchor = name; }
      updateSelection(p);
      // Nhấp đúp (detail >= 2): mở thư mục, hoặc tải file
      if (e.detail >= 2 && !e.shiftKey && !e.metaKey && !e.ctrlKey) openItem(p, name);
    });
    p.list.addEventListener('click', (e) => {
      if (e.target === p.list || e.target === p.empty) { p.sel.clear(); updateSelection(p); }
    });
    root.addEventListener('focusin', () => { state.active = p.side; });
    root.addEventListener('mousedown', () => { state.active = p.side; });
    root.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const tr = e.target.closest('tbody tr');
      if (tr && !p.sel.has(tr.dataset.name)) { p.sel = new Set([tr.dataset.name]); p.anchor = tr.dataset.name; updateSelection(p); }
      if (!tr) { p.sel.clear(); updateSelection(p); }
      showMenu(p, e.clientX, e.clientY, !!tr);
    });
    root.addEventListener('keydown', (e) => onKey(p, e));

    // Kéo thả
    p.tbody.addEventListener('dragstart', (e) => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      if (!p.sel.has(tr.dataset.name)) { p.sel = new Set([tr.dataset.name]); updateSelection(p); }
      dragSource = { side: p.side, names: [...p.sel] };
      e.dataTransfer.setData('text/plain', dragSource.names.join('\n'));
      e.dataTransfer.effectAllowed = 'copy';
    });
    p.tbody.addEventListener('dragend', () => { dragSource = null; clearDrop(); });
    root.addEventListener('dragover', (e) => onDragOver(p, e));
    root.addEventListener('dragleave', (e) => {
      if (!root.contains(e.relatedTarget)) clearDrop(p);
    });
    root.addEventListener('drop', (e) => onDrop(p, e));
  }

  let dragSource = null;
  function dropAllowed(p, e) {
    if (dragSource) return dragSource.side !== p.side && (p.side === 'local' || state.connected) && state.connected;
    return p.side === 'remote' && state.connected && [...(e.dataTransfer.types || [])].includes('Files');
  }
  function clearDrop(p) {
    for (const q of Object.values(panes)) {
      if (p && q !== p) continue;
      q.root.classList.remove('drop-target');
      q.tbody.querySelectorAll('.drop-into').forEach((r) => r.classList.remove('drop-into'));
    }
  }
  function onDragOver(p, e) {
    if (!dropAllowed(p, e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    p.root.classList.add('drop-target');
    p.hint.lastChild.textContent = p.side === 'remote' ? 'Thả để tải lên server' : 'Thả để tải về máy';
    p.tbody.querySelectorAll('.drop-into').forEach((r) => r.classList.remove('drop-into'));
    const tr = e.target.closest('tr');
    if (tr && tr.dataset.dir === '1') tr.classList.add('drop-into');
  }
  function onDrop(p, e) {
    if (!dropAllowed(p, e)) return;
    e.preventDefault();
    const tr = e.target.closest('tbody tr');
    const into = tr && tr.dataset.dir === '1' ? tr.dataset.name : null;
    clearDrop(p);
    const src = dragSource;
    dragSource = null;
    if (src) {
      const from = panes[src.side];
      if (p.side === 'remote') {
        const dest = into ? pjoin(p.dir, into) : p.dir;
        api.transfer.upload(src.names.map((n) => ljoin(from.dir, n)), dest).catch(fail);
      } else {
        const dest = into ? ljoin(p.dir, into) : p.dir;
        const items = src.names.map((n) => {
          const it = from.items.find((i) => i.name === n);
          return { path: pjoin(from.dir, n), isDir: !!(it && it.isDir), size: it ? it.size : 0, mtime: it ? it.mtime : null };
        });
        api.transfer.download(items, dest).catch(fail);
      }
    } else if (e.dataTransfer.files.length) {
      const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
      const dest = into ? pjoin(p.dir, into) : p.dir;
      if (paths.length) api.transfer.upload(paths, dest).catch(fail);
    }
  }
  const fail = (e) => toast(cleanErr(e), 'err');

  // ───────────────────────── Vẽ danh sách ─────────────────────────
  function renderList(p) {
    const items = visible(p);
    p.tbody.replaceChildren();
    for (const [k, th] of Object.entries(p.ths)) {
      th.lastChild.textContent = p.sortKey === k ? (p.sortDir > 0 ? '▲' : '▼') : '';
    }
    for (const it of items) {
      const nm = el('span', { class: 'nm' });
      const ic = icon(it.isDir ? 'folder' : 'file', 'ficon ' + (it.isDir ? 'dir' : kindOf(it.name)));
      nm.append(ic, el('span', { text: it.name }));
      const tr = el('tr', {
        draggable: 'true',
        class: p.sel.has(it.name) ? 'sel' : '',
        'data-name': it.name,
        'data-dir': it.isDir ? '1' : '0',
      },
        el('td', { title: it.name }, nm),
        el('td', { class: 'c-size', text: it.isDir ? '—' : fmtSize(it.size) }),
        el('td', { class: 'c-date', text: fmtDate(it.mtime) }));
      p.tbody.append(tr);
    }

    // Trạng thái rỗng
    p.empty.replaceChildren();
    p.empty.hidden = true;
    const showEmpty = (ic, title, text, btn) => {
      p.empty.hidden = false;
      p.empty.append(ic, el('h3', { text: title }));
      if (text) p.empty.append(el('p', { text }));
      if (btn) p.empty.append(btn);
    };
    if (p.side === 'remote' && !state.connected) {
      if (state.connecting) showEmpty(el('div', { class: 'spinner' }), 'Đang kết nối…', '');
      else {
        const big = icon('server', 'big');
        showEmpty(big, state.sites.length ? 'Chưa kết nối' : 'Chưa có site nào',
          state.sites.length ? 'Chọn một site ở danh sách bên trái để kết nối.' : 'Thêm host FTP, FTPS hoặc SFTP đầu tiên của bạn.',
          el('button', { class: 'btn primary', text: state.sites.length ? 'Chọn site' : 'Thêm site', onclick: () => (state.sites.length ? openPop() : openSiteModal()) }));
      }
    } else if (p.loading && !p.items.length) {
      showEmpty(el('div', { class: 'spinner' }), '', '');
    } else if (p.error && !p.items.length) {
      showEmpty(icon('folder', 'big'), 'Không mở được thư mục', p.error);
    } else if (!items.length && p.dir) {
      showEmpty(icon('folder', 'big'), 'Thư mục trống', p.side === 'remote' ? 'Kéo file từ máy của bạn vào đây để tải lên.' : '');
    }

    renderFoot(p);
    p.upBtn.disabled = !p.parent || (p.side === 'remote' && !state.connected);
    updateActions();
  }

  function renderFoot(p) {
    const items = visible(p);
    const selItems = p.items.filter((i) => p.sel.has(i.name));
    const selSize = selItems.reduce((a, i) => a + (i.isDir ? 0 : i.size || 0), 0);
    const total = p.items.length;
    p.foot.replaceChildren(
      el('span', { text: `${items.length}${p.filter && items.length !== total ? '/' + total : ''} mục` + (selItems.length ? ` · chọn ${selItems.length}${selSize ? ` (${fmtSize(selSize)})` : ''}` : '') }));
  }

  // Đổi vùng chọn mà không dựng lại bảng (giữ nguyên các dòng để nhấp đúp hoạt động)
  function updateSelection(p) {
    for (const tr of p.tbody.children) tr.classList.toggle('sel', p.sel.has(tr.dataset.name));
    renderFoot(p);
    updateActions();
  }

  function updateActions() {
    const l = state.local, r = state.remote;
    if (l.actBtn) l.actBtn.disabled = !state.connected || !l.sel.size;
    if (r.actBtn) r.actBtn.disabled = !state.connected || !r.sel.size;
    if (r.root) {
      r.root.querySelectorAll('.icon-btn').forEach((b) => { b.disabled = !state.connected; });
      r.pathInput.disabled = !state.connected;
    }
  }

  // ───────────────────────── Thao tác ─────────────────────────
  const selected = (p) => p.items.filter((i) => p.sel.has(i.name));

  function openItem(p, name) {
    const it = p.items.find((i) => i.name === name);
    if (!it) return;
    if (it.isDir) return load(p, p.side === 'local' ? ljoin(p.dir, name) : pjoin(p.dir, name));
    if (p.side === 'local') return api.local.open(ljoin(p.dir, name));
    api.transfer.download([{ path: pjoin(p.dir, name), isDir: false, size: it.size, mtime: it.mtime }], state.local.dir).catch(fail);
    toast(`Đang tải ${name} về ${state.local.dir}`);
  }

  function uploadSelected() {
    const l = state.local;
    if (!state.connected || !l.sel.size) return;
    api.transfer.upload(selected(l).map((i) => ljoin(l.dir, i.name)), state.remote.dir).catch(fail);
  }
  function downloadSelected() {
    const r = state.remote;
    if (!state.connected || !r.sel.size) return;
    api.transfer.download(selected(r).map((i) => ({ path: pjoin(r.dir, i.name), isDir: i.isDir, size: i.size, mtime: i.mtime })), state.local.dir).catch(fail);
  }

  async function newFolder(p) {
    if (!p.dir) return;
    const name = await ask({ title: 'Thư mục mới', value: 'Thư mục mới', ok: 'Tạo' });
    if (!name || !validName(name)) return;
    try {
      if (p.side === 'local') await api.local.mkdir(ljoin(p.dir, name));
      else await api.remote.mkdir(pjoin(p.dir, name));
      await load(p, p.dir, { keepSel: true });
    } catch (e) { fail(e); }
  }

  async function renameSel(p) {
    if (p.sel.size !== 1) return;
    const old = [...p.sel][0];
    const name = await ask({ title: 'Đổi tên', value: old, ok: 'Đổi tên' });
    if (!name || name === old || !validName(name)) return;
    try {
      if (p.side === 'local') await api.local.rename(ljoin(p.dir, old), ljoin(p.dir, name));
      else await api.remote.rename(pjoin(p.dir, old), pjoin(p.dir, name));
      p.sel = new Set([name]);
      await load(p, p.dir, { keepSel: true });
    } catch (e) { fail(e); }
  }

  async function removeSel(p) {
    const items = selected(p);
    if (!items.length) return;
    const many = items.length > 1 ? `${items.length} mục` : `"${items[0].name}"`;
    const ok = await ask(p.side === 'local'
      ? { title: 'Chuyển vào Thùng rác?', text: `${many} sẽ được chuyển vào Thùng rác, lấy lại được.`, ok: 'Chuyển', danger: true }
      : { title: 'Xoá trên server?', text: `Xoá vĩnh viễn ${many} trên server. Không hoàn tác được.`, ok: 'Xoá', danger: true });
    if (!ok) return;
    try {
      if (p.side === 'local') await api.local.trash(items.map((i) => ljoin(p.dir, i.name)));
      else await api.remote.remove(items.map((i) => ({ path: pjoin(p.dir, i.name), isDir: i.isDir })));
      p.sel.clear();
      await load(p, p.dir);
    } catch (e) { fail(e); load(p, p.dir); }
  }

  async function editRemote() {
    const r = state.remote;
    const items = selected(r);
    if (!state.connected || items.length !== 1 || items[0].isDir) return toast('Chọn một file trên server để sửa.', 'err');
    toast(`Đang tải ${items[0].name} về để sửa…`);
    try { await api.remote.edit(pjoin(r.dir, items[0].name)); toast('Đã mở file. Mỗi lần bạn lưu, ezFTP sẽ tự tải lại lên server.'); }
    catch (e) { fail(e); }
  }

  async function chmodSel() {
    const r = state.remote;
    const items = selected(r);
    if (!state.connected || !items.length) return toast('Chọn file hoặc thư mục trên server để đổi quyền.', 'err');
    const mode = await ask({
      title: 'Phân quyền (chmod)',
      text: items.length > 1 ? `Áp dụng cho ${items.length} mục.\nNhập quyền dạng số, ví dụ 755 hoặc 644.` : 'Nhập quyền dạng số, ví dụ 755 hoặc 644.',
      value: items[0].isDir ? '755' : '644', ok: 'Đổi quyền',
    });
    if (!mode) return;
    if (!/^[0-7]{3,4}$/.test(mode)) return toast('Quyền không hợp lệ. Nhập dạng 755 hoặc 644.', 'err');
    try {
      for (const it of items) await api.remote.chmod(pjoin(r.dir, it.name), mode);
      toast(`Đã đặt quyền ${mode}.`);
    } catch (e) { fail(e); }
  }

  async function copyPath(p) {
    p = p || panes[state.active];
    const names = [...p.sel];
    const join = p.side === 'local' ? ljoin : pjoin;
    const text = names.length ? names.map((n) => join(p.dir, n)).join('\n') : p.dir;
    if (!text) return;
    await api.clipboard.write(text);
    toast('Đã sao chép đường dẫn.');
  }

  function toggleHidden() {
    state.showHidden = !state.showHidden;
    state.local.hiddenBtn.classList.toggle('on', state.showHidden);
    renderList(state.local);
  }

  function onKey(p, e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const mod = e.metaKey || e.ctrlKey;
    const isMac = api.platform === 'darwin';
    if (e.key === 'a' && mod) {
      e.preventDefault();
      p.sel = new Set(visible(p).map((i) => i.name));
      updateSelection(p);
    } else if (e.key === 'Escape') { p.sel.clear(); updateSelection(p); }
    else if (e.key === 'Enter' && p.sel.size === 1) openItem(p, [...p.sel][0]);
    else if (e.key === 'F2') { e.preventDefault(); renderRename(p); }
    else if (e.key === 'Delete' || (isMac && e.key === 'Backspace' && e.metaKey)) { e.preventDefault(); removeSel(p); }
    else if (e.key === 'Backspace' && !mod && p.parent) { e.preventDefault(); load(p, p.parent); }
  }
  const renderRename = (p) => renameSel(p);

  // ───────────────────────── Menu chuột phải ─────────────────────────
  function showMenu(p, x, y, onItem) {
    const menu = $('#ctx');
    const conn = state.connected;
    const one = p.sel.size === 1;
    const first = one ? p.items.find((i) => i.name === [...p.sel][0]) : null;
    const rows = [];
    const add = (label, fn, o = {}) => rows.push({ label, fn, ...o });
    const sep = () => rows.push({ sep: true });
    if (p.side === 'remote' && !conn) {
      add('Chưa kết nối', () => {}, { disabled: true });
    } else {
      if (onItem) {
        if (p.side === 'local') {
          if (one) add(first && first.isDir ? 'Mở thư mục' : 'Mở file', () => openItem(p, first.name), { kbd: '↵' });
          add('Tải lên server', uploadSelected, { disabled: !conn });
          if (one) add(api.platform === 'darwin' ? 'Hiện trong Finder' : 'Hiện trong Explorer', () => api.local.reveal(ljoin(p.dir, first.name)));
        } else {
          add('Tải về máy', downloadSelected);
          if (one && first.isDir) add('Mở thư mục', () => openItem(p, first.name), { kbd: '↵' });
          if (one && !first.isDir) add('Sửa file…', editRemote);
          add('Phân quyền (chmod)…', chmodSel);
        }
        sep();
        if (one) add('Đổi tên', () => renameSel(p), { kbd: 'F2' });
        add('Sao chép đường dẫn', () => copyPath(p));
      }
      add('Thư mục mới', () => newFolder(p));
      add('Làm mới', () => p.dir && load(p, p.dir, { keepSel: true }));
      if (onItem) { sep(); add(p.side === 'local' ? 'Chuyển vào Thùng rác' : 'Xoá trên server', () => removeSel(p), { danger: true, kbd: api.platform === 'darwin' && p.side === 'local' ? '⌘⌫' : 'Del' }); }
    }
    menu.replaceChildren();
    for (const r of rows) {
      if (r.sep) { menu.append(el('hr')); continue; }
      const b = el('button', { class: r.danger ? 'danger' : '', disabled: r.disabled, onclick: () => { closeMenu(); r.fn(); } }, r.label);
      if (r.kbd) b.append(el('kbd', { text: r.kbd }));
      menu.append(b);
    }
    menu.hidden = false;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(6, Math.min(x, innerWidth - w - 6)) + 'px';
    menu.style.top = Math.max(6, Math.min(y, innerHeight - h - 6)) + 'px';
  }
  const closeMenu = () => { $('#ctx').hidden = true; };
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#ctx')) closeMenu();
      });
  window.addEventListener('blur', () => { closeMenu(); closePop(); });

  // ───────────────────────── Danh sách site ─────────────────────────
  function siteBadge(s) {
    const b = el('span', { class: 'badge', text: (s.name || s.host || '?').trim().charAt(0) });
    b.style.background = s.color || `hsl(${hueOf(s.name || s.host)} 55% 45%)`;
    return b;
  }

  async function refreshSites() {
    state.sites = await api.sites.list();
    if (state.siteId && !currentSite()) state.siteId = null;
    updateHeader();
    renderList(state.remote);
  }

  // Thanh bên trái: danh sách site, thu gọn / mở rộng được
  function sideStored() { try { return localStorage.getItem('ezftp.side') !== 'closed'; } catch { return true; } }
  state.sideOpen = sideStored();
  function setSide(open) {
    state.sideOpen = open;
    try { localStorage.setItem('ezftp.side', open ? 'open' : 'closed'); } catch {}
    $('#sidebar').classList.toggle('collapsed', !open);
    $('#side-toggle').setAttribute('aria-expanded', String(open));
  }
  function renderSidebar() {
    const list = $('#side-list');
    list.replaceChildren();
    for (const s of state.sites) {
      const cur = s.id === state.siteId;
      const st = cur ? (state.connecting ? ' busy' : state.connected ? ' on' : '') : '';
      const row = el('div', { class: 'side-item' + (cur ? ' current' : '') + st, role: 'button', tabindex: '0', title: `${s.name}\n${s.protocol}://${s.host}`,
        onclick: (e) => { if (!e.target.closest('.icon-btn') && !(cur && (state.connected || state.connecting))) connect(s.id); },
        onkeydown: (e) => { if (e.key === 'Enter' && !(cur && (state.connected || state.connecting))) connect(s.id); } },
        siteBadge(s),
        el('div', { class: 'side-info' }, el('div', { class: 'pop-name', text: s.name }), el('div', { class: 'pop-host', text: `${s.protocol}://${s.user ? s.user + '@' : ''}${s.host}` })));
      row.append(iconBtn('pencil', 'Sửa site', () => openSiteModal(s)));
      list.append(row);
    }
    if (!state.sites.length) list.append(el('div', { class: 'pop-empty side-info', text: 'Chưa có site nào.' }));
    const add = el('button', { class: 'side-add', title: 'Thêm site', onclick: () => openSiteModal() });
    add.append(icon('plus'), el('span', { class: 'side-info', text: 'Thêm site' }));
    list.append(add);
  }
  const openPop = () => setSide(true);
  const closePop = () => {};
  $('#side-toggle').append(icon('panel'));
  $('#side-toggle').addEventListener('click', () => setSide(!state.sideOpen));
  setSide(state.sideOpen);

  // ───────────────────────── Hộp thoại site ─────────────────────────
  const COLORS = ['', '#6a5cff', '#2f9e6a', '#e8590c', '#d6336c', '#1c7ed6', '#e0a030'];
  let editing = null;
  let formColor = '';

  function syncProtocolUI() {
    const f = $('#site-form');
    const proto = f.protocol.value;
    f.querySelectorAll('.sftp-only').forEach((e) => { e.hidden = proto !== 'sftp'; });
    f.querySelectorAll('.ftps-only').forEach((e) => { e.hidden = !proto.startsWith('ftps'); });
    f.port.placeholder = { ftp: '21', ftps: '21', 'ftps-implicit': '990', sftp: '22' }[proto];
  }
  $('#site-form').protocol.addEventListener('change', syncProtocolUI);

  function renderColors() {
    const box = $('#color-picker');
    box.replaceChildren();
    for (const c of COLORS) {
      const b = el('button', { type: 'button', class: 'swatch' + (c === formColor ? ' on' : ''), 'aria-label': c ? 'Màu ' + c : 'Màu tự động', onclick: () => { formColor = c; renderColors(); } });
      b.style.background = c || 'linear-gradient(135deg,#444,#888)';
      box.append(b);
    }
  }

  function openSiteModal(site) {
    editing = site || null;
    const f = $('#site-form');
    f.reset();
    $('#site-modal-title').textContent = site ? 'Sửa site' : 'Thêm site';
    $('#btn-delete-site').hidden = !site;
    $('#pw-hint').hidden = !(site && site.hasPassword);
    if (site) {
      for (const k of ['name', 'protocol', 'port', 'host', 'user', 'remotePath', 'localPath', 'keyPath']) f[k].value = site[k] || '';
      f.ignoreCert.checked = !!site.ignoreCert;
    }
    formColor = (site && site.color) || '';
    renderColors();
    syncProtocolUI();
    $('#site-modal').hidden = false;
    (site ? f.password : f.host).focus();
  }
  const closeSiteModal = () => { $('#site-modal').hidden = true; };
  $('#site-modal').addEventListener('mousedown', (e) => {
    if (e.target.id === 'site-modal' || e.target.closest('[data-close]')) closeSiteModal();
  });
  $('#btn-pick-key').addEventListener('click', async () => {
    const p = await api.pickFile('Chọn file khoá SSH');
    if (p) $('#site-form').keyPath.value = p;
  });
  $('#btn-pick-local').addEventListener('click', async () => {
    const p = await api.pickFolder('Chọn thư mục mở đầu trên máy');
    if (p) $('#site-form').localPath.value = p;
  });
  $('#site-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const host = f.host.value.trim().replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
    if (!host) return;
    const port = f.port.value.trim();
    if (port && !/^\d{1,5}$/.test(port)) return toast('Cổng không hợp lệ.', 'err');
    const rec = {
      id: editing ? editing.id : undefined,
      name: f.name.value.trim() || host,
      protocol: f.protocol.value,
      host, port,
      user: f.user.value.trim(),
      password: f.password.value,
      remotePath: f.remotePath.value.trim(),
      localPath: f.localPath.value,
      keyPath: f.keyPath.value,
      ignoreCert: f.ignoreCert.checked,
      color: formColor,
    };
    try {
      const saved = await api.sites.save(rec);
      closeSiteModal();
      await refreshSites();
      toast('Đã lưu site.');
      if (!editing) connect(saved.id);
    } catch (err) { fail(err); }
  });
  $('#btn-delete-site').addEventListener('click', async () => {
    if (!editing) return;
    const id = editing.id;
    const ok = await ask({ title: 'Xoá site?', text: `Xoá "${editing.name}" khỏi danh sách. Không ảnh hưởng gì đến server.`, ok: 'Xoá', danger: true });
    if (!ok) return;
    if (state.siteId === id && state.connected) await disconnect();
    await api.sites.remove(id);
    closeSiteModal();
    await refreshSites();
  });

  // ───────────────────────── Truyền file ─────────────────────────
  let lastSample = { t: 0, done: 0, speed: 0 };

  api.on('transfer:update', ({ jobs, paused }) => {
    if (jobs.length > state.jobs.length && !state.stripOpen) setStrip(true);
    state.jobs = jobs;
    state.paused = paused;
    renderJobs();
  });
  api.on('app:toast', ({ msg, type }) => toast(msg, type));
  api.on('transfer:finished', ({ direction, target }) => {
    if (direction === 'up' && target === state.remote.dir) reloadSoon(state.remote);
    if (direction === 'down' && target === state.local.dir) reloadSoon(state.local);
  });

  function setStrip(open) {
    state.stripOpen = open;
    $('#strip').classList.toggle('open', open);
    $('#strip-toggle').setAttribute('aria-expanded', String(open));
  }
  $('#strip-toggle').addEventListener('click', () => setStrip(!state.stripOpen));
  $('#btn-clear').addEventListener('click', () => api.transfer.clear());
  $('#btn-pause').addEventListener('click', () => api.transfer.pause(!state.paused));

  function renderJobs() {
    const jobs = state.jobs;
    const active = jobs.filter((j) => j.status === 'queued' || j.status === 'running');
    const done = jobs.reduce((a, j) => a + (j.done || 0), 0);
    const total = jobs.reduce((a, j) => a + (j.total || 0), 0);

    const now = performance.now();
    if (active.length) {
      const dt = (now - lastSample.t) / 1000;
      if (lastSample.t && dt > 0.25 && done >= lastSample.done) {
        const inst = (done - lastSample.done) / dt;
        lastSample.speed = lastSample.speed ? lastSample.speed * 0.6 + inst * 0.4 : inst;
        lastSample.t = now; lastSample.done = done;
      } else if (!lastSample.t || done < lastSample.done) { lastSample = { t: now, done, speed: 0 }; }
    } else lastSample = { t: 0, done: 0, speed: 0 };

    $('#btn-pause').textContent = state.paused ? 'Tiếp tục' : 'Tạm dừng';
    $('#btn-pause').hidden = !active.length && !state.paused;
    $('#strip-summary').textContent = state.paused && active.length
      ? `${active.length} đang chờ · đã tạm dừng`
      : active.length
      ? `${active.length} đang chạy` + (lastSample.speed > 0 ? ` · ${fmtSize(lastSample.speed)}/s` : '')
      : jobs.length ? `${jobs.length} mục đã xong` : 'Không có gì đang chạy';
    $('#strip-bar').style.width = (total ? Math.min(100, (done / total) * 100) : 0) + '%';
    $('#btn-clear').hidden = !jobs.some((j) => j.status !== 'queued' && j.status !== 'running');

    const ul = $('#jobs');
    ul.replaceChildren();
    if (!jobs.length) { ul.append(el('li', { class: 'jobs-empty', text: 'Chưa có file nào được truyền.' })); return; }
    for (const j of jobs.slice().reverse()) {
      const sub = {
        queued: 'Đang chờ…',
        running: j.files > 1 || j.filesDone ? `${j.filesDone}/${j.files} tệp · ${fmtSize(j.done)} / ${fmtSize(j.total)}` : `${fmtSize(j.done)} / ${fmtSize(j.total)}`,
        done: `Xong · ${fmtSize(j.total)}`,
        error: j.error || 'Lỗi',
        cancelled: 'Đã huỷ',
      }[j.status];
      const pct = j.status === 'done' ? 100 : j.total ? Math.min(100, (j.done / j.total) * 100) : 0;
      const bar = el('i');
      bar.style.width = pct + '%';
      const act = el('div', { class: 'jact' });
      if (j.status === 'queued' || j.status === 'running') act.append(el('button', { class: 'link', text: 'Huỷ', onclick: () => api.transfer.cancel(j.id) }));
      else if (j.status === 'error' || j.status === 'cancelled') act.append(el('button', { class: 'link', text: 'Thử lại', onclick: () => api.transfer.retry(j.id) }));
      else act.append('Xong');
      const dir = el('span', { class: 'jdir' });
      dir.append(icon(j.status === 'done' ? 'check' : j.direction === 'up' ? 'up' : 'down'));
      ul.append(el('li', { class: 'job ' + j.status },
        dir,
        el('div', { class: 'job-main' }, el('div', { class: 'job-name', text: (j.direction === 'up' ? '↑ ' : '↓ ') + j.name }), el('div', { class: 'job-sub', text: sub })),
        el('div', { class: 'job-bar' }, bar),
        act));
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (askDone) return askDone(null);
    if (!$('#site-modal').hidden) return closeSiteModal();
    closeMenu(); closePop();
  });

  // Chặn trình duyệt mở file khi thả nhầm ra ngoài hai cột
  for (const ev of ['dragover', 'drop']) window.addEventListener(ev, (e) => e.preventDefault());

  // ───────────────────────── Khởi động ─────────────────────────
  window.ez = {
    state, panes, $, el, toast, ask, fail, cleanErr, fmtSize, fmtDate, load, connect, disconnect, openPop, closePop,
    openSiteModal, refreshSites, setStrip, updateSelection, renderList, renderJobs, newFolder, renameSel, removeSel,
    uploadSelected, downloadSelected, editRemote, chmodSel, copyPath, toggleHidden, visible, pjoin, ljoin,
  };

  (async function init() {
    initPane(state.local);
    initPane(state.remote);
    renderJobs();
    updateHeader();
    try {
      state.sites = await api.sites.list();
      updateHeader();
      await load(state.local, await api.local.home());
    } catch (e) { fail(e); }
    renderList(state.remote);
  })();
})();
