# ezFTP

Ứng dụng FTP / FTPS / SFTP cho **macOS** và **Windows 11**, giao diện dark hai cột (máy bên trái, server bên phải).
Viết bằng Electron, dùng cá nhân.

![ezFTP](docs/screenshot-main.png)

## Ảnh chụp

| Hiện file ẩn trên server | Hàng đợi truyền và nút mở thư mục |
|---|---|
| ![Hiện file ẩn](docs/screenshot-hidden-files.png) | ![Hàng đợi truyền](docs/screenshot-transfers.png) |

## Tính năng

- Giao thức: FTP, FTPS (TLS tường minh và ngầm định), SFTP (mật khẩu hoặc khoá SSH)
- Thanh menu kiểu FileZilla (Tệp, Chỉnh sửa, Xem, Truyền file, Server, Trợ giúp) và phím tắt
- Lưu nhiều site (mật khẩu mã hoá bằng Keychain / DPAPI) và **Kết nối nhanh** (`Ctrl/Cmd + K`)
- Nhấp đúp để mở thư mục (hoặc tải file về), kéo thả giữa hai cột và từ Finder / Explorer
- Hàng đợi truyền: tiến trình, tạm dừng, huỷ, thử lại, xoá mục đã xong
- Khi file đã tồn tại: hỏi ghi đè / ghi đè nếu mới hơn / đổi tên / bỏ qua (có "áp dụng cho tất cả"), hoặc đặt sẵn trong Cài đặt
- Sửa file trên server bằng app mặc định: lưu xong tự tải lên lại (`Ctrl/Cmd + E`)
- Phân quyền chmod, sao chép đường dẫn, hiện file ẩn, lọc theo tên mỗi cột
- Nút ẩn / hiện file ẩn riêng cho cột máy và cột server (nhớ lựa chọn)
- Tải xong có thông báo kèm nút **Mở thư mục chứa file** (cũng có trong hàng đợi)
- Đa ngôn ngữ: Tiếng Việt, English, 简体中文, 日本語, 한국어, Español, Français (Cài đặt → Ngôn ngữ, đổi ngay không cần khởi động lại)
- Tự nối lại khi mất kết nối, báo lỗi bằng tiếng Việt, kiểm tra bản cập nhật

## Phím tắt chính

`Ctrl/Cmd+K` kết nối nhanh · `Ctrl/Cmd+S` danh sách site · `F5` làm mới · `F2` đổi tên · `Delete` xoá ·
`Ctrl/Cmd+U` tải lên · `Ctrl/Cmd+D` tải về · `Ctrl/Cmd+E` sửa file · `Ctrl/Cmd+Shift+M` chmod ·
`Ctrl/Cmd+F` lọc · `Ctrl/Cmd+L` ô đường dẫn · `Ctrl/Cmd+,` cài đặt. Xem đủ ở **Trợ giúp → Phím tắt**.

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
```

File nằm trong thư mục `dist/`. Cũng có thể để GitHub tự build: vào tab **Actions → Build → Run workflow**,
hoặc đẩy một tag dạng `v0.1.0` để tạo luôn bản phát hành kèm file cài.

## Nâng cấp khi có bản mới

1. Sửa code, đổi `"version"` trong `package.json` (ví dụ `0.1.0` → `0.2.0`), commit và push.
2. Tạo tag trùng số version, có chữ `v` đầu: GitHub Desktop → **Repository → Create Tag…** → `v0.2.0`, rồi **Push origin**
   (hoặc `git tag v0.2.0 && git push origin v0.2.0`).
3. Tab **Actions** tự build Windows + Mac và đăng lên **Releases** (file cài + `latest.yml`).
4. Máy đã cài ezFTP: mở app (tự kiểm tra sau vài giây) hoặc **Trợ giúp → Kiểm tra bản cập nhật…**
   - **Windows**: tự tải, bấm đồng ý là tự cài và mở lại.
   - **Mac**: app chưa ký nên chỉ mở trang Releases; tải `.dmg` mới, kéo ezFTP vào Applications đè lên bản cũ.
5. Cài đè lên bản cũ luôn giữ nguyên site đã lưu và cài đặt.

Lưu ý: tự cập nhật cần repo **public**. Nếu để private thì cứ tải bản mới ở Releases rồi cài đè thủ công.

## Lưu ý khi cài (vì app chưa ký)

- **Mac**: nếu báo "đã hỏng" hoặc "không xác định được nhà phát triển", chuột phải vào app → **Mở**,
  hoặc chạy `xattr -cr "/Applications/ezFTP.app"`.
- **Windows**: SmartScreen hiện cảnh báo xanh → **More info → Run anyway**.

## Cấu trúc

```
src/main.js      tiến trình chính: cửa sổ, menu, lưu site, hàng đợi truyền, cập nhật
src/remote.js    lớp kết nối chung cho FTP / FTPS / SFTP
src/preload.js   cầu nối an toàn giữa giao diện và tiến trình chính
renderer/        giao diện (app.js: hai cột; actions.js: menu, phím tắt, hộp thoại; i18n*.js: bản dịch)
```

## Chưa kiểm tra

Đã test FTP và FTPS với server giả trên Linux (menu, nhấp đúp, file trùng, chmod, sửa file, tạm dừng). SFTP, chạy thật trên Windows 11 / macOS, tự cập nhật và workflow phát hành chưa được kiểm tra.
