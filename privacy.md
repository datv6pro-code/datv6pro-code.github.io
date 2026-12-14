# Chính sách quyền riêng tư

**DAT.NT Media Event Booth** của DAT.NT MEDIA

Cập nhật lần cuối: 14/12/2026

Chính sách này giải thích ứng dụng DAT.NT Media Event Booth ("app") thu thập, sử dụng, lưu trữ và chia sẻ dữ liệu như thế nào, đặc biệt là dữ liệu từ tài khoản Google khi bạn kết nối Google Drive.

## 1. Dữ liệu app xử lý

**Video và âm thanh quay tại sự kiện.** App dùng máy ảnh và micro của máy Mac để quay clip lời chúc. Clip được lưu trên chính máy Mac đó, trong thư mục dữ liệu của app, và trong thư mục lưu trữ mà người vận hành tự chọn (nếu có).

**Thông tin sự kiện và cài đặt:** tên sự kiện, khung, nhạc, các lựa chọn cài đặt. Các thông tin này chỉ lưu trên máy Mac.

**Dữ liệu tài khoản Google** (chỉ khi người dùng bấm "Kết nối Google Drive"): địa chỉ email và tên hiển thị của tài khoản, cùng mã truy cập do Google cấp để app tải file lên Drive của tài khoản đó.

## 2. Cách app dùng dữ liệu Google

App chỉ xin một quyền: **https://www.googleapis.com/auth/drive.file**. Với quyền này, app chỉ xem và quản lý được những file, thư mục do chính app tạo ra. App **không** đọc, tải về hay thay đổi bất kỳ file nào khác trong Google Drive của bạn.

App dùng quyền này để:

1. Tạo thư mục cho từng sự kiện trong Google Drive của bạn.
2. Tải các clip đã quay vào thư mục đó.
3. Đặt quyền "Bất kỳ ai có đường liên kết đều xem được" cho clip (và cho thư mục sự kiện khi bạn dùng "QR tổng"), để khách quét mã QR là xem và tải được clip.
4. Đọc dung lượng Drive còn trống để báo trước khi Drive sắp đầy.

Email và tên tài khoản chỉ dùng để hiển thị tài khoản đang kết nối trong app.

## 3. Chế độ dự phòng: dán link folder

Nếu máy chưa kết nối tài khoản Google, người vận hành có thể dán link một thư mục Drive đã chia sẻ quyền chỉnh sửa cho email của DAT.NT MEDIA. Khi đó, app nhờ một dịch vụ nhỏ của DAT.NT MEDIA (chạy trên Google Apps Script bằng tài khoản Google của DAT.NT MEDIA) mở phiên tải lên vào đúng thư mục đó. Video được gửi thẳng từ máy Mac lên Google, không lưu trên máy chủ nào của DAT.NT MEDIA. Dịch vụ này chỉ tạo file clip trong thư mục được chia sẻ, kiểm tra file đã nhận đủ và mở quyền xem cho file đó. Nó không đọc các file khác trong thư mục.

## 4. Điều khiển từ xa

Khi người vận hành bật "Điều khiển từ xa", app mở một trang điều khiển trong mạng nội bộ, bảo vệ bằng mã PIN. Hình xem trước và clip chỉ được gửi tới thiết bị đã nhập đúng PIN, không qua máy chủ nào khác.

## 5. Lưu trữ và bảo mật

Mã truy cập Google được mã hoá bằng kho bảo mật của macOS (Keychain) và chỉ lưu trên máy Mac đang chạy app. Mọi kết nối tới Google đều qua HTTPS.

DAT.NT MEDIA **không** có máy chủ thu thập dữ liệu của bạn: app không gửi video, dữ liệu Drive hay mã truy cập của bạn về DAT.NT MEDIA hoặc bất kỳ bên thứ ba nào khác ngoài Google.

## 6. Chia sẻ dữ liệu

App không bán, không cho thuê và không chia sẻ dữ liệu người dùng cho bên thứ ba. App không dùng dữ liệu Google để quảng cáo, không dùng để huấn luyện mô hình AI và không cho người khác đọc dữ liệu đó.

Clip chỉ được chia sẻ theo cách người vận hành chọn: qua link hoặc mã QR của Google Drive cho khách tại sự kiện.

## 7. Tuân thủ chính sách của Google

Việc app sử dụng và chuyển tiếp thông tin nhận được từ Google API tuân thủ [Chính sách dữ liệu người dùng của Google API Services](https://developers.google.com/terms/api-services-user-data-policy), bao gồm các yêu cầu về Sử dụng có giới hạn (Limited Use).

## 8. Quyền của bạn

Bạn có thể ngắt kết nối Google bất cứ lúc nào trong app (Cài đặt > Google Drive > Ngắt kết nối). App sẽ xoá mã truy cập đã lưu trên máy.

Bạn cũng có thể thu hồi quyền của app tại [https://myaccount.google.com/permissions](https://myaccount.google.com/permissions).

Clip đã tải lên nằm trong Google Drive của bạn: bạn tự quản lý và xoá được như mọi file khác. Clip trên máy Mac được xoá trong mục Thư viện của app.

## 9. Trẻ em

App dùng để quay tại sự kiện, do người vận hành (studio, nhà tổ chức) điều khiển. App không cố ý thu thập dữ liệu cá nhân của trẻ em qua tài khoản Google.

## 10. Thay đổi chính sách

Khi chính sách thay đổi, DAT.NT MEDIA sẽ cập nhật trang này và ghi rõ ngày cập nhật.

## 11. Liên hệ

DAT.NT MEDIA. Hotline: 0346 640 320. Email: datv6pro@gmail.com

---

## Privacy Policy (English summary)

DAT.NT Media Event Booth is a macOS app by DAT.NT MEDIA for recording guest video messages at events. Videos are stored on the Mac running the app.

If the user connects a Google account, the app requests only the **drive.file** scope. It uses it to create event folders and upload the recorded clips to the user's own Google Drive, to set "anyone with the link can view" sharing so guests can open their clip via a QR code, and to read the remaining Drive storage. The app cannot see or change any other file in the user's Drive. It also reads the account email and display name, only to show which account is connected.

OAuth tokens are encrypted with the macOS Keychain and stay on the device. DAT.NT MEDIA operates no server that receives user data. No data is sold, shared with third parties, used for advertising or used to train AI models.

The app's use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

Users can disconnect in the app or revoke access at https://myaccount.google.com/permissions.

Contact: datv6pro@gmail.com, +84 346 640 320.
