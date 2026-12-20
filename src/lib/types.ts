export type RoomId = "venezuela" | "bitcoin" | "p2p-y-tasas" | "memecoins" | "general";

export type Room = {
  id: RoomId;
  name: string;
  description: string;
  disclaimer: string | null;
};

export type ChatMessage = {
  id: string;
  roomId: string;
  alias: string;
  avatar: string;
  color: string;
  body: string;
  kind: "user" | "system" | "superchat";
  replyTo: string | null;
  replyAlias: string | null;
  replyBody: string | null;
  createdAt: string;
  reactions: { emoji: string; count: number; mine: boolean }[];
};

export type OnlineUser = {
  alias: string;
  avatar: string;
  color: string;
};

export type SuperChatPin = {
  id: string;
  alias: string;
  avatar: string;
  color: string;
  body: string;
  amountUsd: number;
  durationMinutes: number;
  status: string;
  endsAt: string | null;
};

export type SyncPayload = {
  room: Room;
  messages: ChatMessage[];
  online: OnlineUser[];
  onlineCount: number;
  roomCounts: Record<string, number>;
  superChats: SuperChatPin[];
  stamp: string;
};

export type PublicConfig = {
  demoPayments: boolean;
  usdtTrc20: string;
  binancePayId: string;
  lightning: string;
  contact: string;
};
