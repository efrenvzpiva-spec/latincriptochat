import { getSync, touchSession } from "@/lib/chat";
import { fail, json, requireSession } from "@/lib/http";
import { isRoomId } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const roomId = url.searchParams.get("room") ?? "";
  if (!isRoomId(roomId)) return fail("Sala inválida.");

  const session = await requireSession(request);
  if (session instanceof Response) return session;

  if (session.room_id !== roomId) {
    await touchSession(session.id, roomId);
  } else {
    await touchSession(session.id);
  }

  const sync = await getSync(roomId, session.id);
  if (!sync) return fail("Sala no encontrada.", 404);
  return json(sync);
}
