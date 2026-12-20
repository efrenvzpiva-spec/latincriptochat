import { getSync } from "@/lib/chat";
import { sql } from "@/lib/db";
import { fail, json, readJson, requireSession } from "@/lib/http";
import { isRoomId, REACTION_EMOJIS } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const body = await readJson(request);
  if (!body) return fail("No pudimos guardar la reacción.");
  if (!isRoomId(body.roomId)) return fail("Sala inválida.");
  if (typeof body.messageId !== "string" || body.messageId.length > 80) return fail("Mensaje inválido.");
  if (typeof body.emoji !== "string" || !REACTION_EMOJIS.includes(body.emoji)) return fail("Reacción no permitida.");

  const message = await sql<{ id: string }>(
    "select id from messages where id = $1 and room_id = $2 and hidden = false",
    [body.messageId, body.roomId],
  );
  if (!message[0]) return fail("Ese mensaje ya no está disponible.", 404);

  const existing = await sql<{ emoji: string }>(
    "select emoji from reactions where message_id = $1 and session_id = $2 and emoji = $3",
    [body.messageId, session.id, body.emoji],
  );
  if (existing[0]) {
    await sql("delete from reactions where message_id = $1 and session_id = $2 and emoji = $3", [
      body.messageId,
      session.id,
      body.emoji,
    ]);
  } else {
    await sql("insert into reactions (message_id, session_id, emoji) values ($1, $2, $3)", [
      body.messageId,
      session.id,
      body.emoji,
    ]);
  }

  const sync = await getSync(body.roomId, session.id);
  return json({ ok: true, sync });
}
