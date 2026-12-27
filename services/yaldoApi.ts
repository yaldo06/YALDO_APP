import { photoFor } from '../src/components/readFile';
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
}

export type ToolMode = 'chat' | 'recherche' | 'creation' | 'documents' | 'ingenierie';

const API_BASE = 'https://yaldo-api-v1.yz0ne-ultimate.workers.dev';

// Retire les repères de citation internes du type 【2†L10-L14】
function withoutMarks(text: string): string {
  return text.replace(/【[^】]*(】|$)/g, '');
}

function lengthHint(mode?: ToolMode): string {
  if (mode === 'creation') return '';
  if (localStorage.getItem('yaldo_revision') === 'oui') {
    return '\n\n(Mode Révision Bac : explique pas à pas avec un exemple. Pour un exercice ou un quiz, donne une seule question, attends la réponse, puis corrige.)';
  }
  const length = localStorage.getItem('yaldo_longueur');
  if (length === 'courte') return '\n\n(Réponds brièvement.)';
  if (length === 'détaillée') return '\n\n(Réponds de façon détaillée.)';
  return '';
}

export async function sendChatMessage(
  message: string,
  history: ChatMessage[] = [],
  options?: { mode?: ToolMode; signal?: AbortSignal; onToken?: (text: string) => void }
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
      stream: Boolean(options?.onToken),
      image: photoFor(message),
      history: history.map(({ role, content }) => ({ role, content })),
    }),
  });

  // Réponse en direct : texte brut reçu morceau par morceau
  if (res.ok && res.body && res.headers.get('Content-Type')?.startsWith('text/plain')) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let reply = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      reply += decoder.decode(value, { stream: true });
      options?.onToken?.(withoutMarks(reply));
    }
    reply = withoutMarks(reply);
    return { reply, images: [] };
  }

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
