const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, nativeTheme, Menu } = require('electron');

nativeTheme.themeSource = 'dark';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { RemoteClient } = require('./remote');
const I18N = require('../renderer/i18n.js');
const t = (k, v) => I18N.t(k, v);

const posix = path.posix;
const isMac = process.platform === 'darwin';

let win = null;

// ───────────────────────── Lưu site ─────────────────────────
const sitesFile = () => path.join(app.getPath('userData'), 'sites.json');

function encrypt(text) {
  if (!text) return '';
  if (safeStorage.isEncryptionAvailable()) {
    return 'enc:' + safeStorage.encryptString(text).toString('base64');
  }
  return 'b64:' + Buffer.from(text, 'utf8').toString('base64');
}
function decrypt(stored) {
  if (!stored) return '';
  try {
    if (stored.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    if (stored.startsWith('b64:')) return Buffer.from(stored.slice(4), 'base64').toString('utf8');
  } catch (_) {}
  return '';
}

function readSites() {
  try {
    return JSON.parse(fs.readFileSync(sitesFile(), 'utf8'));
  } catch (_) {
    return [];
  }
}
function writeSites(list) {
  fs.mkdirSync(path.dirname(sitesFile()), { recursive: true });
  fs.writeFileSync(sitesFile(), JSON.stringify(list, null, 2));
}
// Bản gửi cho giao diện: không bao giờ gửi mật khẩu
function publicSite(s) {
  const { password, ...rest } = s;
  return { ...rest, hasPassword: !!password };
}

ipcMain.handle('sites:list', () => readSites().map(publicSite));

ipcMain.handle('sites:save', (_e, site) => {
  const list = readSites();
  const idx = list.findIndex((s) => s.id === site.id);
  const prev = idx >= 0 ? list[idx] : null;
  const record = {
    id: site.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: site.name || site.host,
    protocol: site.protocol || 'ftp',
    host: site.host,
    port: site.port || '',
    user: site.user || '',
    remotePath: site.remotePath || '',
    localPath: site.localPath || '',
    keyPath: site.keyPath || '',
    ignoreCert: !!site.ignoreCert,
    color: site.color || '',
    // Ô mật khẩu để trống khi sửa = giữ mật khẩu cũ
    password: site.password != null && site.password !== '' ? encrypt(site.password) : prev ? prev.password : '',
  };
  if (site.clearPassword) record.password = '';
  if (idx >= 0) list[idx] = record;
  else list.push(record);
  writeSites(list);
  return publicSite(record);
});

ipcMain.handle('sites:delete', (_e, id) => {
  writeSites(readSites().filter((s) => s.id !== id));
  return true;
});

// ───────────────────────── Kết nối server ─────────────────────────
let session = null; // { site, browse: RemoteClient, transfer: RemoteClient|null }

function siteWithSecret(id) {
  const s = readSites().find((x) => x.id === id);
  if (!s) throw new Error(t('Không tìm thấy site'));
  return { ...s, password: decrypt(s.password) };
}

function friendlyError(err) {
  const m = String((err && err.message) || err);
  if (/ECONNREFUSED/.test(m)) return t('Server từ chối kết nối. Kiểm tra host và cổng.');
  if (/ENOTFOUND|EAI_AGAIN/.test(m)) return t('Không tìm thấy host. Kiểm tra lại địa chỉ.');
  if (/ETIMEDOUT|Timeout/i.test(m)) return t('Hết thời gian chờ. Server không phản hồi.');
  if (/530|auth|Authentication|password/i.test(m)) return t('Sai tên đăng nhập hoặc mật khẩu.');
  if (/certificate|self.signed|CERT/i.test(m)) return t('Chứng chỉ TLS không hợp lệ. Bật "Bỏ qua lỗi chứng chỉ" nếu bạn tin server này.');
  if (/550/.test(m)) return t('Không có quyền hoặc không tồn tại: {m}', { m: m.replace(/^550\s*/, '') });
  return m;
}

async function browse(fn) {
  if (!session) throw new Error(t('Chưa kết nối'));
  try {
    return await fn(session.browse);
  } catch (err) {
    // Mất kết nối → nối lại 1 lần rồi thử lại
    const c = session.browse.client;
    const dropped = (c && c.closed) || /not connected|No SFTP|closed|ECONNRESET|Client is closed/i.test(String(err.message));
    if (!dropped) throw err;
    const fresh = new RemoteClient(session.site);
    await fresh.connect();
    session.browse = fresh;
    sendStatus('reconnected');
    return await fn(session.browse);
  }
}

function sendStatus(state, extra = {}) {
  if (win && !win.isDestroyed()) win.webContents.send('remote:status', { state, ...extra });
}

// Kết nối nhanh: nhận trực tiếp một object (không lưu), hoặc id của site đã lưu
function tempSite(o) {
  const proto = ['ftp', 'ftps', 'ftps-implicit', 'sftp'].includes(o.protocol) ? o.protocol : 'ftp';
  return {
    id: 'temp', name: String(o.host || ''), protocol: proto, host: String(o.host || '').trim(),
    port: o.port || '', user: o.user || '', password: o.password || '', ignoreCert: !!o.ignoreCert,
    remotePath: o.remotePath || '', keyPath: '', localPath: '',
  };
}

ipcMain.handle('remote:connect', async (_e, arg) => {
  await disconnect();
  const site = typeof arg === 'string' ? siteWithSecret(arg) : tempSite(arg || {});
  if (!site.host) throw new Error(t('Chưa nhập host.'));
  const client = new RemoteClient(site);
  try {
    await client.connect();
  } catch (err) {
    throw new Error(friendlyError(err));
  }
  session = { site, browse: client, transfer: null };
  let home = '/';
  try {
    home = site.remotePath || (await client.home()) || '/';
  } catch (_) {}
  sendStatus('connected', { site: publicSite(site) });
  return { home, site: publicSite(site) };
});

async function disconnect() {
  if (!session) return;
  const s = session;
  session = null;
  // Huỷ các lượt truyền đang chờ
  for (const j of jobs) if (j.status === 'queued' || j.status === 'running') j.status = 'cancelled';
  for (const [id, a] of pendingAsks) { pendingAsks.delete(id); a.res(null); }
  stopEditors();
  pushJobs();
  await s.browse.close();
  if (s.transfer) await s.transfer.close();
  sendStatus('disconnected');
}
ipcMain.handle('remote:disconnect', () => disconnect());

const wrap = (fn) => async (...args) => {
  try {
    return await fn(...args);
  } catch (err) {
    throw new Error(friendlyError(err));
  }
};

ipcMain.handle('remote:list', wrap((_e, dir) => browse((c) => c.list(dir))));
ipcMain.handle('remote:chmod', wrap((_e, p, mode) => browse((c) => c.chmod(p, String(mode)))));
ipcMain.handle('remote:mkdir', wrap((_e, dir) => browse((c) => c.mkdir(dir))));
ipcMain.handle('remote:rename', wrap((_e, a, b) => browse((c) => c.rename(a, b))));
ipcMain.handle(
  'remote:remove',
  wrap(async (_e, items) => {
    for (const it of items) await browse((c) => c.remove(it.path, it.isDir));
  })
);

// ───────────────────────── Máy tính (local) ─────────────────────────
ipcMain.handle('local:home', () => os.homedir());

ipcMain.handle('local:list', async (_e, dir) => {
  const names = await fs.promises.readdir(dir);
  const items = [];
  for (const name of names) {
    if (name === '.DS_Store' || name === 'desktop.ini' || name === 'Thumbs.db') continue;
    const full = path.join(dir, name);
    try {
      const st = await fs.promises.stat(full);
      items.push({ name, path: full, isDir: st.isDirectory(), size: st.size, mtime: st.mtimeMs, hidden: name.startsWith('.') });
    } catch (_) {
      // file hỏng link / không có quyền → bỏ qua
    }
  }
  const parent = path.dirname(dir);
  return { dir, parent: parent !== dir ? parent : null, items };
});

ipcMain.handle('local:roots', async () => {
  if (process.platform !== 'win32') return [];
  const roots = [];
  for (const l of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const r = l + ':\\';
    try {
      await fs.promises.access(r);
      roots.push(r);
    } catch (_) {}
  }
  return roots;
});

ipcMain.handle('local:join', (_e, ...p) => path.join(...p));
ipcMain.handle('local:mkdir', (_e, dir) => fs.promises.mkdir(dir, { recursive: true }));
ipcMain.handle('local:rename', (_e, a, b) => fs.promises.rename(a, b));
// Xoá trên máy = cho vào Thùng rác, lấy lại được
ipcMain.handle('local:trash', async (_e, paths) => {
  for (const p of paths) await shell.trashItem(p);
});
ipcMain.handle('local:open', (_e, p) => shell.openPath(p));
ipcMain.handle('local:reveal', (_e, p) => shell.showItemInFolder(p));

ipcMain.handle('dialog:pickFile', async (_e, title) => {
  const r = await dialog.showOpenDialog(win, { title, properties: ['openFile', 'showHiddenFiles'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('dialog:pickFolder', async (_e, title) => {
  const r = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

// ───────────────────────── Cài đặt ─────────────────────────
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const settings = { overwrite: 'ask', checkUpdates: true, language: 'vi' };
try {
  Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile(), 'utf8')));
} catch (_) {}

I18N.setLang(settings.language);
ipcMain.on('i18n:lang', (e) => { e.returnValue = settings.language; });
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, patch) => {
  if (patch && ['ask', 'overwrite', 'skip', 'newer'].includes(patch.overwrite)) settings.overwrite = patch.overwrite;
  if (patch && typeof patch.checkUpdates === 'boolean') settings.checkUpdates = patch.checkUpdates;
  if (patch && I18N.valid(patch.language) && patch.language !== settings.language) {
    settings.language = patch.language;
    I18N.setLang(settings.language);
    if (isMac) buildNativeMenu();
  }
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  queuePolicy = null;
  return settings;
});

// ───────────────────────── Hàng đợi truyền file ─────────────────────────
let jobs = [];
let running = false;
let paused = false;
let queuePolicy = null; // lựa chọn "áp dụng cho tất cả" khi hỏi file trùng
let pushTimer = null;
const pendingAsks = new Map(); // id → { res, jobId }
let askSeq = 0;

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function pushJobs() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    send('transfer:update', {
      paused,
      jobs: jobs.map(({ id, direction, name, total, done, status, error, files, filesDone, target, reveal, isDir }) => ({
        id, direction, name, total, done, status, error, files, filesDone, target, reveal, isDir,
      })),
    });
  }, 80);
}

