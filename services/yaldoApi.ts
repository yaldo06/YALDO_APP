export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
}

export type ToolMode = 'chat' | 'recherche' | 'creation' | 'documents' | 'ingenierie';

const API_BASE = 'https://yaldo-api-v1.yz0ne-ultimate.workers.dev';

function lengthHint(mode?: ToolMode): string {
  if (mode === 'creation') return '';
  const length = localStorage.getItem('yaldo_longueur');
  if (length === 'courte') return '\n\n(Réponds brièvement.)';
  if (length === 'détaillée') return '\n\n(Réponds de façon détaillée.)';
  return '';
}

export async function sendChatMessage(
  message: string,
  history: ChatMessage[] = [],
  options?: { mode?: ToolMode; signal?: AbortSignal }
): Promise<{ reply: string; images?: string[]; engine?: string }> {
  const modePrefix =
    options?.mode && options.mode !== 'chat'
      ? `[Mode: ${options.mode.toUpperCase()}] ` : '';  const res = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options?.signal,
    body: JSON.stringify({
      message: `${modePrefix}${message}${lengthHint(options?.mode)}`,
      mode: options?.mode ?? 'chat',
      history: history.map(({ role, content }) => ({ role, content })),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    reply?: string;
    images?: string[];
    imageUrl?: string;
    engine?: string;
    error?: string;
  };

  if (!res.ok || !data.success) {
    throw new Error(data.error || `Erreur API (${res.status})`);
  }

  const images = [
    ...(Array.isArray(data.images) ? data.images : []),
    ...(data.imageUrl ? [data.imageUrl] : []),
  ];

  return { reply: data.reply ?? '', images, engine: data.engine };
}
