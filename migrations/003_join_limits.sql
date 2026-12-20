create table if not exists join_attempts (
  id text primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);

create index if not exists join_attempts_bucket_created_idx on join_attempts (bucket, created_at desc);
