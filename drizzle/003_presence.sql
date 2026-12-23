-- Do not invent historic timestamps for existing accounts.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_active_at timestamptz;
