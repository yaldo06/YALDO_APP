export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const DEFAULT_API_BASE = "https://yaldo-api-v1.yz0ne-ultimate.workers.dev";

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, "") ||
  DEFAULT_API_BASE;

export async function sendChatMessage(
  message: string,
  history: ChatMessage[] = []
): Promise<{ reply: string; engine?: string }> {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    reply?: string;
    engine?: string;
    error?: string;
  };

  if (!res.ok || !data.success) {
    throw new Error(data.error || `Erreur API (${res.status})`);
  }

  return { reply: data.reply ?? "", engine: data.engine };
}
