# NSEdu Fee V5.1
Thay 4 file calculation.ts, FeeHoursPage.tsx, FeeHoursPage.css, receipt.ts trong thư mục module hiện tại. Ảnh đi kèm đúng tên import; có thể giữ ảnh đang dùng.

- Chọn tháng đối soát; phiếu thu cho tháng kế tiếp. Giữ ID và collection hiện tại.
- Khấu trừ giờ và tiền ăn theo số lượng và đơn giá trên phiếu tháng trước (V4.2–V5), không trừ bán trú. Ngày ăn suy ra từ ngày bán trú.
- Không có phiếu nguồn, không có lượt học, hoặc nhiều đơn giá cùng loại: kiểm tra thủ công. Không tự coi điểm danh trống là nghỉ. Tháng chưa kết thúc không tự trừ.
- Admin có thể xuất PNG hoặc ZIP không cần lưu; tải PNG ngay trong modal Sửa. Nên lưu phiếu chính thức để kỳ sau có dữ liệu đối soát. Khoản trừ thủ công có thể chỉnh số lượng và đơn giá. Phiếu cũ giữ nguyên; chỉ dùng Lấy lại nếu thực sự muốn xóa bản lưu và tính lại, nên sao lưu trước.
- Giữ cách tổng hợp điểm danh và học thay của dự án cũ; cần kiểm tra trùng lượt, phân công đã ngừng, lịch nghỉ lễ và lịch riêng từng trẻ. Lịch mặc định T2–T7. Chưa có trạng thái thanh toán nên phiếu nguồn là số đã tính thu, không xác nhận đã thanh toán.
- Tổng âm bị chặn; chưa có cơ chế chuyển số dư sang kỳ sau. Không thêm collection hay Cloud Function. Kiểm tra Firestore rules cho calculationVersion 50 và trường reconciliation mới.
- Đã biên dịch và kiểm thử calculation.ts độc lập; chưa chạy tích hợp React/Firebase vì thiếu dự án đầy đủ.


V5.2: Nếu chưa lưu phiếu nguồn, dự tính khấu trừ theo số ngày T2–T7 của tháng đối soát, số giờ phân công và đơn giá hiện tại. Không tự trừ khi chưa có lượt học hoặc tháng chưa kết thúc. Ngày ăn suy ra từ bán trú. Phiếu đã lưu giữ nguyên; dùng Lấy lại nếu muốn tính lại (xóa phiếu đã lưu). Kiểm tra lịch nghỉ lễ, ngày bắt đầu học và thay đổi lịch trước khi gửi phiếu.