let jobSeq = 0;
function addJob(job) {
  jobs.push({ id: ++jobSeq, total: 0, done: 0, files: 0, filesDone: 0, status: 'queued', ...job });
  pushJobs();
  runQueue();
}

async function transferClient() {
  if (!session) throw new Error(t('Chưa kết nối'));
  if (session.transfer && !session.transfer.closed) return session.transfer;
  const c = new RemoteClient(session.site);
  await c.connect();
  session.transfer = c;
  return c;
}

async function walkLocal(root) {
  const files = [];
  const dirs = [''];
  const visit = async (d, rel) => {
    for (const name of await fs.promises.readdir(d)) {
      if (name === '.DS_Store' || name === 'Thumbs.db') continue;
      const full = path.join(d, name);
      const r = rel ? posix.join(rel, name) : name;
      const st = await fs.promises.stat(full);
      if (st.isDirectory()) {
        dirs.push(r);
        await visit(full, r);
      } else files.push({ local: full, rel: r, size: st.size, mtime: st.mtimeMs });
    }
  };
  await visit(root, '');
  return { files, dirs };
}

// ── Xử lý file đã tồn tại ở nơi nhận ──
async function existingAt(job, c, dst) {
  if (job.direction === 'up') {
    const dir = posix.dirname(dst);
    let list = job.dirCache.get(dir);
    if (!list) {
      try { list = await c.list(dir); } catch (_) { list = []; }
      job.dirCache.set(dir, list);
    }
    const it = list.find((i) => i.name === posix.basename(dst));
    return it ? { size: it.size || 0, mtime: it.mtime || null, isDir: it.isDir } : null;
  }
  try {
    const st = await fs.promises.stat(dst);
    return { size: st.size, mtime: st.mtimeMs, isDir: st.isDirectory() };
  } catch (_) {
    return null;
  }
}

