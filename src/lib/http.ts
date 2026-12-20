import { hashToken, isSessionToken } from "./validate";
import { sql } from "./db";

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function fail(message: string, status = 400): Response {
  return json({ error: message }, status);
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get("content-length") || "0");
  if (length > 8000) return null;
  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export type SessionRow = {
  id: string;
  alias: string;
  avatar: string;
  color: string;
  room_id: string;
  last_message_at: string | null;
};

export async function requireSession(request: Request): Promise<SessionRow | Response> {
  const token = request.headers.get("x-lcc-session");
  if (!isSessionToken(token)) return fail("Entra al chat con tu alias para continuar.", 401);
  const tokenHash = await hashToken(token);
  const rows = await sql<SessionRow>(
    `select id, alias, avatar, color, room_id, last_message_at
     from sessions
     where token_hash = $1
       and revoked_at is null
       and last_seen > now() - interval '24 hours'`,
    [tokenHash],
  );
  const session = rows[0];
  if (!session) return fail("Tu sesión expiró. Vuelve a entrar con tu alias.", 401);
  await sql("update sessions set last_seen = now() where id = $1", [session.id]);
  return session;
}

export async function revokeSessionToken(token: unknown): Promise<void> {
  if (!isSessionToken(token)) return;
  const tokenHash = await hashToken(token);
  await sql(
    `update sessions
     set revoked_at = now(), last_seen = now() - interval '2 minutes'
     where token_hash = $1 and revoked_at is null`,
    [tokenHash],
  );
}
