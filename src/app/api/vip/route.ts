import { sql } from "@/lib/db";
import { fail, json, readJson, requireSession } from "@/lib/http";
import { cleanContact, newId, normalizeAlias } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const body = await readJson(request);
  if (!body) return fail("No pudimos registrar la solicitud VIP.");

  const alias = normalizeAlias(body.alias) ?? session.alias;
  const contact = cleanContact(body.contact, 80);
  const paymentReference = body.paymentReference ? cleanContact(body.paymentReference, 60) : null;
  if (!contact) return fail("Deja un contacto para activar tu Alias Verificado.");

  await sql(
    `insert into vip_requests (id, session_id, alias, contact, payment_reference)
     values ($1, $2, $3, $4, $5)`,
    [newId(), session.id, alias, contact, paymentReference],
  );

  return json({
    ok: true,
    message: "Solicitud VIP recibida. Cuando confirmemos el pago de $3 USDT, activamos tu insignia y el alias reservado.",
  });
}