function askConflict(job, f, ex) {
  return new Promise((res) => {
    const id = ++askSeq;
    pendingAsks.set(id, { res, jobId: job.id });
    send('transfer:ask', {
      id, direction: job.direction, name: path.basename(f.dst),
      size: f.size, mtime: f.mtime, exSize: ex.size, exMtime: ex.mtime,
    });
  });
}
ipcMain.handle('transfer:answer', (_e, id, ans) => {
  const a = pendingAsks.get(id);
  if (a) {
    pendingAsks.delete(id);
    a.res(ans);
  }
});

async function decide(job, f, ex) {
  let policy = queuePolicy || settings.overwrite;
  if (policy === 'ask') {
    const ans = await askConflict(job, f, ex);
    if (!ans || !['overwrite', 'skip', 'newer', 'rename'].includes(ans.action)) return 'cancel';
    if (ans.all) queuePolicy = ans.action;
    policy = ans.action;
  }
  if (policy === 'newer') {
    if (f.mtime && ex.mtime) return f.mtime - ex.mtime > 2000 ? 'overwrite' : 'skip';
    return f.size !== ex.size ? 'overwrite' : 'skip';
  }
  return policy; // overwrite | skip | rename
}

async function freeName(job, dst) {
  const pp = job.direction === 'up' ? posix : path;
  const ext = pp.extname(dst);
  const stem = dst.slice(0, dst.length - ext.length);
  for (let i = 1; i < 1000; i++) {
    const cand = `${stem} (${i})${ext}`;
    if (!(await existingAt(job, job.client, cand))) return cand;
  }
  throw new Error(t('Không tìm được tên trống cho {name}', { name: path.basename(dst) }));
}

