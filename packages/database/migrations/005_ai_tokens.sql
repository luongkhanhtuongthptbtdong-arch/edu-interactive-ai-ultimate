-- Giáo án / bài trình chiếu là JSON dài; mô hình suy luận (Gemini 2.5+, GPT-5) tính cả token suy nghĩ vào giới hạn đầu ra.
-- 8000 dễ làm phản hồi bị cắt => nâng mặc định lên 16000 (máy đang để đúng giá trị mặc định cũ cũng được nâng).
ALTER TABLE ai_settings ALTER COLUMN max_output_tokens SET DEFAULT 16000;
UPDATE ai_settings SET max_output_tokens = 16000 WHERE max_output_tokens = 8000;
