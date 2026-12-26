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

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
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

async function callGroq(
  messages: ChatMessage[],
  env: Env
): Promise<{ ok: boolean; status: number; reply?: string; detail?: string }> {
  if (!env.GROQ_API_KEY) {
    return { ok: false, status: 501, detail: "GROQ_API_KEY absent" };
  }

  const configuredModel = (env.GROQ_MODEL || "").trim();
  const candidates = [
    configuredModel,
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
  ].filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);

  let lastStatus = 502;
  let lastDetail = "Erreur Groq";

  for (const model of candidates) {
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
          max_tokens: 1200,
        }),
      },
      8500
    );

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const reply = data?.choices?.[0]?.message?.content?.trim();
      if (reply) return { ok: true, status: 200, reply };
    }

    const rawErr = await res.text().catch(() => "");
    lastStatus = res.status;
    lastDetail = `${model}:${res.status}:${rawErr.slice(0, 120)}`;
    if (res.status !== 404 && res.status !== 400) break;
  }

  return { ok: false, status: lastStatus, detail: lastDetail };
}

async function callWorkersAI(
  messages: ChatMessage[],
  env: Env
): Promise<{ ok: boolean; status: number; reply?: string; detail?: string }> {
  if (!env.AI) {
    return { ok: false, status: 501, detail: "Binding AI absent" };
  }

  const models = [
    "@cf/meta/llama-3.1-8b-instruct",
    "@cf/meta/llama-3.2-3b-instruct",
    "@cf/mistral/mistral-7b-instruct-v0.1",
  ];

  let lastDetail = "Workers AI échec";
  for (const model of models) {
    try {
      const result = (await env.AI.run(model, {
        messages,
        max_tokens: 1000,
      })) as { response?: string };

      const reply = result?.response?.trim();
      if (reply) return { ok: true, status: 200, reply };
      lastDetail = `${model}:empty`;
    } catch (err) {
      lastDetail = `${model}:${err instanceof Error ? err.message : String(err)}`;
    }
  }

  return { ok: false, status: 502, detail: lastDetail };
}

async function callOpenRouter(
  messages: ChatMessage[],
  env: Env
): Promise<{ ok: boolean; status: number; reply?: string; error: string }> {
  if (!env.OPENROUTER_API_KEY) {
    return {
      ok: false,
      status: 501,
      error: "Service de secours non configuré",
    };
  }

  const candidates = getOpenRouterCandidates(env);
  let lastError = "Indisponibilité temporaire du moteur";
  let lastStatus = 502;

  for (const model of candidates) {
    try {
      const upstream = await fetchWithTimeout(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ model, messages }),
        },
        9000
      );

      const rawText = await upstream.text();
      let data: {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };

      try {
        data = JSON.parse(rawText);
      } catch {
        lastError = "Réponse invalide du moteur";
        lastStatus = 502;
        continue;
      }

      if (!upstream.ok) {
        lastStatus = upstream.status === 429 ? 429 : 502;
        lastError =
          upstream.status === 429
            ? "Limite de requêtes atteinte"
            : "Erreur de traitement du moteur";
        continue;
      }

      const reply = data?.choices?.[0]?.message?.content?.trim();
      if (reply) {
        return { ok: true, status: 200, reply, error: "" };
      }
    } catch {
      lastError = "Échec de connexion au moteur";
      lastStatus = 502;
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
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
        version: "1.1.1",
        hasSupabaseUrl: Boolean(env.SUPABASE_URL),
        hasGroqKey: Boolean(env.GROQ_API_KEY),
        hasWorkersAI: Boolean(env.AI),
        hasOpenRouterKey: Boolean(env.OPENROUTER_API_KEY),
        timestamp: new Date().toISOString(),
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

      const debug: Array<{
        provider: string;
        status: number | string;
        detail?: string;
      }> = [];

      // 1. Groq (priorité vitesse)
      try {
        const g = await callGroq(messages, env);
        if (g.ok && g.reply) {
          return jsonResponse({
            success: true,
            engine: "YALDO Turbo v1_1",
            reply: g.reply,
          });
        }
        debug.push({ provider: "groq", status: g.status, detail: g.detail });
      } catch (err) {
        debug.push({
          provider: "groq",
          status: "exception",
          detail: String(err),
        });
      }

      // 2. Cloudflare Workers AI (secours local)
      try {
        const cf = await callWorkersAI(messages, env);
        if (cf.ok && cf.reply) {
          return jsonResponse({
            success: true,
            engine: "YALDO Turbo v1_1",
            reply: cf.reply,
          });
        }
        debug.push({
          provider: "workers-ai",
          status: cf.status,
          detail: cf.detail,
        });
      } catch (err) {
        debug.push({
          provider: "workers-ai",
          status: "exception",
          detail: String(err),
        });
      }

      // 3. OpenRouter (dernier recours)
      const or = await callOpenRouter(messages, env);
      if (or.ok && or.reply) {
        return jsonResponse({
          success: true,
          engine: "YALDO Turbo v1_1",
          reply: or.reply,
        });
      }
      debug.push({
        provider: "openrouter",
        status: or.status,
        detail: or.error,
      });

      const firstDetail = debug.find((d) => d.detail)?.detail || "";
      return jsonResponse(
        {
          success: false,
          error: `${or.error} | ${debug
            .map((d) => `${d.provider}:${d.status}`)
            .join(", ")}${firstDetail ? ` — ${firstDetail}` : ""}`,
          debug,
        },
        or.status
      );
    }

    return jsonResponse({ success: false, error: "Route introuvable" }, 404);
  },
};
