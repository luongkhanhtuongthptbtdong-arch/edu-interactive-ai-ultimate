-- Giai đoạn 5: lớp học, học sinh, lớp học tương tác trực tiếp, thống kê
-- Dữ liệu học sinh tối thiểu: họ tên + mã học sinh do hệ thống sinh (không lưu ngày sinh, SĐT, email...).

CREATE TABLE classes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  grade       integer CHECK (grade BETWEEN 1 AND 12),
  subject     text CHECK (length(subject) <= 80),
  school_year text CHECK (length(school_year) <= 20),
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX classes_teacher_idx ON classes (teacher_id, created_at DESC);

CREATE TABLE students (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id     uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  full_name    text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 100),
  -- Mã tham gia riêng của học sinh (giáo viên phát cho học sinh), duy nhất trong lớp.
  student_code text NOT NULL CHECK (student_code ~ '^[A-Z0-9]{4,12}$'),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX students_class_code_uq ON students (class_id, student_code);
CREATE INDEX students_class_idx ON students (class_id, full_name);

CREATE TABLE live_sessions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id            uuid REFERENCES classes(id) ON DELETE SET NULL,
  title               text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  join_code           text NOT NULL CHECK (join_code ~ '^[0-9]{6}$'),
  -- roster: học sinh vào bằng mã học sinh của lớp; open: nhập tên hiển thị tự do.
  mode                text NOT NULL CHECK (mode IN ('roster', 'open')),
  status              text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'ended')),
  current_question_id uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  ended_at            timestamptz,
  CHECK (mode = 'open' OR class_id IS NOT NULL OR status = 'ended')
);
-- Mã vào lớp chỉ cần duy nhất giữa các phiên đang mở.
CREATE UNIQUE INDEX live_sessions_open_code_uq ON live_sessions (join_code) WHERE status = 'open';
CREATE INDEX live_sessions_teacher_idx ON live_sessions (teacher_id, created_at DESC);
CREATE INDEX live_sessions_class_idx ON live_sessions (class_id);

CREATE TABLE session_questions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  uuid NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  seq         integer NOT NULL CHECK (seq >= 1),
  question    jsonb NOT NULL,
  points      numeric(7,3) NOT NULL CHECK (points >= 0 AND points <= 100),
  -- Câu ghép đôi: thứ tự hiển thị cột phải (vị trí -> chỉ số cặp gốc).
  right_order integer[],
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'open', 'closed')),
  revealed    boolean NOT NULL DEFAULT false,
  opened_at   timestamptz,
  closed_at   timestamptz,
  UNIQUE (session_id, seq)
);
ALTER TABLE live_sessions
  ADD CONSTRAINT live_sessions_current_q_fk FOREIGN KEY (current_question_id) REFERENCES session_questions(id) ON DELETE SET NULL;

CREATE TABLE participants (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   uuid NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  -- Xóa học sinh khỏi lớp => xóa luôn bài làm của học sinh đó.
  student_id   uuid REFERENCES students(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 100),
  token_hash   text NOT NULL UNIQUE,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX participants_session_student_uq ON participants (session_id, student_id) WHERE student_id IS NOT NULL;
CREATE UNIQUE INDEX participants_session_name_uq ON participants (session_id, lower(display_name)) WHERE student_id IS NULL;
CREATE INDEX participants_session_idx ON participants (session_id, joined_at);

CREATE TABLE responses (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_question_id uuid NOT NULL REFERENCES session_questions(id) ON DELETE CASCADE,
  participant_id      uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  answer              jsonb NOT NULL,
  score               numeric(7,3),
  max_score           numeric(7,3) NOT NULL,
  is_correct          boolean,
  graded_by           text CHECK (graded_by IN ('auto', 'teacher')),
  submitted_at        timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_question_id, participant_id),
  CHECK (score IS NULL OR (score >= 0 AND score <= max_score))
);
CREATE INDEX responses_participant_idx ON responses (participant_id);
