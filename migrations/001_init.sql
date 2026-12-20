create table if not exists rooms (
  id text primary key,
  name text not null,
  description text not null,
  disclaimer text,
  sort_order integer not null default 0
);

create table if not exists sessions (
  id text primary key,
  token_hash text not null,
  alias text not null,
  avatar text not null,
  color text not null,
  room_id text not null references rooms(id),
  last_seen timestamptz not null default now(),
  last_message_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id text primary key,
  room_id text not null references rooms(id),
  session_id text,
  alias text not null,
  avatar text not null,
  color text not null,
  body text not null,
  kind text not null default 'user',
  reply_to text,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists reactions (
  message_id text not null references messages(id),
  session_id text not null,
  emoji text not null,
  created_at timestamptz not null default now(),
  primary key (message_id, session_id, emoji)
);

create table if not exists reports (
  id text primary key,
  message_id text not null references messages(id),
  session_id text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  unique (message_id, session_id)
);

create table if not exists super_chats (
  id text primary key,
  room_id text not null references rooms(id),
  session_id text not null,
  alias text not null,
  avatar text not null,
  color text not null,
  body text not null,
  amount_usd numeric not null,
  duration_minutes integer not null,
  reference_code text not null unique,
  status text not null,
  payment_reference text,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sponsor_inquiries (
  id text primary key,
  session_id text,
  name text not null,
  contact text not null,
  tier text not null,
  project text not null,
  created_at timestamptz not null default now()
);

create table if not exists vip_requests (
  id text primary key,
  session_id text,
  alias text not null,
  contact text not null,
  payment_reference text,
  created_at timestamptz not null default now()
);

create index if not exists messages_room_created_idx on messages (room_id, created_at desc);
create index if not exists sessions_room_seen_idx on sessions (room_id, last_seen desc);
create index if not exists super_chats_room_status_idx on super_chats (room_id, status, ends_at desc);

insert into rooms (id, name, description, disclaimer, sort_order) values
  ('venezuela', '#venezuela', 'Comunidad cripto, pagos y charla diaria en Venezuela', null, 1),
  ('bitcoin', '#bitcoin', 'BTC, sats, Lightning y mercado', null, 2),
  ('p2p-y-tasas', '#p2p-y-tasas', 'Estrategias P2P y experiencias', 'Charla comunitaria, no es mesa de cambio ni asesoría financiera.', 3),
  ('memecoins', '#memecoins', 'Narrativas, tokens y tendencias', null, 4),
  ('general', '#general', 'Charla abierta de toda LatAm', null, 5)
on conflict (id) do nothing;

insert into messages (id, room_id, session_id, alias, avatar, color, body, kind, created_at) values
  ('seed-ve-1', 'venezuela', null, 'Sala', '💬', '#f0c14b', 'Bienvenidos a #venezuela. Aquí se habla de cripto, pagos y el día a día. Entra con respeto y sin pedir datos privados.', 'system', '2026-01-01 12:00:01+00'),
  ('seed-ve-2', 'venezuela', null, 'Sala', '🛡️', '#3ee0f0', 'Nadie del equipo te va a pedir tu frase semilla, ni un pago para “verificar” tu cuenta.', 'system', '2026-01-01 12:00:02+00'),
  ('seed-ve-3', 'venezuela', null, 'Sala', '🇻🇪', '#2dd4a8', '¿Primera vez? Saluda con tu ciudad y dinos qué usas para moverte: USDT, BTC o bolívares.', 'system', '2026-01-01 12:00:03+00'),
  ('seed-btc-1', 'bitcoin', null, 'Sala', '₿', '#f0c14b', '#bitcoin es para BTC, sats, Lightning y mercado. Comparte ideas, no señales milagrosas.', 'system', '2026-01-01 12:00:01+00'),
  ('seed-btc-2', 'bitcoin', null, 'Sala', '⚡', '#3ee0f0', 'Si hablas de precio, di el marco temporal. Nadie aquí da asesoría financiera.', 'system', '2026-01-01 12:00:02+00'),
  ('seed-btc-3', 'bitcoin', null, 'Sala', '🛰️', '#2dd4a8', '¿On-chain, exchange o Lightning? Cuéntanos cómo estás usando sats esta semana.', 'system', '2026-01-01 12:00:03+00'),
  ('seed-p2p-1', 'p2p-y-tasas', null, 'Sala', '💬', '#f0c14b', 'Bienvenidos a #p2p-y-tasas. Charla comunitaria sobre estrategias y experiencias. Esto no es una mesa de cambio ni asesoría financiera.', 'system', '2026-01-01 12:00:01+00'),
  ('seed-p2p-2', 'p2p-y-tasas', null, 'Sala', '🛡️', '#3ee0f0', 'Nunca envíes primero a un desconocido. Si alguien te apura por privado, desconfía.', 'system', '2026-01-01 12:00:02+00'),
  ('seed-p2p-3', 'p2p-y-tasas', null, 'Sala', '📌', '#2dd4a8', 'Comparte aprendizajes y alertas, sin publicar datos de cuentas ni comprobantes con información sensible.', 'system', '2026-01-01 12:00:03+00'),
  ('seed-meme-1', 'memecoins', null, 'Sala', '🐸', '#f0c14b', '#memecoins: narrativas, tokens y tendencias. Alto riesgo: un token puede irse a cero.', 'system', '2026-01-01 12:00:01+00'),
  ('seed-meme-2', 'memecoins', null, 'Sala', '🛡️', '#3ee0f0', 'No pegues contratos raros ni links de preventa. Si suena demasiado fácil, probablemente es estafa.', 'system', '2026-01-01 12:00:02+00'),
  ('seed-meme-3', 'memecoins', null, 'Sala', '📈', '#2dd4a8', '¿Qué narrativa estás mirando hoy? Habla de la idea, no de promesas de ganancia.', 'system', '2026-01-01 12:00:03+00'),
  ('seed-gen-1', 'general', null, 'Sala', '🌎', '#f0c14b', '#general es la sala abierta de LatAm. Cripto, tecnología y conversación libre.', 'system', '2026-01-01 12:00:01+00'),
  ('seed-gen-2', 'general', null, 'Sala', '🛡️', '#3ee0f0', 'Trata a todos con respeto. El spam y los links externos se bloquean para cuidar a la comunidad.', 'system', '2026-01-01 12:00:02+00'),
  ('seed-gen-3', 'general', null, 'Sala', '👋', '#2dd4a8', 'Preséntate: país, alias y qué te trajo a LatinCriptoChat.', 'system', '2026-01-01 12:00:03+00')
on conflict (id) do nothing;
