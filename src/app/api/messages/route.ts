import { getSync } from "@/lib/chat";
import { sql } from "@/lib/db";
import { fail, json, readJson, requireSession } from "@/lib/http";
import { containsExternalUrl, isRoomId, newId, normalizeBody } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_MS = 2500;

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;

  const body = await readJson(request);
  if (!body) return fail("No pudimos leer el mensaje.");
  if (!isRoomId(body.roomId)) return fail("Sala inválida.");

  const text = normalizeBody(body.body);
  if (!text) return fail("Escribe un mensaje de hasta 400 caracteres.");
  if (containsExternalUrl(text)) {
    return fail("Por seguridad, los enlaces externos están bloqueados para evitar estafas. Comparte la idea sin el link.");
  }

  if (session.last_message_at) {
    const elapsed = Date.now() - new Date(session.last_message_at).getTime();
    if (elapsed < RATE_MS) {
      return fail("Espera un momento antes de enviar otro mensaje.", 429);
    }
  }

  let replyTo: string | null = null;
  if (typeof body.replyTo === "string" && body.replyTo.length > 0 && body.replyTo.length < 80) {
    const parent = await sql<{ id: string }>(
      "select id from messages where id = $1 and room_id = $2 and hidden = false",
      [body.replyTo, body.roomId],
    );
    if (parent[0]) replyTo = parent[0].id;
  }

  const id = newId();
  await sql(
    `insert into messages (id, room_id, session_id, alias, avatar, color, body, kind, reply_to)
     values ($1, $2, $3, $4, $5, $6, $7, 'user', $8)`,
    [id, body.roomId, session.id, session.alias, session.avatar, session.color, text, replyTo],
  );
  await sql("update sessions set last_message_at = now(), last_seen = now(), room_id = $2 where id = $1", [
    session.id,
    body.roomId,
  ]);

  const sync = await getSync(body.roomId, session.id);
  return json({ ok: true, id, sync });
}
