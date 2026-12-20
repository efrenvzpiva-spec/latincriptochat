import { getSync } from "@/lib/chat";
import { fail, json, readJson, revokeSessionToken } from "@/lib/http";
import { sql } from "@/lib/db";
import {
  hashToken,
  isRoomId,
  newId,
  newToken,
  normalizeAlias,
  normalizeAvatar,
  normalizeColor,
} from "@/lib/validate";

async function tooManyJoins(): Promise<boolean> {
  const recent = await sql<{ count: string | number }>(
    "select count(*)::int as count from join_attempts where created_at > now() - interval '1 minute'",
  );
  return Number(recent[0]?.count ?? 0) >= 180;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body) return fail("No pudimos leer tu entrada. Inténtalo de nuevo.");

  const alias = normalizeAlias(body.alias);
  if (!alias) return fail("El alias debe tener 2 a 20 letras, números o guion bajo.");
  if (!isRoomId(body.roomId)) return fail("Elige una sala válida.");

  if (await tooManyJoins()) {
    return fail("Hay muchos ingresos en este momento. Espera un minuto e inténtalo de nuevo.", 429);
  }
  await sql("insert into join_attempts (id, bucket) values ($1, $2)", [newId(), "global"]);
  await sql("delete from join_attempts where created_at < now() - interval '1 day'");
  await revokeSessionToken(body.previousToken);
  await sql("delete from sessions where revoked_at is not null and revoked_at < now() - interval '7 days'");

  const avatar = normalizeAvatar(body.avatar);
  const color = normalizeColor(body.color);
  const token = newToken();
  const tokenHash = await hashToken(token);
  const sessionId = newId();

  await sql(
    `insert into sessions (id, token_hash, alias, avatar, color, room_id, last_seen)
     values ($1, $2, $3, $4, $5, $6, now())`,
    [sessionId, tokenHash, alias, avatar, color, body.roomId],
  );

  const sync = await getSync(body.roomId, sessionId);
  return json({
    token,
    sessionId,
    alias,
    avatar,
    color,
    roomId: body.roomId,
    sync,
  });
}