// Trả về 'done' | 'skipped' | 'cancel'
async function transferOne(job, c, f, onBytes) {
  let dst = f.dst;
  const ex = await existingAt(job, c, dst);
  if (ex) {
    if (ex.isDir) throw new Error(t('"{name}" đã tồn tại và là một thư mục.', { name: path.basename(dst) }));
    const act = await decide(job, f, ex);
    if (act === 'cancel') return 'cancel';
    if (act === 'skip') return 'skipped';
    if (act === 'rename') {
      dst = await freeName(job, dst);
      if (job.direction === 'down' && !job.isDir) job.reveal = dst;
    }
  }
  if (job.direction === 'up') {
    await c.uploadFile(f.src, dst, onBytes);
    job.dirCache.delete(posix.dirname(dst));
  } else {
    await fs.promises.mkdir(path.dirname(dst), { recursive: true });
    await c.downloadFile(f.src, dst, onBytes);
  }
  return 'done';
}

async function runJob(job) {
  const c = await transferClient();
  job.client = c;
  job.dirCache = new Map();
  let files = [];
  if (job.direction === 'up') {
    const st = await fs.promises.stat(job.local);
    if (st.isDirectory()) {
      const base = posix.join(job.remoteDir, path.basename(job.local));
      const w = await walkLocal(job.local);
      for (const d of w.dirs) await c.mkdir(d ? posix.join(base, d) : base);
      files = w.files.map((x) => ({ src: x.local, dst: posix.join(base, x.rel), size: x.size, mtime: x.mtime }));
    } else {
      files = [{ src: job.local, dst: posix.join(job.remoteDir, path.basename(job.local)), size: st.size, mtime: st.mtimeMs }];
    }
  } else {
    const name = posix.basename(job.remote);
    if (job.isDir) {
      const base = path.join(job.localDir, name);
      job.reveal = base;
      const w = await c.walk(job.remote);
      for (const d of w.dirs) await fs.promises.mkdir(d ? path.join(base, ...d.split('/')) : base, { recursive: true });
      files = w.files.map((x) => ({ src: x.remote, dst: path.join(base, ...x.rel.split('/')), size: x.size, mtime: x.mtime }));
    } else {
      job.reveal = path.join(job.localDir, name);
      files = [{ src: job.remote, dst: path.join(job.localDir, name), size: job.size || 0, mtime: job.mtime || null }];
    }
  }
  job.total = files.reduce((a, f) => a + f.size, 0);
  job.files = files.length;
  pushJobs();

  let base = 0;
  for (const f of files) {
    if (job.status === 'cancelled') return;
    const r = await transferOne(job, c, f, (b) => {
      job.done = base + b;
      pushJobs();
    });
    if (r === 'cancel') {
      job.status = 'cancelled';
      return;
    }
    base += f.size;
    job.done = base;
    job.filesDone++;
    pushJobs();
  }
}

