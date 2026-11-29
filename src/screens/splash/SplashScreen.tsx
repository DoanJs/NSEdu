import { icon512 } from '../../constants/info';
import './splashscreen.css'
interface Props {
  progress: number;
  centerName: string;
}

export default function SplashScreen({
  progress,
  centerName,
}: Props) {
  return (
    <div className="splash-screen">
      <div className="container">

        <div className="row justify-content-center">
          <div className="col-12 col-sm-11 col-md-9 col-lg-6">

            <div className="text-center">

              {/* Logo */}

              <div className="splash-logo-wrapper">
                <img
                  src={icon512}
                  alt="Logo"
                  className="img-fluid splash-logo mb-4"
                />
              </div>

              {/* Tên trung tâm */}
              <h1 className="splash-title">
                TRUNG TÂM HỖ TRỢ PHÁT TRIỂN GIÁO DỤC HOÀ NHẬP NGÔI SAO
              </h1>

              <p className="splash-subtitle">
             <i className="bi bi-heart-fill" style={{color: "red"}}></i>
             {" "} Bước nhỏ hôm nay - Thànhh công ngày mai {" "}
              <i className="bi bi-heart-fill" style={{color: "red"}}></i>
              </p>

              {/* Progress */}
              <div className="progress splash-progress">
                <div
                  className="progress-bar splash-progress-bar"
                  style={{
                    width: `${progress}%`,
                  }}
                />
              </div>

              <div className="d-flex justify-content-between mt-2 splash-info">
                <span>Đang tải dữ liệu...</span>
                <span>{progress}%</span>
              </div>

            </div>

          </div>
        </div>

      </div>

      <div className="splash-footer">
        Phiên bản 1.0.0
      </div>
    </div>
  );
}