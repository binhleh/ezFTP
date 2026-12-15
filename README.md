# ezFTP

Ứng dụng FTP / FTPS / SFTP cho **macOS**, **Windows 11** và **Linux**, giao diện dark hai cột (máy bên trái, server bên phải).
Viết bằng Electron.

![ezFTP](docs/screenshot-main.png)

## Ảnh chụp

| Hiện file ẩn trên server | Hàng đợi truyền và nút mở thư mục |
|---|---|
| ![Hiện file ẩn](docs/screenshot-hidden-files.png) | ![Hàng đợi truyền](docs/screenshot-transfers.png) |

## Tính năng

- Giao thức: FTP, FTPS (TLS tường minh và ngầm định), SFTP (mật khẩu hoặc khoá SSH)
- Thanh menu kiểu FileZilla (Tệp, Chỉnh sửa, Xem, Truyền file, Server, Trợ giúp) và phím tắt
- Lưu nhiều site (mật khẩu mã hoá bằng Keychain / DPAPI / kho khoá của Linux) và **Kết nối nhanh** (`Ctrl/Cmd + K`)
- Nhấp đúp để mở thư mục (hoặc tải file về), kéo thả giữa hai cột và từ Finder / Explorer
- Hàng đợi truyền: tiến trình, tạm dừng, huỷ, thử lại, xoá mục đã xong
- Khi file đã tồn tại: hỏi ghi đè / ghi đè nếu mới hơn / đổi tên / bỏ qua (có "áp dụng cho tất cả"), hoặc đặt sẵn trong Cài đặt
- Sửa file trên server bằng app mặc định: lưu xong tự tải lên lại (`Ctrl/Cmd + E`)
- Phân quyền chmod, sao chép đường dẫn, hiện file ẩn, lọc theo tên mỗi cột
- Nút ẩn / hiện file ẩn riêng cho cột máy và cột server (nhớ lựa chọn)
- Tải xong có thông báo kèm nút **Mở thư mục chứa file** (cũng có trong hàng đợi)
- Đa ngôn ngữ: Tiếng Việt, English, 简体中文, 日本語, 한국어, Español, Français (Cài đặt → Ngôn ngữ, đổi ngay không cần khởi động lại)
- Tự nối lại khi mất kết nối, báo lỗi bằng tiếng Việt, tự cập nhật

## Phím tắt chính

`Ctrl/Cmd+K` kết nối nhanh · `Ctrl/Cmd+S` danh sách site · `F5` làm mới · `F2` đổi tên · `Delete` xoá ·
`Ctrl/Cmd+U` tải lên · `Ctrl/Cmd+D` tải về · `Ctrl/Cmd+E` sửa file · `Ctrl/Cmd+Shift+M` chmod ·
`Ctrl/Cmd+F` lọc · `Ctrl/Cmd+L` ô đường dẫn · `Ctrl/Cmd+,` cài đặt. Xem đủ ở **Trợ giúp → Phím tắt**.

## Cài đặt

Tải file cài mới nhất ở trang [**Releases**](../../releases/latest):

- **Windows 11**: `ezFTP-<phiên bản>-win-x64.exe`, chạy file và làm theo hướng dẫn.
- **macOS**: `ezFTP-<phiên bản>-mac-arm64.dmg` (chip Apple M1 trở lên) hoặc `ezFTP-<phiên bản>-mac-x64.dmg` (máy Mac Intel), mở file rồi kéo ezFTP vào **Applications**.
- **Linux** (64-bit):
  - `ezFTP-<phiên bản>-linux-x86_64.AppImage`: không cần cài. Cấp quyền chạy rồi mở:
    ```bash
    chmod +x ezFTP-*.AppImage
    ./ezFTP-*.AppImage
    ```
    Nếu báo thiếu FUSE (Ubuntu 22.04 trở lên): `sudo apt install libfuse2`.
  - `ezFTP-<phiên bản>-linux-amd64.deb`: cài cho Ubuntu / Debian / Mint:
    ```bash
    sudo apt install ./ezFTP-*-linux-amd64.deb
    ```

App chưa được ký số nên lần đầu mở có thể hiện cảnh báo:

- **Windows**: SmartScreen hiện cảnh báo xanh → **More info → Run anyway**.
- **Linux**: nếu app không mở được do sandbox (một số bản Ubuntu mới), chạy với `--no-sandbox`.
  Để app nhớ được mật khẩu site, máy cần có kho khoá (GNOME Keyring hoặc KWallet, thường có sẵn trên Ubuntu / Fedora / KDE).
- **Mac**: nếu báo "đã hỏng" hoặc "không xác định được nhà phát triển", chuột phải vào app → **Mở**,
  hoặc chạy lệnh `xattr -cr "/Applications/ezFTP.app"` trong Terminal.

## Cập nhật

Bản mới được báo ngay trong app, bạn không cần vào GitHub:

- ezFTP tự kiểm tra khi mở. Cũng có thể bấm **Trợ giúp → Kiểm tra bản cập nhật…**
  (tắt kiểm tra tự động trong **Cài đặt**).
- **Windows**: bấm đồng ý, app tự tải, cài và mở lại.
- **Mac**: app mở trang tải về; tải file `.dmg` mới rồi kéo ezFTP vào Applications để đè lên bản cũ.
- **Linux**: bản AppImage tự tải và cài như Windows. Bản `.deb` thì app mở trang tải về, tải `.deb` mới rồi cài đè bằng `sudo apt install ./ezFTP-*.deb`.

Cập nhật luôn giữ nguyên các site đã lưu và cài đặt của bạn.

## Dành cho người phát triển

Cách chạy thử, tạo file cài và phát hành bản mới: xem [docs/PHAT-TRIEN.md](docs/PHAT-TRIEN.md).
