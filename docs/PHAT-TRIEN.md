# Dành cho người phát triển

## Chạy thử

Cần Node.js 20 trở lên.

```bash
npm install
npm start
```

## Tạo file cài đặt

```bash
npm run dist:win   # .exe  (chạy trên Windows)
npm run dist:mac   # .dmg  (chạy trên Mac)
npm run dist:linux # .AppImage và .deb  (chạy trên Linux)
```

File nằm trong thư mục `dist/`. Cũng có thể để GitHub tự build: vào tab **Actions → Build → Run workflow**
(chỉ tạo file build, không đăng bản phát hành).

## Phát hành bản mới

1. Sửa code, đổi `"version"` trong `package.json` (ví dụ `0.1.5` → `0.2.0`), commit và push.
2. Tạo tag trùng số version, có chữ `v` đầu: GitHub Desktop → **History** → chuột phải commit → **Create Tag…** → `v0.2.0`,
   rồi **Push origin** (hoặc `git tag v0.2.0 && git push origin v0.2.0`).
3. Tab **Actions** tự build Windows + Mac + Linux và đăng lên **Releases** (file cài + `latest.yml` + `latest-mac.yml` + `latest-linux.yml`).
4. Người dùng nhận bản mới qua tính năng cập nhật trong app.

Lưu ý:

- Tự cập nhật cần repo **public**.
- Repo cần bật **Settings → Actions → General → Workflow permissions → Read and write**.
- Tag phải là `v<version>` đúng bằng `version` trong `package.json`; tag gõ sai (ví dụ thiếu chữ `v`) sẽ không kích hoạt workflow.
- App chưa ký số nên bản Mac chỉ mở trang Releases thay vì tự cài. Linux: AppImage tự cập nhật, `.deb` chỉ mở trang Releases.

## Cấu trúc

```
src/main.js      tiến trình chính: cửa sổ, menu, lưu site, hàng đợi truyền, cập nhật
src/remote.js    lớp kết nối chung cho FTP / FTPS / SFTP
src/preload.js   cầu nối an toàn giữa giao diện và tiến trình chính
renderer/        giao diện (app.js: hai cột; actions.js: menu, phím tắt, hộp thoại; i18n*.js: bản dịch)
docs/            ảnh chụp dùng trong README
```

## Chưa kiểm tra

Đã test FTP và FTPS với server giả trên Linux (menu, nhấp đúp, file trùng, chmod, sửa file, tạm dừng, file ẩn, mở thư mục sau khi tải, đổi ngôn ngữ).
Bản Linux đã build thành công (AppImage + deb) và khởi động được trên màn hình ảo, nhưng chưa thử trên máy Linux có giao diện thật.
SFTP, chạy thật trên Windows 11 / macOS và độ chính xác của bản dịch chưa được kiểm tra kỹ.
