import { getSync, touchSession } from "@/lib/chat";
import { fail, requireSession } from "@/lib/http";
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
  }

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      let lastStamp = "";
      const started = Date.now();
      try {
        while (!closed && Date.now() - started < 45000) {
          await touchSession(session.id, roomId);
          const sync = await getSync(roomId, session.id);
          if (sync && sync.stamp !== lastStamp) {
            lastStamp = sync.stamp;
            send("sync", sync);
          } else {
            controller.enqueue(encoder.encode(`: ping\n\n`));
          }
          await new Promise((resolve) => setTimeout(resolve, 900));
        }
        send("bye", { reconnect: true });
      } catch {
        // The client reconnects or falls back to polling.
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