async function runQueue() {
  if (running) return;
  running = true;
  try {
    let job;
    while (session && !paused && (job = jobs.find((j) => j.status === 'queued'))) {
      job.status = 'running';
      pushJobs();
      try {
        await runJob(job);
        if (job.status === 'running') job.status = 'done';
      } catch (err) {
        if (job.status !== 'cancelled') {
          job.status = 'error';
          job.error = friendlyError(err);
        }
        // Kết nối truyền có thể đã hỏng → bỏ, lần sau tạo mới
        if (session && session.transfer) {
          await session.transfer.close();
          session.transfer = null;
        }
      }
      job.client = null;
      pushJobs();
      if (job.status === 'done') send('transfer:finished', { direction: job.direction, target: job.target });
    }
    if (!jobs.some((j) => j.status === 'queued' || j.status === 'running')) queuePolicy = null;
  } finally {
    running = false;
  }
}

ipcMain.handle('transfer:upload', (_e, localPaths, remoteDir) => {
  if (!session) throw new Error(t('Chưa kết nối'));
  for (const p of localPaths) addJob({ direction: 'up', local: p, remoteDir, name: path.basename(p), target: remoteDir });
});

ipcMain.handle('transfer:download', (_e, items, localDir) => {
  if (!session) throw new Error(t('Chưa kết nối'));
  for (const it of items)
    addJob({ direction: 'down', remote: it.path, isDir: it.isDir, size: it.size, mtime: it.mtime, localDir, name: posix.basename(it.path), target: localDir });
});

async function cancelJob(job) {
  const wasRunning = job.status === 'running';
  job.status = 'cancelled';
  for (const [id, a] of pendingAsks) if (a.jobId === job.id) { pendingAsks.delete(id); a.res(null); }
  // Cắt kết nối truyền để dừng ngay file đang chạy
  if (wasRunning && session && session.transfer) {
    await session.transfer.close();
    session.transfer = null;
  }
}

ipcMain.handle('transfer:cancel', async (_e, id) => {
  const job = jobs.find((j) => j.id === id);
  if (job) await cancelJob(job);
  pushJobs();
});

ipcMain.handle('transfer:cancelAll', async () => {
  for (const j of jobs) if (j.status === 'queued' || j.status === 'running') await cancelJob(j);
  pushJobs();
});

ipcMain.handle('transfer:pause', (_e, value) => {
  paused = !!value;
  pushJobs();
  if (!paused) runQueue();
  return paused;
});

ipcMain.handle('transfer:retry', (_e, id) => {
  const job = jobs.find((j) => j.id === id);
  if (job && (job.status === 'error' || job.status === 'cancelled')) {
    Object.assign(job, { status: 'queued', error: null, done: 0, filesDone: 0 });
    pushJobs();
    runQueue();
  }
});

ipcMain.handle('transfer:clear', () => {
  jobs = jobs.filter((j) => j.status === 'queued' || j.status === 'running');
  pushJobs();
});

// ───────────────────────── Sửa file trên server ─────────────────────────
// Tải về thư mục tạm → mở bằng app mặc định → mỗi lần lưu thì tự tải lên lại.
const editors = new Set(); // { dir, watcher, timer }

function stopEditors() {
  for (const e of editors) {
    try { e.watcher.close(); } catch (_) {}
    clearTimeout(e.timer);
    fs.rm(e.dir, { recursive: true, force: true }, () => {});
  }
  editors.clear();
}

ipcMain.handle(
  'remote:edit',
  wrap(async (_e, remotePath) => {
    const c = await transferClient();
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ezftp-'));
    const name = posix.basename(remotePath);
    const local = path.join(dir, name);
    await c.downloadFile(remotePath, local);
    const err = await shell.openPath(local);
    if (err) throw new Error(t('Không mở được file: {err}', { err }));
    const ed = { dir, timer: null, watcher: null };
    let last = (await fs.promises.stat(local)).mtimeMs;
    ed.watcher = fs.watch(dir, () => {
      clearTimeout(ed.timer);
      ed.timer = setTimeout(async () => {
        try {
          const st = await fs.promises.stat(local);
          if (st.mtimeMs === last) return;
          last = st.mtimeMs;
          const tc = await transferClient();
          await tc.uploadFile(local, remotePath, () => {});
          send('app:toast', { msg: t('Đã lưu {name} lên server.', { name }) });
          send('transfer:finished', { direction: 'up', target: posix.dirname(remotePath) });
        } catch (e2) {
          send('app:toast', { msg: t('Không tải lại {name} lên được: {err}', { name, err: friendlyError(e2) }), type: 'err' });
        }
      }, 700);
    });
    editors.add(ed);
    return true;
  })
);

