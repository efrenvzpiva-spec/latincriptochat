import { touchSession } from "@/lib/chat";
import { fail, json, readJson, requireSession, revokeSessionToken } from "@/lib/http";
import { isRoomId } from "@/lib/validate";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const body = await readJson(request);
  if (!body) return fail("Presencia inválida.");

  if (body.revoke === true) {
    await revokeSessionToken(request.headers.get("x-lcc-session"));
    return json({ ok: true });
  }

  if (body.leave === true) {
    await sql("update sessions set last_seen = now() - interval '2 minutes' where id = $1 and revoked_at is null", [
      session.id,
    ]);
    return json({ ok: true });
  }

  if (!isRoomId(body.roomId)) return fail("Sala inválida.");
  await touchSession(session.id, body.roomId);
  return json({ ok: true });
}
