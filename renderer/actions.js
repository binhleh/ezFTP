(() => {
  'use strict';
  const ez = window.ez;
  const api = window.api;
  const { state, panes, $, el, toast, ask } = ez;
  const isMac = api.platform === 'darwin';
  const pane = () => panes[state.active];
  const needConn = () => {
    if (state.connected) return true;
    toast('Chưa kết nối với server nào.', 'err');
    return false;
  };

  const showAccel = (a) => (isMac ? a.replace('CmdOrCtrl', '⌘').replace('Shift', '⇧').replace(/\+/g, '') : a.replace('CmdOrCtrl', 'Ctrl'));

  // ───────────────────────── Hành động (dùng chung cho menu và phím tắt) ─────────────────────────
  let template = [];

  const actions = {
    sites: () => ez.openPop(),
    quick: () => openQuick(),
    disconnect: () => state.connected && ez.disconnect(),
    settings: () => openSettings(),
    quit: () => api.app.quit(),

    'select-all': () => {
      const a = document.activeElement;
      if (a && a.tagName === 'INPUT') return a.select();
      const p = pane();
      p.sel = new Set(ez.visible(p).map((i) => i.name));
      ez.updateSelection(p);
    },
    rename: () => ez.renameSel(pane()),
    delete: () => ez.removeSel(pane()),
    'new-folder': () => (pane().side === 'local' || needConn()) && ez.newFolder(pane()),
    'edit-file': () => needConn() && ez.editRemote(),
    chmod: () => needConn() && ez.chmodSel(),
    'copy-path': () => ez.copyPath(pane()),

    hidden: () => ez.toggleHidden(),
    refresh: () => { const p = pane(); if (p.dir) ez.load(p, p.dir, { keepSel: true }); },
    filter: () => { const i = pane().filterInput; i.focus(); i.select(); },
    queue: () => ez.setStrip(!state.stripOpen),

    upload: () => needConn() && ez.uploadSelected(),
    download: () => needConn() && ez.downloadSelected(),
    'pause-queue': () => api.transfer.pause(!state.paused),
    'cancel-all': () => api.transfer.cancelAll(),
    'clear-done': () => api.transfer.clear(),

    goto: () => { const p = pane(); if (p.side === 'remote' && !needConn()) return; p.pathInput.focus(); p.pathInput.select(); },
    up: () => { const p = pane(); if (p.parent) ez.load(p, p.parent); },
    home: async () => {
      const p = pane();
      if (p.side === 'remote') { if (needConn() && state.home) ez.load(p, state.home); }
      else ez.load(p, await api.local.home());
    },

    shortcuts: () => {
      const lines = [];
      for (const m of template) for (const it of m.items) if (it.label && (it.accel || it.hint)) lines.push(`${it.label}: ${it.accel ? showAccel(it.accel) : it.hint}`);
      lines.push('Nhấp đúp thư mục: mở', 'Nhấp đúp file trên server: tải về', 'Enter: mở mục đang chọn', 'Esc: bỏ chọn');
      return ask({ title: 'Phím tắt', text: lines.join('\n'), ok: 'Đóng', noCancel: true });
    },
    update: () => api.app.checkUpdate(),
    repo: () => api.app.openRepo(),
    about: async () =>
      ask({ title: 'ezFTP', text: `Phiên bản ${await api.app.version()}\nỨng dụng FTP / FTPS / SFTP cho Mac và Windows.`, ok: 'Đóng', noCancel: true }),
  };

  function doAction(id) {
    const fn = actions[id];
    if (fn) Promise.resolve(fn()).catch((e) => ez.fail(e));
  }

  // ───────────────────────── Thanh menu (Windows / Linux) và phím tắt ─────────────────────────
  const parseAccel = (a) => {
    const parts = a.split('+');
    const key = parts.pop().toLowerCase();
    return { key, ctrl: parts.includes('CmdOrCtrl') || parts.includes('Ctrl'), shift: parts.includes('Shift'), alt: parts.includes('Alt') };
  };
  const anyModalOpen = () => [...document.querySelectorAll('.overlay')].some((o) => !o.hidden);

  async function initMenu() {
    template = await api.menu.template();
    if (isMac) {
      api.on('menu:action', doAction); // menu hệ thống của macOS
      return;
    }
    const bar = $('#menubar');
    bar.hidden = false;
    let openIdx = -1;
    let pop = null;
    const close = () => {
      if (pop) { pop.remove(); pop = null; }
      bar.querySelectorAll('.menu-btn').forEach((b) => b.classList.remove('open'));
      openIdx = -1;
    };
    const open = (i, btn) => {
      close();
      openIdx = i;
      btn.classList.add('open');
      pop = el('div', { class: 'menu-pop', role: 'menu' });
      for (const it of template[i].items) {
        if (it.type === 'separator') { pop.append(el('hr')); continue; }
        const b = el('button', { role: 'menuitem', onclick: () => { close(); doAction(it.id); } }, it.label);
        const k = it.accel ? showAccel(it.accel) : it.hint;
        if (k) b.append(el('kbd', { text: k }));
        pop.append(b);
      }
      document.body.append(pop);
      const r = btn.getBoundingClientRect();
      pop.style.left = r.left + 'px';
      pop.style.top = r.bottom + 4 + 'px';
    };
    template.forEach((m, i) => {
      const btn = el('button', {
        class: 'menu-btn', text: m.label,
        onclick: () => (openIdx === i ? close() : open(i, btn)),
        onmouseenter: () => { if (openIdx >= 0 && openIdx !== i) open(i, btn); },
      });
      bar.append(btn);
    });
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.menu-pop') && !e.target.closest('.menubar')) close();
    });
    window.addEventListener('blur', close);

    // Phím tắt (macOS đã có sẵn trong menu hệ thống)
    const keys = [];
    for (const m of template) for (const it of m.items) if (it.accel) keys.push({ id: it.id, ...parseAccel(it.accel) });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && pop) return close();
      if (anyModalOpen()) return;
      if (e.key === 'F5') { e.preventDefault(); return doAction('refresh'); }
      const k = keys.find((x) => x.ctrl === e.ctrlKey && x.shift === e.shiftKey && x.alt === e.altKey && !e.metaKey && x.key === e.key.toLowerCase());
      if (k) { e.preventDefault(); doAction(k.id); }
    });
  }

  // ───────────────────────── Kết nối nhanh ─────────────────────────
  const qm = $('#quick-modal');
  const qf = $('#quick-form');
  const syncQuick = () => {
    qf.port.placeholder = { ftp: '21', ftps: '21', 'ftps-implicit': '990', sftp: '22' }[qf.protocol.value];
    qf.querySelectorAll('.ftps-only').forEach((e) => { e.hidden = !qf.protocol.value.startsWith('ftps'); });
  };
  function openQuick() {
    qf.reset();
    syncQuick();
    qm.hidden = false;
    qf.host.focus();
  }
  qf.protocol.addEventListener('change', syncQuick);
  qm.addEventListener('mousedown', (e) => { if (e.target === qm || e.target.closest('[data-close]')) qm.hidden = true; });
  qf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const host = qf.host.value.trim().replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
    if (!host) return;
    const port = qf.port.value.trim();
    if (port && !/^\d{1,5}$/.test(port)) return toast('Cổng không hợp lệ.', 'err');
    const rec = { protocol: qf.protocol.value, host, port, user: qf.user.value.trim(), password: qf.password.value, ignoreCert: qf.ignoreCert.checked };
    const save = qf.save.checked;
    qm.hidden = true;
    qf.reset();
    if (save) {
      try {
        const saved = await api.sites.save({ ...rec, name: host });
        await ez.refreshSites();
        ez.connect(saved.id);
      } catch (err) { ez.fail(err); }
    } else ez.connect(rec);
  });

  // ───────────────────────── Cài đặt ─────────────────────────
  const sm = $('#settings-modal');
  const sf = $('#settings-form');
  async function openSettings() {
    const s = await api.settings.get();
    sf.overwrite.value = s.overwrite;
    sf.checkUpdates.checked = !!s.checkUpdates;
    $('#app-version').textContent = await api.app.version();
    sm.hidden = false;
  }
  sm.addEventListener('mousedown', (e) => { if (e.target === sm || e.target.closest('[data-close]')) sm.hidden = true; });
  sf.addEventListener('submit', async (e) => {
    e.preventDefault();
    await api.settings.set({ overwrite: sf.overwrite.value, checkUpdates: sf.checkUpdates.checked });
    sm.hidden = true;
    toast('Đã lưu cài đặt.');
  });
  $('#btn-check-update').addEventListener('click', () => api.app.checkUpdate());

  // ───────────────────────── File đã tồn tại ─────────────────────────
  const cm = $('#conflict-modal');
  let current = null;
  const stamp = (size, mtime) => `${ez.fmtSize(size)}${mtime ? ' · ' + new Date(mtime).toLocaleString('vi-VN') : ''}`;

  api.on('transfer:ask', (info) => {
    current = info;
    const [k1, k2] = cm.querySelectorAll('.cf-k');
    k1.textContent = 'Từ ' + (info.direction === 'up' ? 'máy này' : 'server');
    k2.textContent = 'Đang có ở ' + (info.direction === 'up' ? 'server' : 'máy này');
    $('#cf-name').textContent = info.name;
    $('#cf-src').textContent = stamp(info.size, info.mtime);
    $('#cf-dst').textContent = stamp(info.exSize, info.exMtime);
    $('#cf-all').checked = false;
    cm.hidden = false;
  });
  function answer(act) {
    if (!current) return;
    const id = current.id;
    current = null;
    cm.hidden = true;
    api.transfer.answer(id, act === 'cancel' ? null : { action: act, all: $('#cf-all').checked });
  }
  cm.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) answer(b.dataset.act);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!cm.hidden) return answer('cancel');
    if (!qm.hidden) return (qm.hidden = true);
    if (!sm.hidden) return (sm.hidden = true);
  });

  initMenu().catch((e) => ez.fail(e));
})();
