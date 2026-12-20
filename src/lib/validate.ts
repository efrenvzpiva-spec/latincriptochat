import type { RoomId } from "./types";

export const ROOM_IDS: RoomId[] = ["venezuela", "bitcoin", "p2p-y-tasas", "memecoins", "general"];

export const AVATARS = ["😎", "🦊", "🐸", "🐼", "🐯", "🦁", "🐵", "🦄", "🐙", "⚡", "₿", "🌴", "🔥", "💎", "🚀", "🇻🇪"];

export const COLORS = ["#2dd4a8", "#f0c14b", "#3ee0f0", "#fb7185", "#a78bfa", "#60a5fa", "#f97316", "#f472b6"];

export const REACTION_EMOJIS = ["👍", "🔥", "❤️", "😂", "🚀", "₿"];

export const REPORT_REASONS = ["spam", "estafa", "acoso", "otro"] as const;

const RESERVED = new Set(["sistema", "sala", "admin", "moderador", "latincriptochat", "mod"]);

const URL_PATTERN =
  /(https?:\/\/|www\.|t\.me\/|wa\.me\/|telegram\.me\/|bit\.ly\/|tinyurl\.com\/|[a-z0-9-]+\.(com|net|org|io|xyz|app|me|ve|co|info|biz|online|site|link|ly|gg|tv|finance|exchange)(\b|\/))/i;

export function isRoomId(value: unknown): value is RoomId {
  return typeof value === "string" && ROOM_IDS.includes(value as RoomId);
}

export function normalizeAlias(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const alias = raw.trim().replace(/\s+/g, "");
  if (!/^[\p{L}\p{N}_]{2,20}$/u.test(alias)) return null;
  if (RESERVED.has(alias.toLowerCase())) return null;
  return alias;
}

export function normalizeAvatar(raw: unknown): string {
  return typeof raw === "string" && AVATARS.includes(raw) ? raw : AVATARS[0];
}

export function normalizeColor(raw: unknown): string {
  return typeof raw === "string" && COLORS.includes(raw) ? raw : COLORS[0];
}

export function normalizeBody(raw: unknown, max = 400): string | null {
  if (typeof raw !== "string") return null;
  const body = raw.replace(/\s+/g, " ").trim();
  if (body.length < 1 || body.length > max) return null;
  return body;
}

export function containsExternalUrl(text: string): boolean {
  return URL_PATTERN.test(text);
}

export function isSessionToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{48}$/.test(value);
}

export function cleanContact(raw: unknown, max = 80): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (value.length < 3 || value.length > max) return null;
  if (/[<>]/.test(value)) return null;
  return value;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function newToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function referenceCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `LCC-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")}`;
}
