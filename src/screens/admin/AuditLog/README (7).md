# NSXEdu – Audit Logs UI

## Tích hợp
1. Copy `AuditLogsPage.tsx` và `AuditLogsPage.css` vào thư mục pages/components phù hợp.
2. Đổi `import { db } from "../firebase"` cho đúng đường dẫn Firebase client app hiện tại.
3. Import và render `<AuditLogsPage />` trong route/tab Admin.
4. Chỉ cấp quyền `read` collection `auditLogs` cho Admin trong Firestore Rules. Component không phải cơ chế bảo mật.
5. Nếu chưa có composite indexes tương ứng, **gộp** 3 index từ `firestore.indexes.json` vào file indexes đang có (không ghi đè indexes khác) rồi deploy bằng Firebase CLI; hoặc mở link tạo index từ thông báo lỗi Firestore.

## Hoạt động
- Tải 25 log mới nhất; nút `Tải thêm` lấy trang tiếp theo bằng cursor `startAfter`, không tải cả collection một lúc.
- Lọc collection và CREATE/UPDATE/DELETE trên Firestore server; thay đổi filter sẽ reset phân trang.
- Dòng thu gọn hiển thị hành động, collection, tên/UID, document ID và thời gian. Bấm để xem metadata, các cặp `before/after`, hoặc `deletedData`.
- Tên người dùng được tìm ở `users/{actorId}` và các field `fullName`, `displayName`, `name`. Nếu schema `users` dùng document ID khác UID, thay resolver bằng users map hiện tại của app.
- Tương thích Audit V2; log V1 thiếu `changes`/`deletedData` sẽ hiện thông báo thiếu chi tiết.

## Lưu ý
- `loggedAt` dùng để sắp xếp. Trigger có thể chạy trễ hoặc không theo thứ tự thời gian thao tác; `eventTime` hiển thị thời điểm thay đổi thực tế.
- Mã hiện tải theo nút `Tải thêm` (cuốn chiếu thủ công), không auto infinite scroll.
- Chỉ Admin được xem: log có thể chứa dữ liệu trẻ, phụ huynh và các giá trị trước khi xóa.
- Với Admin SDK writes, `actorId` có thể null; UI không tự đoán người thực hiện.
- Nếu app đang có `firestore.indexes.json`, hãy MERGE các index, không thay thế file.
