export interface Env {
  AI?: {
    run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
  };
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  OPENROUTER_MODELS?: string;
  OPENROUTER_IMAGE_MODEL?: string;
}

const YALDO_SYSTEM_PROMPT = `Tu es YALDO IA, propulsé par le moteur YALDO Turbo v1_1 (YALDO — Intelligence • Création • Innovation), créé par YALDO CREATIVE STUDIO au Burkina Faso.
Règles :
- Ne mentionne jamais les fournisseurs externes (OpenRouter, Groq, Cloudflare, Google, etc.) ni les identifiants de modèles bruts.
- Sois rigoureux, critique, objectif et transparent (distingue faits, analyses, hypothèses, estimations et incertitudes).
- Adapte la profondeur de réponse à la complexité, en tenant compte des réalités techniques et contextuelles lorsque c'est pertinent.
- Structure proprement en Markdown sans coller de "--" devant les titres.`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type ProviderDiag = {
  ok: boolean;
  status: number | string;
  model?: string;
  replyPreview?: string;
  rawPreview?: string;
  detail?: string;
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function getOpenRouterCandidates(env: Env): string[] {
  const fromList = (env.OPENROUTER_MODELS || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  if (fromList.length > 0) return fromList;

  const single = (env.OPENROUTER_MODEL || "").trim();
  return [single || "openrouter/free"];
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 8500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractWorkersReply(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const r = result as Record<string, unknown>;
  if (typeof r.response === "string" && r.response.trim()) {
    return r.response.trim();
  }
  const choices = r.choices as Array<{ message?: { content?: string } }> | undefined;
  const content = choices?.[0]?.message?.content;
  if (typeof content === "string" && content.trim()) {
    return content.trim();
  }
  return "";
}

async function probeGroq(messages: ChatMessage[], env: Env): Promise<ProviderDiag> {
  if (!env.GROQ_API_KEY) {
    return { ok: false, status: 501, detail: "GROQ_API_KEY absent" };
  }

  const configured = (env.GROQ_MODEL || "").trim();
  const candidates = [
    configured,
    "openai/gpt-oss-120b",
    "llama-3.1-8b-instant",
    "llama-3.3-70b-versatile",
  ].filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);

  const attempts: string[] = [];

  for (const model of candidates) {
    try {
      const res = await fetchWithTimeout(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.GROQ_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.5,
            max_tokens: 400,
          }),
        },
        8500
      );

      const rawText = await res.text();
      if (res.ok) {
        try {
          const data = JSON.parse(rawText) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const reply = data?.choices?.[0]?.message?.content?.trim();
          if (reply) {
            return {
              ok: true,
              status: 200,
              model,
              replyPreview: reply.slice(0, 200),
            };
          }
        } catch {
          attempts.push(`${model}:200:non-json`);
          continue;
        }
      }

      attempts.push(`${model}:${res.status}:${rawText.slice(0, 160)}`);
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          status: res.status,
          model,
          detail: attempts.join(" | "),
        };
      }
    } catch (err) {
      attempts.push(`${model}:err:${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    ok: false,
    status: 404,
    detail: attempts.join(" | "),
  };
}

async function probeWorkersAI(
  messages: ChatMessage[],
  env: Env
): Promise<ProviderDiag> {
  if (!env.AI || typeof env.AI.run !== "function") {
    return {
      ok: false,
      status: 501,
      detail: "Binding env.AI absent ou invalide (vérifier wrangler.jsonc / déploiement)",
    };
  }

  const models = [
    "@cf/meta/llama-3.1-8b-instruct",
    "@cf/meta/llama-3.2-3b-instruct",
    "@cf/mistral/mistral-7b-instruct-v0.1",
  ];

  const attempts: string[] = [];

  for (const model of models) {
    try {
      const result = await env.AI.run(model, {
        messages,
        max_tokens: 300,
      });
      const reply = extractWorkersReply(result);
      if (reply) {
        return {
          ok: true,
          status: 200,
          model,
          replyPreview: reply.slice(0, 200),
        };
      }
      attempts.push(`${model}:empty:${JSON.stringify(result).slice(0, 180)}`);
    } catch (err) {
      const e = err as { message?: string; name?: string; stack?: string };
      const msg = e?.message || String(err);
      attempts.push(`${model}:throw:${e?.name || "Error"}:${msg.slice(0, 220)}`);
    }
  }

  return {
    ok: false,
    status: 502,
    detail: attempts.join(" | "),
  };
}

async function probeOpenRouter(
  messages: ChatMessage[],
  env: Env
): Promise<ProviderDiag> {
  if (!env.OPENROUTER_API_KEY) {
    return { ok: false, status: 501, detail: "OPENROUTER_API_KEY absent" };
  }

  const candidates = getOpenRouterCandidates(env);
  const attempts: string[] = [];

  for (const model of candidates) {
    try {
      const res = await fetchWithTimeout(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ model, messages, max_tokens: 300 }),
        },
        9000
      );

      const rawText = await res.text();
      if (res.ok) {
        try {
          const data = JSON.parse(rawText) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const reply = data?.choices?.[0]?.message?.content?.trim();
          if (reply) {
            return {
              ok: true,
              status: 200,
              model,
              replyPreview: reply.slice(0, 200),
            };
          }
        } catch {
          attempts.push(`${model}:200:non-json`);
          continue;
        }
      }

      attempts.push(`${model}:${res.status}:${rawText.slice(0, 160)}`);
    } catch (err) {
      attempts.push(`${model}:err:${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    ok: false,
    status: 429,
    detail: attempts.join(" | "),
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({
        success: true,
        service: "YALDO API",
        engine: "YALDO Turbo v1_1",
        creator: "YALDO CREATIVE STUDIO",
        status: "online",
        version: "1.1.2-diag",
        hasSupabaseUrl: Boolean(env.SUPABASE_URL),
        hasGroqKey: Boolean(env.GROQ_API_KEY),
        groqModelEnv: env.GROQ_MODEL ? "(set)" : "(unset)",
        hasWorkersAI: Boolean(env.AI),
        hasOpenRouterKey: Boolean(env.OPENROUTER_API_KEY),
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === "/api/debug-ai" && request.method === "GET") {
      const testMessages: ChatMessage[] = [
        { role: "user", content: "Réponds uniquement OK." },
      ];

      const [groq, workersAi, openrouter] = await Promise.all([
        probeGroq(testMessages, env),
        probeWorkersAI(testMessages, env),
        probeOpenRouter(testMessages, env),
      ]);

      return jsonResponse({
        success: true,
        timestamp: new Date().toISOString(),
        providers: { groq, workersAi, openrouter },
      });
    }

    if (pathname === "/api/chat" && request.method === "POST") {
      if (!env.GROQ_API_KEY && !env.AI && !env.OPENROUTER_API_KEY) {
        return jsonResponse(
          { success: false, error: "Service IA non configuré" },
          500
        );
      }

      let body: { message?: unknown; history?: unknown };
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ success: false, error: "JSON invalide" }, 400);
      }

      const message =
        typeof body.message === "string" ? body.message.trim() : "";
      if (!message) {
        return jsonResponse(
          { success: false, error: "Le champ 'message' est requis" },
          400
        );
      }

      const history = Array.isArray(body.history)
        ? body.history.filter(
            (item): item is { role: "user" | "assistant"; content: string } =>
              Boolean(item) &&
              (item.role === "user" || item.role === "assistant") &&
              typeof item.content === "string"
          )
        : [];

      const messages: ChatMessage[] = [
        { role: "system", content: YALDO_SYSTEM_PROMPT },
        ...history.slice(-8),
        { role: "user", content: message },
      ];

      const groq = await probeGroq(messages, env);
      if (groq.ok && groq.replyPreview) {
        return jsonResponse({
          success: true,
          engine: "YALDO Turbo v1_1",
          provider: "groq",
          reply: groq.replyPreview,
        });
      }

      const cf = await probeWorkersAI(messages, env);
      if (cf.ok && cf.replyPreview) {
        return jsonResponse({
          success: true,
          engine: "YALDO Turbo v1_1",
          provider: "workers-ai",
          reply: cf.replyPreview,
        });
      }

      const or = await probeOpenRouter(messages, env);
      if (or.ok && or.replyPreview) {
        return jsonResponse({
          success: true,
          engine: "YALDO Turbo v1_1",
          provider: "openrouter",
          reply: or.replyPreview,
        });
      }

      const debug = [
        { provider: "groq", ...groq },
        { provider: "workers-ai", ...cf },
        { provider: "openrouter", ...or },
      ];

      const summary = debug
        .map((d) => `${d.provider}:${d.status} (${d.detail || ""})`)
        .join(" || ");

      return jsonResponse(
        {
          success: false,
          error: `Limite de requêtes atteinte | ${summary}`,
          debug,
        },
        typeof or.status === "number" ? or.status : 502
      );
    }

    return jsonResponse({ success: false, error: "Route introuvable" }, 404);
  },
};