// ───────────────────────── Menu ─────────────────────────
const REPO_URL = 'https://github.com/binhleh/ezFTP';

const MENU = [
  { label: 'Tệp', items: [
    { id: 'sites', label: 'Quản lý site…', accel: 'CmdOrCtrl+S' },
    { id: 'quick', label: 'Kết nối nhanh…', accel: 'CmdOrCtrl+K' },
    { id: 'disconnect', label: 'Ngắt kết nối', accel: 'CmdOrCtrl+D' },
    { type: 'separator' },
    { id: 'settings', label: 'Cài đặt…', accel: 'CmdOrCtrl+,' },
    ...(isMac ? [] : [{ type: 'separator' }, { id: 'quit', label: 'Thoát', hint: 'Alt+F4' }]),
  ] },
  { label: 'Chỉnh sửa', items: [
    { id: 'select-all', label: 'Chọn tất cả', accel: 'CmdOrCtrl+A' },
    { id: 'rename', label: 'Đổi tên', hint: 'F2' },
    { id: 'delete', label: 'Xoá', hint: 'Del' },
    { id: 'new-folder', label: 'Thư mục mới…', accel: 'CmdOrCtrl+Shift+N' },
    { type: 'separator' },
    { id: 'edit-file', label: 'Sửa file trên server', accel: 'CmdOrCtrl+E' },
    { id: 'chmod', label: 'Phân quyền (chmod)…', accel: 'CmdOrCtrl+Shift+M' },
    { id: 'copy-path', label: 'Sao chép đường dẫn', accel: 'CmdOrCtrl+Shift+C' },
  ] },
  { label: 'Xem', items: [
    { id: 'hidden', label: 'Hiện / ẩn file ẩn', accel: 'CmdOrCtrl+Shift+H' },
    { id: 'refresh', label: 'Làm mới', accel: 'CmdOrCtrl+R', hint: 'F5' },
    { id: 'filter', label: 'Lọc theo tên', accel: 'CmdOrCtrl+F' },
    { id: 'queue', label: 'Hiện / ẩn hàng đợi truyền', accel: 'CmdOrCtrl+Shift+T' },
  ] },
  { label: 'Truyền file', items: [
    { id: 'upload', label: 'Tải lên server', accel: 'CmdOrCtrl+U' },
    { id: 'download', label: 'Tải về máy', accel: 'CmdOrCtrl+J' },
    { type: 'separator' },
    { id: 'pause-queue', label: 'Tạm dừng / tiếp tục hàng đợi' },
    { id: 'cancel-all', label: 'Huỷ tất cả' },
    { id: 'clear-done', label: 'Xoá mục đã xong' },
  ] },
  { label: 'Server', items: [
    { id: 'goto', label: 'Đi tới đường dẫn…', accel: 'CmdOrCtrl+L' },
    { id: 'up', label: 'Lên thư mục cha', hint: 'Backspace' },
    { id: 'home', label: 'Về thư mục mở đầu' },
  ] },
  { label: 'Trợ giúp', items: [
    { id: 'shortcuts', label: 'Phím tắt' },
    { id: 'update', label: 'Kiểm tra bản cập nhật…' },
    { id: 'repo', label: 'Trang GitHub của ezFTP' },
    { id: 'about', label: 'Giới thiệu ezFTP' },
  ] },
];
const translateMenu = () =>
  MENU.map((g) => ({ label: t(g.label), items: g.items.map((it) => (it.label ? { ...it, label: t(it.label) } : it)) }));
ipcMain.handle('menu:template', () => translateMenu());

