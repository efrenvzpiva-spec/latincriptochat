import { getPublicConfig } from "@/lib/config";
import { listRooms } from "@/lib/chat";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const rooms = await listRooms();
  return json({ config: getPublicConfig(), rooms });
}
