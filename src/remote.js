// Lớp kết nối chung cho FTP / FTPS / SFTP.
// Mọi phương thức nhận đường dẫn tuyệt đối trên server (dùng dấu /).
const ftp = require('basic-ftp');
const SftpClient = require('ssh2-sftp-client');
const fs = require('fs');
const path = require('path');

const posix = path.posix;

class RemoteClient {
  constructor(site) {
    this.site = site;
    this.kind = site.protocol === 'sftp' ? 'sftp' : 'ftp';
    this.client = null;
    this.queue = Promise.resolve(); // basic-ftp chỉ chạy 1 lệnh một lúc → xếp hàng
    this.closed = false;
  }

  // Chạy lần lượt từng thao tác
  run(fn) {
    const p = this.queue.then(() => fn());
    this.queue = p.catch(() => {});
    return p;
  }

  async connect() {
    const s = this.site;
    if (this.kind === 'sftp') {
      this.client = new SftpClient();
      const opts = {
        host: s.host,
        port: Number(s.port) || 22,
        username: s.user,
        readyTimeout: 20000,
      };
      if (s.keyPath) {
        opts.privateKey = fs.readFileSync(s.keyPath);
        if (s.password) opts.passphrase = s.password;
      } else {
        opts.password = s.password;
      }
      await this.client.connect(opts);
    } else {
      this.client = new ftp.Client(30000);
      let secure = false;
      if (s.protocol === 'ftps') secure = true;
      if (s.protocol === 'ftps-implicit') secure = 'implicit';
      await this.client.access({
        host: s.host,
        port: Number(s.port) || (secure === 'implicit' ? 990 : 21),
        user: s.user || 'anonymous',
        password: s.password || '',
        secure,
        secureOptions: secure ? { rejectUnauthorized: !s.ignoreCert } : undefined,
      });
    }
  }

  async home() {
    return this.run(async () => {
      if (this.kind === 'sftp') return await this.client.cwd();
      return await this.client.pwd();
    });
  }

  async list(dir) {
    return this.run(async () => {
      if (this.kind === 'sftp') {
        const items = await this.client.list(dir);
        return items.map((i) => ({
          name: i.name,
          isDir: i.type === 'd',
          isLink: i.type === 'l',
          size: i.size,
          mtime: i.modifyTime || null,
        }));
      }
      const items = await this.client.list(dir);
      return items
        .filter((i) => i.name !== '.' && i.name !== '..')
        .map((i) => ({
          name: i.name,
          isDir: i.isDirectory,
          isLink: i.isSymbolicLink,
          size: i.size,
          mtime: i.modifiedAt ? i.modifiedAt.getTime() : null,
          mtimeRaw: i.rawModifiedAt || '',
        }));
    });
  }

  async mkdir(dir) {
    return this.run(async () => {
      if (this.kind === 'sftp') {
        const exists = await this.client.exists(dir);
        if (!exists) await this.client.mkdir(dir, true);
        return;
      }
      await this.client.ensureDir(dir);
    });
  }

  async rename(from, to) {
    return this.run(() => this.client.rename(from, to));
  }

  async remove(target, isDir) {
    return this.run(async () => {
      if (this.kind === 'sftp') {
        if (isDir) return this.client.rmdir(target, true);
        return this.client.delete(target);
      }
      if (isDir) return this.client.removeDir(target);
      return this.client.remove(target);
    });
  }

  // mode: chuỗi bát phân như '755' hoặc '0644'
  async chmod(target, mode) {
    if (!/^[0-7]{3,4}$/.test(mode)) throw new Error(require('../renderer/i18n.js').t('Quyền không hợp lệ. Nhập dạng 755 hoặc 644.'));
    return this.run(async () => {
      if (this.kind === 'sftp') return this.client.chmod(target, parseInt(mode, 8));
      await this.client.send(`SITE CHMOD ${mode} ${target}`);
    });
  }

  async uploadFile(local, remote, onBytes) {
    return this.run(async () => {
      if (this.kind === 'sftp') {
        return this.client.fastPut(local, remote, {
          step: (done) => onBytes && onBytes(done),
        });
      }
      this.client.trackProgress((info) => onBytes && onBytes(info.bytes));
      try {
        await this.client.uploadFrom(local, remote);
      } finally {
        this.client.trackProgress();
      }
    });
  }

  async downloadFile(remote, local, onBytes) {
    return this.run(async () => {
      if (this.kind === 'sftp') {
        return this.client.fastGet(remote, local, {
          step: (done) => onBytes && onBytes(done),
        });
      }
      this.client.trackProgress((info) => onBytes && onBytes(info.bytes));
      try {
        await this.client.downloadTo(local, remote);
      } finally {
        this.client.trackProgress();
      }
    });
  }

  // Liệt kê đệ quy toàn bộ file trong một thư mục trên server
  async walk(dir) {
    const out = [];
    const dirs = [];
    const visit = async (d, rel) => {
      dirs.push(rel);
      const items = await this.list(d);
      for (const it of items) {
        const full = posix.join(d, it.name);
        const r = rel ? posix.join(rel, it.name) : it.name;
        if (it.isDir) await visit(full, r);
        else out.push({ remote: full, rel: r, size: it.size || 0, mtime: it.mtime || null });
      }
    };
    await visit(dir, '');
    return { files: out, dirs };
  }

  async close() {
    this.closed = true;
    try {
      if (this.kind === 'sftp') await this.client.end();
      else this.client.close();
    } catch (_) {}
  }
}

module.exports = { RemoteClient };
