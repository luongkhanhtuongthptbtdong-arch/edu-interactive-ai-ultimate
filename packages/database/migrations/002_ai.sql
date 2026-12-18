-- Giai đoạn 2: AI Gateway
CREATE TABLE ai_settings (
  id                      integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled                 boolean NOT NULL DEFAULT true,
  primary_provider        text NOT NULL DEFAULT 'openai' CHECK (primary_provider IN ('openai', 'gemini')),
  fallback_provider       text CHECK (fallback_provider IN ('openai', 'gemini')),
  openai_model            text NOT NULL DEFAULT 'gpt-4.1-mini',
  gemini_model            text NOT NULL DEFAULT 'gemini-2.5-flash',
  temperature             numeric(3,2) NOT NULL DEFAULT 0.4 CHECK (temperature >= 0 AND temperature <= 2),
  max_output_tokens       integer NOT NULL DEFAULT 8000 CHECK (max_output_tokens BETWEEN 256 AND 65536),
  daily_requests_per_user integer NOT NULL DEFAULT 50 CHECK (daily_requests_per_user >= 0),
  monthly_budget_usd      numeric(14,4) NOT NULL DEFAULT 0 CHECK (monthly_budget_usd >= 0),
  -- Đơn giá USD / 1 triệu token, chủ sở hữu tự nhập theo bảng giá nhà cung cấp: {"model": {"input": n, "output": n}}
  prices                  jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at              timestamptz NOT NULL DEFAULT now(),
  updated_by              uuid REFERENCES users(id) ON DELETE SET NULL,
  CHECK (fallback_provider IS NULL OR fallback_provider <> primary_provider)
);
INSERT INTO ai_settings (id) VALUES (1);

CREATE TABLE ai_provider_keys (
  provider   text PRIMARY KEY CHECK (provider IN ('openai', 'gemini')),
  ciphertext bytea NOT NULL,
  iv         bytea NOT NULL,
  auth_tag   bytea NOT NULL,
  key_hint   text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE ai_usage (
  id            bigserial PRIMARY KEY,
  request_id    uuid NOT NULL,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  feature       text NOT NULL,
  provider      text NOT NULL,
  model         text NOT NULL,
  input_tokens  integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_usd      numeric(12,6) NOT NULL DEFAULT 0,
  success       boolean NOT NULL,
  error_code    text,
  latency_ms    integer,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_user_day_idx ON ai_usage (user_id, created_at DESC);
CREATE INDEX ai_usage_created_idx ON ai_usage (created_at DESC);
