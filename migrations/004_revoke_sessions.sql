alter table sessions add column if not exists revoked_at timestamptz;

create index if not exists sessions_token_active_idx on sessions (token_hash, revoked_at);
