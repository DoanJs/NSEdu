import { useState } from "react";
import LoadingOverlay from "../../components/LoadingOverLay";
import {
  downloadJS,
  fetchFirestoreBackup,
} from "../../constants/exportFirestore";
import "./adminbackupdata.css";

export default function AdminBackupData() {
  const [isLoading, setIsLoading] = useState(false);
  const [showAlert, setShowAlert] = useState(false);

  const handleExport = async () => {
    if (isLoading) return;

    setShowAlert(false);
    setIsLoading(true);

    try {
      // Gọi Cloud Function để backup Firestore
      const backup = await fetchFirestoreBackup();

      if (!backup.success || !backup.content) {
        throw new Error("Dữ liệu backup không hợp lệ.");
      }

      // Tải file JS về thiết bị
      downloadJS(
        backup.content,
        backup.filename
      );

      console.log("Backup Firestore thành công:", {
        filename: backup.filename,
        date: backup.dateText,
        totalCollections: backup.totalCollections,
        totalDocuments: backup.totalDocuments,
      });
    } catch (error) {
      console.error("Lỗi backup Firestore:", error);

      const message =
        error instanceof Error
          ? error.message
          : "Không thể backup dữ liệu Firestore.";

      alert(`Backup thất bại!\n${message}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <div className="admin-target-page">
        <div className="page-panel p-3 p-md-4 h-100">
          <button
            className="btn btn-danger"
            onClick={() => setShowAlert(true)}
            disabled={isLoading}
          >
            <i className="bi bi-database-down me-2" />
            Backup tất cả data Ngôi Sao Edu
          </button>
        </div>
      </div>

      <LoadingOverlay show={isLoading} />

      {showAlert && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal">
            {/* Title */}
            <h5 className="fw-black text-danger mb-2">
              Xác nhận backup data
            </h5>

            {/* Description */}
            <p className="text-green-muted small">
              Hệ thống sẽ sao lưu dữ liệu Firestore
              thông qua máy chủ và xuất thành file JS
              để tải về thiết bị.
            </p>

            {/* Backup info */}
            <div className="plan-delete-box mt-2">
              <div className="small">
                <strong>Tên data:</strong>{" "}
                firestore_backup_NSEdu
              </div>

              <div className="small">
                <strong>Định dạng:</strong> JavaScript (.js)
              </div>

              <div className="small">
                <strong>Nơi lưu:</strong> Downloads
              </div>
            </div>

            {/* Actions */}
            <div className="d-flex gap-2 justify-content-end mt-3">
              <button
                className="btn action-btn-soft"
                onClick={() => setShowAlert(false)}
                disabled={isLoading}
              >
                Huỷ
              </button>

              <button
                className="btn action-btn-primary-green"
                onClick={handleExport}
                disabled={isLoading}
              >
                <i className="bi bi-download me-2" />
                Backup Data
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}