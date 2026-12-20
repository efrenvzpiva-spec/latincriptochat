import { sql } from "@/lib/db";
import { fail, json, readJson, requireSession } from "@/lib/http";
import { newId, REPORT_REASONS } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const body = await readJson(request);
  if (!body) return fail("No pudimos enviar el reporte.");
  if (typeof body.messageId !== "string" || body.messageId.length > 80) return fail("Mensaje inválido.");
  const reason = typeof body.reason === "string" && REPORT_REASONS.includes(body.reason as (typeof REPORT_REASONS)[number])
    ? body.reason
    : "otro";

  const message = await sql<{ id: string; kind: string }>(
    "select id, kind from messages where id = $1 and hidden = false",
    [body.messageId],
  );
  if (!message[0]) return fail("Ese mensaje ya no está disponible.", 404);
  if (message[0].kind === "system") return fail("Los avisos de la sala no se reportan.");

  const recent = await sql<{ count: string | number }>(
    "select count(*)::int as count from reports where session_id = $1 and created_at > now() - interval '1 hour'",
    [session.id],
  );
  if (Number(recent[0]?.count ?? 0) >= 8) {
    return fail("Ya enviaste varios reportes. Espera un poco antes de reportar otro mensaje.", 429);
  }

  try {
    await sql(
      "insert into reports (id, message_id, session_id, reason) values ($1, $2, $3, $4)",
      [newId(), body.messageId, session.id, reason],
    );
  } catch {
    return json({ ok: true, message: "Ya habías reportado este mensaje. Gracias." });
  }

  return json({ ok: true, message: "Gracias. El mensaje quedó reportado para revisión." });
}
