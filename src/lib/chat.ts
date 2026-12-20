import { sql } from "./db";
import type { ChatMessage, OnlineUser, Room, RoomId, SuperChatPin, SyncPayload } from "./types";
import { isRoomId, newId } from "./validate";

type MessageRow = {
  id: string;
  room_id: string;
  alias: string;
  avatar: string;
  color: string;
  body: string;
  kind: "user" | "system" | "superchat";
  reply_to: string | null;
  reply_alias: string | null;
  reply_body: string | null;
  created_at: string | Date;
};

type ReactionRow = {
  message_id: string;
  emoji: string;
  count: string | number;
  mine: boolean;
};

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function getRoom(roomId: string): Promise<Room | null> {
  if (!isRoomId(roomId)) return null;
  const rows = await sql<Room>(
    "select id, name, description, disclaimer from rooms where id = $1",
    [roomId],
  );
  return rows[0] ?? null;
}

export async function listRooms(): Promise<Room[]> {
  return sql<Room>("select id, name, description, disclaimer from rooms order by sort_order asc");
}

export async function touchSession(sessionId: string, roomId?: RoomId): Promise<void> {
  if (roomId) {
    await sql("update sessions set last_seen = now(), room_id = $2 where id = $1", [sessionId, roomId]);
    return;
  }
  await sql("update sessions set last_seen = now() where id = $1", [sessionId]);
}

export async function getSync(roomId: RoomId, sessionId?: string): Promise<SyncPayload | null> {
  const room = await getRoom(roomId);
  if (!room) return null;

  const messageRows = await sql<MessageRow>(
    `select m.id, m.room_id, m.alias, m.avatar, m.color, m.body, m.kind, m.reply_to,
            r.alias as reply_alias, r.body as reply_body, m.created_at
     from messages m
     left join messages r on r.id = m.reply_to
     where m.room_id = $1 and m.hidden = false
     order by m.created_at desc
     limit 80`,
    [roomId],
  );

  const ids = messageRows.map((row) => row.id);
  let reactionRows: ReactionRow[] = [];
  if (ids.length > 0) {
    reactionRows = await sql<ReactionRow>(
      `select message_id, emoji, count(*)::int as count,
              bool_or(session_id = $2) as mine
       from reactions
       where message_id = any($1::text[])
       group by message_id, emoji`,
      [ids, sessionId ?? ""],
    );
  }

  const reactionsByMessage = new Map<string, ChatMessage["reactions"]>();
  for (const row of reactionRows) {
    const list = reactionsByMessage.get(row.message_id) ?? [];
    list.push({ emoji: row.emoji, count: Number(row.count), mine: Boolean(row.mine) });
    reactionsByMessage.set(row.message_id, list);
  }

  const messages: ChatMessage[] = messageRows
    .slice()
    .reverse()
    .map((row) => ({
      id: row.id,
      roomId: row.room_id,
      alias: row.alias,
      avatar: row.avatar,
      color: row.color,
      body: row.body,
      kind: row.kind,
      replyTo: row.reply_to,
      replyAlias: row.reply_alias,
      replyBody: row.reply_body,
      createdAt: iso(row.created_at),
      reactions: reactionsByMessage.get(row.id) ?? [],
    }));

  const onlineRows = await sql<OnlineUser>(
    `select distinct on (alias) alias, avatar, color
     from sessions
     where room_id = $1 and last_seen > now() - interval '75 seconds'
     order by alias, last_seen desc
     limit 80`,
    [roomId],
  );

  const countRows = await sql<{ room_id: string; count: string | number }>(
    `select room_id, count(distinct alias)::int as count
     from sessions
     where last_seen > now() - interval '75 seconds'
     group by room_id`,
  );
  const roomCounts: Record<string, number> = {};
  for (const row of countRows) roomCounts[row.room_id] = Number(row.count);

  const superRows = await sql<{
    id: string;
    alias: string;
    avatar: string;
    color: string;
    body: string;
    amount_usd: string | number;
    duration_minutes: number;
    status: string;
    ends_at: string | Date | null;
  }>(
    `select id, alias, avatar, color, body, amount_usd, duration_minutes, status, ends_at
     from super_chats
     where room_id = $1
       and status in ('demo', 'active')
       and (ends_at is null or ends_at > now())
     order by created_at desc
     limit 3`,
    [roomId],
  );

  const superChats: SuperChatPin[] = superRows.map((row) => ({
    id: row.id,
    alias: row.alias,
    avatar: row.avatar,
    color: row.color,
    body: row.body,
    amountUsd: Number(row.amount_usd),
    durationMinutes: row.duration_minutes,
    status: row.status,
    endsAt: row.ends_at ? iso(row.ends_at) : null,
  }));

  const stampParts = await sql<{ stamp: string }>(
    `select concat(
        coalesce((select max(created_at)::text from messages where room_id = $1), ''),
        '|',
        coalesce((select count(*)::text from reactions r join messages m on m.id = r.message_id where m.room_id = $1), '0'),
        '|',
        coalesce((select count(*)::text from sessions where room_id = $1 and last_seen > now() - interval '75 seconds'), '0'),
        '|',
        coalesce((select max(created_at)::text from super_chats where room_id = $1), ''),
        '|',
        coalesce((select count(*)::text from messages where room_id = $1 and hidden = true), '0')
      ) as stamp`,
    [roomId],
  );

  return {
    room,
    messages,
    online: onlineRows,
    onlineCount: onlineRows.length,
    roomCounts,
    superChats,
    stamp: stampParts[0]?.stamp ?? "",
  };
}

export async function insertSystemNote(roomId: string, body: string): Promise<void> {
  await sql(
    `insert into messages (id, room_id, session_id, alias, avatar, color, body, kind)
     values ($1, $2, null, 'Sala', '💬', '#f0c14b', $3, 'system')`,
    [newId(), roomId, body],
  );
}
