const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  lang: ipcRenderer.sendSync('i18n:lang'),
  sep: process.platform === 'win32' ? '\\' : '/',

  sites: { list: call('sites:list'), save: call('sites:save'), remove: call('sites:delete') },

  remote: {
    connect: call('remote:connect'),
    disconnect: call('remote:disconnect'),
    list: call('remote:list'),
    mkdir: call('remote:mkdir'),
    rename: call('remote:rename'),
    remove: call('remote:remove'),
    chmod: call('remote:chmod'),
    edit: call('remote:edit'),
  },

  local: {
    home: call('local:home'),
    list: call('local:list'),
    roots: call('local:roots'),
    join: call('local:join'),
    mkdir: call('local:mkdir'),
    rename: call('local:rename'),
    trash: call('local:trash'),
    open: call('local:open'),
    reveal: call('local:reveal'),
  },

  transfer: {
    upload: call('transfer:upload'),
    download: call('transfer:download'),
    cancel: call('transfer:cancel'),
    cancelAll: call('transfer:cancelAll'),
    pause: call('transfer:pause'),
    retry: call('transfer:retry'),
    clear: call('transfer:clear'),
    answer: call('transfer:answer'),
  },

  settings: { get: call('settings:get'), set: call('settings:set') },
  menu: { template: call('menu:template') },
  app: {
    version: call('app:version'),
    quit: call('app:quit'),
    openRepo: call('app:openRepo'),
    checkUpdate: call('app:checkUpdate'),
  },
  clipboard: { write: call('clipboard:write') },

  pickFile: call('dialog:pickFile'),
  pickFolder: call('dialog:pickFolder'),

  // Lấy đường dẫn thật của file kéo từ Finder / Explorer
  pathForFile: (file) => webUtils.getPathForFile(file),

  on: (channel, fn) => {
    const allowed = ['transfer:update', 'transfer:finished', 'transfer:ask', 'remote:status', 'menu:action', 'app:toast'];
    if (!allowed.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
