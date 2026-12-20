-- Trình chiếu kèm lớp học (kiểu ClassPoint): học sinh nhận slide giáo viên đang chiếu trên điện thoại
-- và trả lời các slide hoạt động (câu hỏi có đáp án hoặc khảo sát: bình chọn, đám mây từ, trả lời mở).

-- Slide đã làm sạch cho học sinh (không ghi chú, không đáp án) — NULL nếu phiên không gắn bài trình chiếu.
ALTER TABLE live_sessions ADD COLUMN slides jsonb;
ALTER TABLE live_sessions ADD COLUMN slide_theme text CHECK (slide_theme IN ('light', 'navy'));
-- Slide đang chiếu (chỉ số từ 0) và slide xa nhất đã chiếu (học sinh xem lại được đến đây).
ALTER TABLE live_sessions ADD COLUMN current_slide integer CHECK (current_slide >= 0);
ALTER TABLE live_sessions ADD COLUMN max_slide integer CHECK (max_slide >= 0);

-- Hoạt động ứng với slide nào của bài trình chiếu.
ALTER TABLE session_questions ADD COLUMN slide_index integer CHECK (slide_index >= 0);

-- Ảnh dùng trong slide (ảnh thư viện, trang PDF), gửi kèm phiên để điện thoại tải về; xóa theo phiên.
CREATE TABLE live_assets (
  session_id uuid NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  key        text NOT NULL CHECK (key ~ '^[A-Za-z0-9:_-]{1,64}$'),
  mime       text NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  data       bytea NOT NULL,
  size       integer NOT NULL CHECK (size > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, key)
);
