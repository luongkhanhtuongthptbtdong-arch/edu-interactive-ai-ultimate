-- Giai đoạn 1: người dùng, xác thực, bản quyền, kiểm toán
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text NOT NULL,
  full_name     text NOT NULL,
  school        text,
  role          text NOT NULL CHECK (role IN ('super_admin', 'teacher')),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));
-- Chỉ được phép tồn tại DUY NHẤT một Super Admin.
CREATE UNIQUE INDEX users_single_super_admin_uq ON users (role) WHERE role = 'super_admin';

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  family_id   uuid NOT NULL,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  user_agent  text,
  ip          text
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

CREATE TABLE login_events (
  id         bigserial PRIMARY KEY,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  email      text NOT NULL,
  ip         text,
  user_agent text,
  success    boolean NOT NULL,
  reason     text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_events_user_idx ON login_events (user_id, created_at DESC);
CREATE INDEX login_events_created_idx ON login_events (created_at DESC);

CREATE TABLE login_throttle (
  key              text PRIMARY KEY,
  failures         integer NOT NULL DEFAULT 0,
  first_failure_at timestamptz NOT NULL DEFAULT now(),
  locked_until     timestamptz
);

CREATE TABLE licenses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash        text NOT NULL UNIQUE,
  key_hint        text NOT NULL,
  plan            text NOT NULL CHECK (plan IN ('trial', 'standard', 'pro')),
  duration_days   integer NOT NULL CHECK (duration_days > 0),
  max_devices     integer NOT NULL CHECK (max_devices > 0),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked')),
  status_reason   text,
  note            text,
  owner_user_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  activate_before timestamptz,
  activated_at    timestamptz,
  expires_at      timestamptz,
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((activated_at IS NULL AND expires_at IS NULL) OR (activated_at IS NOT NULL AND expires_at IS NOT NULL))
);
CREATE INDEX licenses_owner_idx ON licenses (owner_user_id);

CREATE TABLE license_devices (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id         uuid NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  fingerprint        text NOT NULL,
  name               text NOT NULL,
  platform           text,
  app_version        text,
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released', 'blocked')),
  first_activated_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at       timestamptz NOT NULL DEFAULT now(),
  released_at        timestamptz,
  UNIQUE (license_id, fingerprint)
);

-- Mỗi thiết bị chỉ được dùng thử một lần.
CREATE TABLE trial_devices (
  fingerprint text PRIMARY KEY,
  license_id  uuid NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  used_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE license_leases (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id uuid NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  device_id  uuid NOT NULL REFERENCES license_devices(id) ON DELETE CASCADE,
  issued_at  timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX license_leases_license_idx ON license_leases (license_id, issued_at DESC);

CREATE TABLE usage_events (
  id         bigserial PRIMARY KEY,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  license_id uuid REFERENCES licenses(id) ON DELETE SET NULL,
  device_id  uuid REFERENCES license_devices(id) ON DELETE SET NULL,
  kind       text NOT NULL,
  detail     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usage_events_user_idx ON usage_events (user_id, created_at DESC);
CREATE INDEX usage_events_created_idx ON usage_events (created_at DESC);

CREATE TABLE audit_logs (
  id            bigserial PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action        text NOT NULL,
  target_type   text,
  target_id     text,
  detail        jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip            text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);

CREATE TABLE app_versions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version       text NOT NULL,
  channel       text NOT NULL DEFAULT 'stable' CHECK (channel IN ('stable', 'beta')),
  release_notes text NOT NULL DEFAULT '',
  download_url  text,
  min_supported boolean NOT NULL DEFAULT false,
  published_at  timestamptz NOT NULL DEFAULT now(),
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (version, channel)
);
