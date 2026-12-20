"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import type { ChatMessage, PublicConfig, Room, RoomId, SyncPayload } from "@/lib/types";
import { AVATARS, COLORS, REACTION_EMOJIS } from "@/lib/validate";

type Prefs = { alias: string; avatar: string; color: string; roomId: RoomId };
type Modal = "donate" | "super" | "vip" | "sponsor" | null;

const PREFS_KEY = "lcc_prefs";
const TOKEN_KEY = "lcc_token";

const FALLBACK_ROOMS: Room[] = [
  { id: "venezuela", name: "#venezuela", description: "Comunidad cripto, pagos y charla diaria en Venezuela", disclaimer: null },
  { id: "bitcoin", name: "#bitcoin", description: "BTC, sats, Lightning y mercado", disclaimer: null },
  { id: "p2p-y-tasas", name: "#p2p-y-tasas", description: "Estrategias P2P y experiencias", disclaimer: "Charla comunitaria, no es mesa de cambio ni asesoría financiera." },
  { id: "memecoins", name: "#memecoins", description: "Narrativas, tokens y tendencias", disclaimer: null },
  { id: "general", name: "#general", description: "Charla abierta de toda LatAm", disclaimer: null },
];

function loadPrefs(): Prefs | null {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Prefs;
    if (!parsed.alias || !parsed.roomId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("es-VE", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function renderBody(text: string) {
  const parts = text.split(/(@[\p{L}\p{N}_]{2,20})/gu);
  return parts.map((part, index) =>
    part.startsWith("@") ? (
      <span className="mention" key={`${part}-${index}`}>
        {part}
      </span>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    ),
  );
}

async function api<T>(path: string, token: string | null, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("content-type", "application/json");
  if (token) headers.set("x-lcc-session", token);
  const response = await fetch(path, { ...init, headers });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "No se pudo completar la acción.");
  return data;
}

export function ChatApp() {
  const [rooms, setRooms] = useState<Room[]>(FALLBACK_ROOMS);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [alias, setAlias] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [color, setColor] = useState(COLORS[0]);
  const [roomId, setRoomId] = useState<RoomId>("venezuela");
  const [token, setToken] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [booting, setBooting] = useState(true);
  const [sync, setSync] = useState<SyncPayload | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const tokenRef = useRef<string | null>(null);
  const roomRef = useRef<RoomId>("venezuela");

  const currentRoom = rooms.find((room) => room.id === roomId) ?? FALLBACK_ROOMS[0];

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);
  useEffect(() => {
    roomRef.current = roomId;
  }, [roomId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ config: PublicConfig; rooms: Room[] }>("/api/config", null);
        if (!cancelled) {
          setConfig(data.config);
          if (data.rooms.length) setRooms(data.rooms);
        }
      } catch {
        // The entry screen still works with the built-in room list.
      }
      const prefs = loadPrefs();
      if (prefs && !cancelled) {
        setAlias(prefs.alias);
        setAvatar(prefs.avatar || AVATARS[0]);
        setColor(prefs.color || COLORS[0]);
        setRoomId(prefs.roomId);
        try {
          await enterChat(prefs);
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : "No se pudo entrar.");
        }
      }
      if (!cancelled) setBooting(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [sync?.messages.length, roomId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  useEffect(() => {
    if (!joined || !token) return;
    const abort = new AbortController();
    let stopped = false;

    async function poll() {
      while (!stopped) {
        try {
          const data = await api<SyncPayload>(`/api/sync?room=${roomRef.current}`, tokenRef.current);
          if (!stopped) setSync(data);
        } catch {
          // Keep the last good snapshot while the next poll retries.
        }
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }

    async function listen() {
      try {
        const response = await fetch(`/api/stream?room=${roomRef.current}`, {
          headers: { "x-lcc-session": tokenRef.current ?? "" },
          signal: abort.signal,
        });
        if (!response.ok || !response.body) throw new Error("stream");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";
          for (const chunk of chunks) {
            const line = chunk.split("\n").find((item) => item.startsWith("data: "));
            if (!line) continue;
            const payload = JSON.parse(line.slice(6)) as SyncPayload;
            if (payload.messages) setSync(payload);
          }
        }
      } catch {
        if (!stopped) void poll();
      }
      if (!stopped) void listen();
    }

    void listen();
    const beat = () => {
      void api("/api/presence", tokenRef.current, {
        method: "POST",
        body: JSON.stringify({ roomId: roomRef.current }),
      }).catch(() => undefined);
    };
    const heartbeat = window.setInterval(beat, 10000);
    const onVisible = () => {
      if (document.visibilityState === "visible") beat();
    };
    document.addEventListener("visibilitychange", onVisible);

    const onLeave = () => {
      void fetch("/api/presence", {
        method: "POST",
        headers: { "content-type": "application/json", "x-lcc-session": tokenRef.current ?? "" },
        body: JSON.stringify({ leave: true }),
        keepalive: true,
      });
    };
    window.addEventListener("pagehide", onLeave);

    return () => {
      stopped = true;
      abort.abort();
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [joined, token, roomId]);

  async function enterChat(prefs: Prefs) {
    const previousToken = localStorage.getItem(TOKEN_KEY);
    const data = await api<{ token: string; sync: SyncPayload }>("/api/join", null, {
      method: "POST",
      body: JSON.stringify({ ...prefs, previousToken }),
    });
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    localStorage.setItem(TOKEN_KEY, data.token);
    setToken(data.token);
    setSync(data.sync);
    setJoined(true);
    setError("");
  }

  async function onEnter(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await enterChat({ alias, avatar, color, roomId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo entrar.");
    }
  }

  async function switchRoom(next: RoomId) {
    setRoomId(next);
    setLeftOpen(false);
    setReplyTo(null);
    const prefs = { alias, avatar, color, roomId: next };
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    try {
      const data = await api<SyncPayload>(`/api/sync?room=${next}`, token);
      setSync(data);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "No se pudo cambiar de sala.");
    }
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    try {
      const data = await api<{ sync: SyncPayload }>("/api/messages", token, {
        method: "POST",
        body: JSON.stringify({ roomId, body: draft, replyTo: replyTo?.id ?? null }),
      });
      setDraft("");
      setReplyTo(null);
      setSync(data.sync);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "No se pudo enviar.");
    } finally {
      setSending(false);
    }
  }

  async function react(messageId: string, emoji: string) {
    try {
      const data = await api<{ sync: SyncPayload }>("/api/reactions", token, {
        method: "POST",
        body: JSON.stringify({ roomId, messageId, emoji }),
      });
      setSync(data.sync);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "No se pudo reaccionar.");
    }
  }

  async function report(messageId: string) {
    try {
      const data = await api<{ message: string }>("/api/reports", token, {
        method: "POST",
        body: JSON.stringify({ messageId, reason: "spam" }),
      });
      setToast(data.message);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "No se pudo reportar.");
    }
  }

  function mention(name: string) {
    setDraft((current) => `${current}${current && !current.endsWith(" ") ? " " : ""}@${name} `);
    setRightOpen(false);
  }

  function shareOnX() {
    const text = `Estoy en ${currentRoom.name} de LatinCriptoChat. El chat cripto en vivo de Venezuela y LatAm. Entra con tu alias en 1 clic: ${window.location.origin}`;
    window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function leaveAlias() {
    const current = token;
    localStorage.removeItem(PREFS_KEY);
    localStorage.removeItem(TOKEN_KEY);
    setJoined(false);
    setToken(null);
    setSync(null);
    void api("/api/presence", current, {
      method: "POST",
      body: JSON.stringify({ revoke: true }),
    }).catch(() => undefined);
  }

  const onlineCount = sync?.onlineCount ?? 0;

  if (booting) {
    return (
      <main className="entry">
        <section className="entry-card">
          <p className="brand-kicker">LatinCriptoChat</p>
          <h1 className="brand-title">Abriendo la sala…</h1>
        </section>
      </main>
    );
  }

  if (!joined) {
    return (
      <main className="entry">
        <form className="entry-card" onSubmit={onEnter}>
          <div className="brand-row">
            <div className="logo-mark" aria-hidden>
              💬
            </div>
            <div>
              <p className="brand-kicker">En vivo · LatAm</p>
              <h1 className="brand-title">LatinCriptoChat</h1>
            </div>
          </div>
          <p className="tagline">El chat cripto en vivo de Venezuela y LatAm. Entra con tu alias en 1 clic.</p>
          {error ? <p className="error">{error}</p> : null}
          <div className="field">
            <label htmlFor="alias">Tu alias</label>
            <input
              id="alias"
              value={alias}
              onChange={(event) => setAlias(event.target.value)}
              placeholder="ej. caracas_sat"
              maxLength={20}
              autoComplete="nickname"
              required
            />
          </div>
          <div className="field">
            <label>Avatar</label>
            <div className="picker">
              {AVATARS.map((item) => (
                <button type="button" key={item} className={`chip ${avatar === item ? "active" : ""}`} onClick={() => setAvatar(item)}>
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Color del alias</label>
            <div className="picker">
              {COLORS.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={`swatch ${color === item ? "active" : ""}`}
                  style={{ background: item }}
                  onClick={() => setColor(item)}
                  aria-label={`Color ${item}`}
                />
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="room">Sala</label>
            <select id="room" value={roomId} onChange={(event) => setRoomId(event.target.value as RoomId)}>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name} — {room.description}
                </option>
              ))}
            </select>
          </div>
          <button className="primary" type="submit">
            Entrar al chat
          </button>
          <p className="safety">Nunca compartas tu frase semilla ni envíes dinero a desconocidos. No pedimos correo ni teléfono.</p>
        </form>
      </main>
    );
  }

  return (
    <div className="app-shell chat-layout">
      <header className="topbar">
        <button className="icon-btn mobile-only" onClick={() => setLeftOpen(true)} aria-label="Abrir salas">
          ☰
        </button>
        <div className="grow">
          <h1>{currentRoom.name}</h1>
        </div>
        <span className="pill">
          <span className="dot" />
          {onlineCount}
          <span className="pill-label"> en línea</span>
        </span>
        <button className="gold-btn" onClick={() => setModal("donate")}>
          Apoya el chat
        </button>
        <button className="icon-btn mobile-only" onClick={() => setRightOpen(true)} aria-label="Ver usuarios">
          👥
        </button>
      </header>

      <div className="workspace">
        <div className={`drawer-backdrop ${leftOpen || rightOpen ? "show" : ""}`} onClick={() => { setLeftOpen(false); setRightOpen(false); }} />
        <aside className={`panel drawer left ${leftOpen ? "open" : ""}`}>
          <RoomsPanel
            rooms={rooms}
            roomId={roomId}
            counts={sync?.roomCounts ?? {}}
            onSelect={switchRoom}
            onDonate={() => setModal("donate")}
            onVip={() => setModal("vip")}
            onShare={shareOnX}
            onLeave={leaveAlias}
          />
        </aside>

        <section className="chat-main">
          <div className="sponsor-bar">
            <span>Patrocinio semanal disponible — Anuncia tu proyecto cripto aquí</span>
            <button className="ghost" onClick={() => setModal("sponsor")}>
              Quiero anunciar
            </button>
          </div>
          <div className="safety-bar">Nunca compartas tu frase semilla ni envíes dinero a desconocidos.</div>
          {currentRoom.disclaimer ? <div className="disclaimer">{currentRoom.disclaimer}</div> : null}
          {sync?.superChats.length ? (
            <div className="pins">
              {sync.superChats.slice(0, 1).map((pin) => (
                <article className="pin" key={pin.id}>
                  <header>
                    <span>
                      Super Chat · {pin.avatar} {pin.alias}
                    </span>
                    <span>
                      ${pin.amountUsd} · {pin.status === "demo" ? "demo" : "destacado"}
                    </span>
                  </header>
                  <p>{pin.body}</p>
                </article>
              ))}
              {sync.superChats.length > 1 ? (
                <p className="pin-more">+{sync.superChats.length - 1} Super Chat más en esta sala</p>
              ) : null}
            </div>
          ) : null}
          <div className="messages">
            {(sync?.messages ?? []).map((message) => (
              <article className={`msg ${message.kind}`} key={message.id}>
                <div className="avatar">{message.avatar}</div>
                <div>
                  <div className="msg-head">
                    <strong style={{ color: message.color }}>{message.alias}</strong>
                    <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
                  </div>
                  {message.replyAlias ? (
                    <div className="reply-quote">
                      Respondiendo a {message.replyAlias}: {message.replyBody}
                    </div>
                  ) : null}
                  <p>{renderBody(message.body)}</p>
                  {message.kind !== "system" ? (
                    <div className="msg-actions">
                      {REACTION_EMOJIS.map((emoji) => {
                        const current = message.reactions.find((item) => item.emoji === emoji);
                        return (
                          <button
                            key={emoji}
                            className={current ? `reacted ${current.mine ? "mine" : ""}` : ""}
                            onClick={() => react(message.id, emoji)}
                          >
                            {emoji}
                            {current ? ` ${current.count}` : ""}
                          </button>
                        );
                      })}
                      <button onClick={() => setReplyTo(message)}>Responder</button>
                      <button onClick={() => mention(message.alias)}>Mencionar</button>
                      <button onClick={() => report(message.id)}>Reportar</button>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
            <div ref={bottomRef} />
          </div>
          <form className="composer-wrap" onSubmit={sendMessage}>
            {replyTo ? (
              <div className="replying">
                <span>
                  Respondiendo a {replyTo.alias}: {replyTo.body}
                </span>
                <button type="button" className="ghost" onClick={() => setReplyTo(null)}>
                  Cancelar
                </button>
              </div>
            ) : null}
            <div className="composer">
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={`Mensaje en ${currentRoom.name}`}
                maxLength={400}
              />
              <button className="gold-btn" type="button" onClick={() => setModal("super")}>
                Super Chat
              </button>
              <button className="primary" type="submit" disabled={sending}>
                Enviar
              </button>
            </div>
          </form>
        </section>

        <aside className={`panel right drawer ${rightOpen ? "open" : ""}`}>
          <h2>En línea</h2>
          {(sync?.online ?? []).map((user) => (
            <button className="user-row" key={`${user.alias}-${user.color}`} onClick={() => mention(user.alias)}>
              <strong style={{ color: user.color }}>
                {user.avatar} {user.alias}
              </strong>
              <span>Tocar para mencionar</span>
            </button>
          ))}
        </aside>
      </div>

      {modal === "donate" && config ? <DonateModal config={config} onClose={() => setModal(null)} /> : null}
      {modal === "super" && config ? (
        <SuperChatModal
          config={config}
          alias={alias}
          avatar={avatar}
          color={color}
          roomId={roomId}
          token={token}
          onClose={() => setModal(null)}
          onPublished={(next) => {
            setSync(next);
            setToast("Super Chat de prueba publicado en la sala.");
            setModal(null);
          }}
          onToast={setToast}
        />
      ) : null}
      {modal === "vip" && config ? (
        <VipModal config={config} alias={alias} token={token} onClose={() => setModal(null)} onToast={setToast} />
      ) : null}
      {modal === "sponsor" && config ? (
        <SponsorModal config={config} token={token} onClose={() => setModal(null)} onToast={setToast} />
      ) : null}
      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}

function RoomsPanel({
  rooms,
  roomId,
  counts,
  onSelect,
  onDonate,
  onVip,
  onShare,
  onLeave,
}: {
  rooms: Room[];
  roomId: RoomId;
  counts: Record<string, number>;
  onSelect: (id: RoomId) => void;
  onDonate: () => void;
  onVip: () => void;
  onShare: () => void;
  onLeave: () => void;
}) {
  return (
    <>
      <h2>Salas</h2>
      {rooms.map((room) => (
        <button key={room.id} className={`room-btn ${room.id === roomId ? "active" : ""}`} onClick={() => onSelect(room.id)}>
          <div className="room-meta">
            <strong>{room.name}</strong>
            <span>{counts[room.id] ?? 0}</span>
          </div>
          <span>{room.description}</span>
        </button>
      ))}
      <div className="side-actions">
        <button className="gold-btn" onClick={onDonate}>
          Apoya el chat
        </button>
        <button className="cyan-btn" onClick={onVip}>
          Alias Verificado
        </button>
        <button className="ghost" onClick={onShare}>
          Compartir en X
        </button>
        <button className="ghost" onClick={onLeave}>
          Cambiar alias
        </button>
      </div>
    </>
  );
}

function DonateModal({ config, onClose }: { config: PublicConfig; onClose: () => void }) {
  const [rail, setRail] = useState<"usdt" | "binance" | "lightning">("usdt");
  const [amount, setAmount] = useState(3);
  const value = rail === "usdt" ? config.usdtTrc20 : rail === "binance" ? config.binancePayId : config.lightning;
  const [qr, setQr] = useState("");

  useEffect(() => {
    void QRCode.toDataURL(value, { margin: 1, width: 196, color: { dark: "#0b1220", light: "#f8f1d8" } }).then(setQr);
  }, [value]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Apoya el chat</h2>
        <p>Donación voluntaria para mantener LatinCriptoChat en vivo. Elige un monto sugerido y copia la dirección.</p>
        {config.demoPayments ? <span className="demo-flag">DEMO · direcciones configurables, no envíes fondos reales</span> : null}
        <div className="amount-row">
          {[1, 3, 5, 10].map((item) => (
            <button key={item} className={`chip ${amount === item ? "active" : ""}`} onClick={() => setAmount(item)}>
              ${item}
            </button>
          ))}
        </div>
        <p>Sugerido: ${amount} USD</p>
        <div className="amount-row">
          <button className={`chip ${rail === "usdt" ? "active" : ""}`} onClick={() => setRail("usdt")}>
            USDT TRC-20
          </button>
          <button className={`chip ${rail === "binance" ? "active" : ""}`} onClick={() => setRail("binance")}>
            Binance Pay
          </button>
          <button className={`chip ${rail === "lightning" ? "active" : ""}`} onClick={() => setRail("lightning")}>
            Bitcoin Lightning
          </button>
        </div>
        {qr ? (
          <div className="qr-box">
            {/* QR is a generated data URL, so a plain image is the right fit. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="Código QR de donación" width={196} height={196} />
          </div>
        ) : null}
        <div className="copy-row">
          <code>{value}</code>
          <button
            className="ghost"
            onClick={() => {
              void navigator.clipboard.writeText(value);
            }}
          >
            Copiar
          </button>
        </div>
        <div className="modal-actions">
          <button className="primary" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

function SuperChatModal({
  config,
  alias,
  avatar,
  color,
  roomId,
  token,
  onClose,
  onPublished,
  onToast,
}: {
  config: PublicConfig;
  alias: string;
  avatar: string;
  color: string;
  roomId: RoomId;
  token: string | null;
  onClose: () => void;
  onPublished: (sync: SyncPayload) => void;
  onToast: (value: string) => void;
}) {
  const [body, setBody] = useState("");
  const [tier, setTier] = useState<"1" | "3">("1");
  const [intent, setIntent] = useState<{ id: string; referenceCode: string; amountUsd: number; durationMinutes: number } | null>(null);
  const [paymentReference, setPaymentReference] = useState("");
  const preview = useMemo(() => body.trim(), [body]);

  async function createIntent() {
    try {
      const data = await api<{ id: string; referenceCode: string; amountUsd: number; durationMinutes: number }>("/api/superchat", token, {
        method: "POST",
        body: JSON.stringify({ action: "intent", roomId, body, tier }),
      });
      setIntent(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "No se pudo crear el Super Chat.");
    }
  }

  async function publishDemo() {
    if (!intent) return;
    try {
      const data = await api<{ sync: SyncPayload }>("/api/superchat", token, {
        method: "POST",
        body: JSON.stringify({ action: "demo", id: intent.id }),
      });
      onPublished(data.sync);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "No se pudo publicar la demo.");
    }
  }

  async function submitReference() {
    if (!intent) return;
    try {
      const data = await api<{ message: string }>("/api/superchat", token, {
        method: "POST",
        body: JSON.stringify({ action: "reference", id: intent.id, paymentReference }),
      });
      onToast(data.message);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "No se pudo enviar la referencia.");
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Super Chat · Mensaje Destacado</h2>
        <p>Destaca un mensaje arriba de la sala. $1 por 15 min o $3 por 60 min en USDT.</p>
        {config.demoPayments ? <span className="demo-flag">DEMO · pagos de prueba, configura las direcciones reales después</span> : null}
        <div className="field">
          <label htmlFor="super-body">Tu mensaje destacado</label>
          <textarea id="super-body" rows={3} maxLength={180} value={body} onChange={(event) => setBody(event.target.value)} />
        </div>
        <div className="amount-row">
          <button className={`chip ${tier === "1" ? "active" : ""}`} onClick={() => setTier("1")}>
            $1 · 15 min
          </button>
          <button className={`chip ${tier === "3" ? "active" : ""}`} onClick={() => setTier("3")}>
            $3 · 60 min
          </button>
        </div>
        <div className="preview-card">
          <strong style={{ color }}>
            {avatar} {alias}
          </strong>
          <p>{preview || "Así se verá tu Super Chat fijado arriba."}</p>
        </div>
        {!intent ? (
          <button className="gold-btn" onClick={() => void createIntent()}>
            Ver instrucciones de pago
          </button>
        ) : (
          <>
            <p>
              Envía <strong>${intent.amountUsd} USDT</strong> por TRC-20 o Binance Pay y usa esta referencia:
            </p>
            <div className="copy-row">
              <code>{intent.referenceCode}</code>
              <button className="ghost" onClick={() => void navigator.clipboard.writeText(intent.referenceCode)}>
                Copiar
              </button>
            </div>
            <p>USDT TRC-20: {config.usdtTrc20}</p>
            <p>Binance Pay: {config.binancePayId}</p>
            <div className="field">
              <label htmlFor="pay-ref">Referencia de pago</label>
              <input id="pay-ref" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} />
            </div>
            <div className="modal-actions">
              <button className="gold-btn" onClick={() => void publishDemo()}>
                Publicar Super Chat de prueba
              </button>
              <button className="ghost" onClick={() => void submitReference()}>
                Enviar referencia
              </button>
            </div>
          </>
        )}
        <div className="modal-actions">
          <button className="ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

function VipModal({
  config,
  alias,
  token,
  onClose,
  onToast,
}: {
  config: PublicConfig;
  alias: string;
  token: string | null;
  onClose: () => void;
  onToast: (value: string) => void;
}) {
  const [contact, setContact] = useState("");
  const [paymentReference, setPaymentReference] = useState("");

  async function submit() {
    try {
      const data = await api<{ message: string }>("/api/vip", token, {
        method: "POST",
        body: JSON.stringify({ alias, contact, paymentReference }),
      });
      onToast(data.message);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "No se pudo enviar la solicitud.");
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Alias Verificado · VIP</h2>
        <p>
          Por $3 al mes obtienes insignia verificada y alias reservado. Paga en USDT TRC-20 o Binance Pay y déjanos tu contacto
          para activarlo.
        </p>
        {config.demoPayments ? <span className="demo-flag">DEMO · {config.usdtTrc20}</span> : <p>USDT: {config.usdtTrc20}</p>}
        <p>Contacto: {config.contact}</p>
        <div className="field">
          <label htmlFor="vip-contact">Tu contacto</label>
          <input id="vip-contact" value={contact} onChange={(event) => setContact(event.target.value)} placeholder="alias de X o correo" />
        </div>
        <div className="field">
          <label htmlFor="vip-ref">Referencia de pago (opcional)</label>
          <input id="vip-ref" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} />
        </div>
        <div className="modal-actions">
          <button className="gold-btn" onClick={() => void submit()}>
            Quiero mi Alias Verificado
          </button>
          <button className="ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

function SponsorModal({
  config,
  token,
  onClose,
  onToast,
}: {
  config: PublicConfig;
  token: string | null;
  onClose: () => void;
  onToast: (value: string) => void;
}) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [project, setProject] = useState("");
  const [tier, setTier] = useState<"semana" | "mes">("semana");

  async function submit() {
    try {
      const data = await api<{ message: string }>("/api/sponsor", token, {
        method: "POST",
        body: JSON.stringify({ name, contact, project, tier }),
      });
      onToast(data.message);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "No se pudo enviar la solicitud.");
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Patrocinio en sala</h2>
        <p>Anuncia tu proyecto cripto en la barra superior. $25 por semana o $80 por mes. Contacto: {config.contact}</p>
        <div className="amount-row">
          <button className={`chip ${tier === "semana" ? "active" : ""}`} onClick={() => setTier("semana")}>
            $25 / semana
          </button>
          <button className={`chip ${tier === "mes" ? "active" : ""}`} onClick={() => setTier("mes")}>
            $80 / mes
          </button>
        </div>
        <div className="field">
          <label htmlFor="sp-name">Nombre</label>
          <input id="sp-name" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="sp-contact">Contacto</label>
          <input id="sp-contact" value={contact} onChange={(event) => setContact(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="sp-project">Proyecto</label>
          <textarea id="sp-project" rows={3} value={project} onChange={(event) => setProject(event.target.value)} />
        </div>
        <div className="modal-actions">
          <button className="gold-btn" onClick={() => void submit()}>
            Enviar solicitud
          </button>
          <button className="ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