function buildNativeMenu() {
  const conv = (it) =>
    it.type === 'separator'
      ? { type: 'separator' }
      : { label: it.label, accelerator: it.accel, click: () => send('menu:action', it.id) };
  const tpl = [
    { role: 'appMenu' },
    ...translateMenu().map((m) => ({ label: m.label, submenu: m.items.map(conv) })),
    { role: 'windowMenu' },
  ];
  // Cho phép cắt / dán trong các ô nhập
  tpl[2].submenu.push({ type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' });
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

// ───────────────────────── Ứng dụng / cập nhật ─────────────────────────
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('app:openRepo', () => shell.openExternal(REPO_URL));
ipcMain.handle('app:checkUpdate', () => checkUpdate(true));
ipcMain.handle('clipboard:write', (_e, text) => require('electron').clipboard.writeText(String(text)));

let updating = false;
async function checkUpdate(manual) {
  const info = (message, detail) =>
    manual ? dialog.showMessageBox(win, { type: 'info', message, detail, buttons: [t('Đóng')] }) : null;
  if (!app.isPackaged) return info(t('Đang chạy bản phát triển'), t('Chỉ bản đã cài mới kiểm tra được cập nhật.'));
  if (updating) return;
  let autoUpdater;
  try {
    autoUpdater = require('electron-updater').autoUpdater;
  } catch (_) {
    return info(t('Không kiểm tra được bản mới'), t('Thiếu thành phần cập nhật.'));
  }
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  try {
    const r = await autoUpdater.checkForUpdates();
    if (!r || !r.isUpdateAvailable) return info(t('Bạn đang dùng bản mới nhất'), `ezFTP ${app.getVersion()}`);
    const v = r.updateInfo.version;
    // Mac chưa ký, hoặc Linux cài bằng .deb thì không tự cài được → mở trang tải
    if (isMac || (process.platform === 'linux' && !process.env.APPIMAGE)) {
      const a = await dialog.showMessageBox(win, {
        type: 'info', message: t('Có bản mới ezFTP {v}', { v }), detail: t('Bạn đang dùng {cur}. Mở trang tải về?', { cur: app.getVersion() }),
        buttons: [t('Mở trang tải'), t('Để sau')], defaultId: 0, cancelId: 1,
      });
      if (a.response === 0) shell.openExternal(REPO_URL + '/releases/latest');
      return;
    }
    const a = await dialog.showMessageBox(win, {
      type: 'info', message: t('Có bản mới ezFTP {v}', { v }), detail: t('Bạn đang dùng {cur}. Tải và cài bản mới?', { cur: app.getVersion() }),
      buttons: [t('Cập nhật'), t('Để sau')], defaultId: 0, cancelId: 1,
    });
    if (a.response !== 0) return;
    updating = true;
    send('app:toast', { msg: t('Đang tải bản cập nhật…') });
    autoUpdater.once('update-downloaded', async () => {
      updating = false;
      const b = await dialog.showMessageBox(win, {
        type: 'info', message: t('Đã tải xong bản cập nhật'), detail: t('Khởi động lại để cài đặt?'),
        buttons: [t('Khởi động lại'), t('Để sau')], defaultId: 0, cancelId: 1,
      });
      if (b.response === 0) {
        stopEditors();
        autoUpdater.quitAndInstall(true, true);
      }
    });
    await autoUpdater.downloadUpdate();
  } catch (err) {
    updating = false;
    const msg = String((err && err.message) || err);
    const hint = /404|latest\.yml|Cannot find|401|403/i.test(msg)
      ? t('\n\nNếu repo GitHub đang để private thì app không đọc được bản phát hành. Cần để public, hoặc cập nhật thủ công bằng cách cài đè bản mới.')
      : '';
    return info(t('Không kiểm tra được bản mới'), msg.split('\n')[0].slice(0, 300) + hint);
  }
}

// ───────────────────────── Cửa sổ ─────────────────────────
function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 560,
    title: 'ezFTP',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0f1014',
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 18, y: 20 },
    titleBarOverlay: isMac ? undefined : { color: '#0f1014', symbolColor: '#ececef', height: 58 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // Không cho mở trang lạ trong app
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (isMac) buildNativeMenu();
  else Menu.setApplicationMenu(null);
  if (settings.checkUpdates) setTimeout(() => checkUpdate(false), 8000);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', async () => {
  stopEditors();
  await disconnect();
  if (!isMac) app.quit();
});
app.on('before-quit', stopEditors);
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
