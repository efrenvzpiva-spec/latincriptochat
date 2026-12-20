import { getSync } from "@/lib/chat";
import { sql } from "@/lib/db";
import { fail, json, readJson, requireSession } from "@/lib/http";
import {
  cleanContact,
  containsExternalUrl,
  isRoomId,
  newId,
  normalizeBody,
  referenceCode,
} from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIERS = {
  "1": { amount: 1, minutes: 15 },
  "3": { amount: 3, minutes: 60 },
} as const;

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const body = await readJson(request);
  if (!body) return fail("No pudimos preparar el Super Chat.");

  const action = body.action;
  if (action === "intent") {
    if (!isRoomId(body.roomId)) return fail("Sala inválida.");
    const text = normalizeBody(body.body, 180);
    if (!text) return fail("El Super Chat admite hasta 180 caracteres.");
    if (containsExternalUrl(text)) {
      return fail("Por seguridad, el Super Chat no puede incluir enlaces externos.");
    }
    const tierKey = body.tier === "3" || body.tier === 3 ? "3" : "1";
    const tier = TIERS[tierKey];
    const id = newId();
    const code = referenceCode();
    await sql(
      `insert into super_chats
        (id, room_id, session_id, alias, avatar, color, body, amount_usd, duration_minutes, reference_code, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')`,
      [id, body.roomId, session.id, session.alias, session.avatar, session.color, text, tier.amount, tier.minutes, code],
    );
    return json({
      ok: true,
      id,
      referenceCode: code,
      amountUsd: tier.amount,
      durationMinutes: tier.minutes,
      preview: {
        alias: session.alias,
        avatar: session.avatar,
        color: session.color,
        body: text,
      },
    });
  }

  if (typeof body.id !== "string" || body.id.length > 80) return fail("Super Chat inválido.");
  const rows = await sql<{
    id: string;
    room_id: string;
    session_id: string;
    status: string;
    duration_minutes: number;
    alias: string;
    body: string;
  }>("select id, room_id, session_id, status, duration_minutes, alias, body from super_chats where id = $1", [body.id]);
  const chat = rows[0];
  if (!chat || chat.session_id !== session.id) return fail("No encontramos ese Super Chat.", 404);

  if (action === "demo") {
    if (chat.status !== "pending" && chat.status !== "demo") {
      return fail("Ese Super Chat ya fue procesado.");
    }
    await sql(
      `update super_chats
       set status = 'demo', starts_at = now(), ends_at = now() + ($2 * interval '1 minute')
       where id = $1`,
      [chat.id, chat.duration_minutes],
    );
    await sql(
      `insert into messages (id, room_id, session_id, alias, avatar, color, body, kind)
       values ($1, $2, $3, $4, $5, $6, $7, 'superchat')`,
      [newId(), chat.room_id, session.id, session.alias, session.avatar, session.color, chat.body],
    );
    if (!isRoomId(chat.room_id)) return fail("Sala inválida.");
    const sync = await getSync(chat.room_id, session.id);
    return json({ ok: true, demo: true, sync });
  }

  if (action === "reference") {
    const paymentReference = cleanContact(body.paymentReference, 60);
    if (!paymentReference) return fail("Pega la referencia de pago, de 3 a 60 caracteres.");
    await sql(
      "update super_chats set payment_reference = $2, status = 'pending' where id = $1 and session_id = $3",
      [chat.id, paymentReference, session.id],
    );
    return json({
      ok: true,
      message: "Recibimos tu referencia. El Super Chat se publicará cuando se confirme el pago.",
    });
  }

  return fail("Acción no reconocida.");
}
