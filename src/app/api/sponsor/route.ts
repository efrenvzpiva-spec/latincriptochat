import { sql } from "@/lib/db";
import { fail, json, readJson, requireSession } from "@/lib/http";
import { cleanContact, newId, normalizeBody } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const body = await readJson(request);
  if (!body) return fail("No pudimos enviar la solicitud.");

  const name = cleanContact(body.name, 40);
  const contact = cleanContact(body.contact, 80);
  const project = normalizeBody(body.project, 280);
  const tier = body.tier === "mes" ? "mes" : body.tier === "semana" ? "semana" : null;
  if (!name || !contact || !project || !tier) {
    return fail("Completa nombre, contacto, proyecto y el plan que te interesa.");
  }

  await sql(
    `insert into sponsor_inquiries (id, session_id, name, contact, tier, project)
     values ($1, $2, $3, $4, $5, $6)`,
    [newId(), session.id, name, contact, tier, project],
  );

  return json({
    ok: true,
    message: "Solicitud recibida. Te contactaremos para confirmar el patrocinio y el pago en USDT.",
  });
}
