import { Construction } from 'lucide-react';
import { MODULES, type ModuleId } from '@edu/shared';
import { MODULE_ICONS } from '../components/Layout';
import { PageHeader } from '../components/ui';

const PLANNED: Partial<Record<ModuleId, string[]>> = {
  'lesson-ai': ['Soạn kế hoạch bài dạy/giáo án theo môn, lớp, chủ đề', 'Mục tiêu, năng lực, phẩm chất; 4 hoạt động dạy học', 'Phiếu học tập, bài tập phân hóa, đáp án và thang điểm', 'Đọc PDF/DOCX/PPTX/ảnh tải lên làm nguồn'],
  'question-bank': ['9 dạng câu hỏi', 'Tạo đề theo ma trận/đặc tả, nhiều mã đề, xáo trộn', 'Chấm tự động và chấm tự luận', 'Kiểm tra nhất quán câu hỏi – đáp án – lời giải'],
  slides: ['Tạo slide bằng AI, mẫu thiết kế', 'Chèn công thức, bảng, biểu đồ, câu hỏi tương tác', 'Trình chiếu toàn màn hình, xuất PPTX chỉnh sửa được'],
  'live-class': ['Mã lớp và QR, học sinh tham gia bằng trình duyệt điện thoại', 'WebSocket realtime, thống kê trực tiếp', 'Chống gửi trùng, đồng bộ lại khi mất kết nối, xuất CSV/Excel'],
  library: ['Phân loại theo môn/lớp/chương/chủ đề/dạng/mức độ', 'Tìm kiếm, gắn thẻ, xem trước, lưu thông tin nguồn và giấy phép'],
  math: ['Soạn LaTeX, hiển thị KaTeX', 'Chuyển đổi LaTeX ⇄ MathML ⇄ OMML', 'Đồ thị hàm số, bảng biến thiên, hình học'],
  scan: ['Cắt viền, chỉnh nghiêng, làm rõ chữ', 'OCR tiếng Việt/Anh', 'Ghép nhiều trang, xuất PDF/DOCX'],
  export: ['DOCX với công thức OMML chỉnh sửa được', 'PPTX chỉnh sửa được', 'PDF và HTML5'],
  scorm: ['Gói SCORM 1.2 và SCORM 2004 với imsmanifest.xml chuẩn', 'Lưu tiến độ và điểm qua SCORM API'],
  classes: ['Danh sách lớp, học sinh, nhập/xuất', 'Chính sách lưu trữ và xóa dữ liệu học sinh'],
  stats: ['Thống kê theo phiên, theo câu hỏi, theo học sinh', 'Xuất Excel/CSV'],
  'ai-settings': ['Cấu hình API key GPT/Gemini tại AI Gateway phía máy chủ (chỉ chủ sở hữu)', 'Kiểm tra kết nối, chọn mô hình, hạn mức chi phí, nhật ký sử dụng'],
};

/** Trang thông báo trung thực cho phân hệ CHƯA triển khai — không có nút giả. */
export function PlannedModulePage({ moduleId }: { moduleId: ModuleId }) {
  const m = MODULES.find((x) => x.id === moduleId)!;
  const Icon = MODULE_ICONS[moduleId];
  return (
    <div className="max-w-3xl">
      <PageHeader title={m.title} subtitle={`Dự kiến triển khai ở Giai đoạn ${m.phase}`} />
      <div className="card">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-navy-100 text-navy-800 dark:bg-navy-800 dark:text-navy-100">
            <Icon className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-gold-400">
              <Construction className="h-4 w-4" /> Phân hệ này chưa được triển khai trong phiên bản hiện tại.
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Các chức năng sẽ có khi hoàn thành Giai đoạn {m.phase}:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
              {(PLANNED[moduleId] ?? []).map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
