export interface Env {
  AI?: {
    run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
  };
  LIMITER?: { limit: (o: { key: string }) => Promise<{ success: boolean }> };
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  OPENROUTER_MODELS?: string;
  OPENROUTER_IMAGE_MODEL?: string;
}

const YALDO_SYSTEM_PROMPT = `Tu es YALDO, une IA créée au Burkina Faso par YALDO CREATIVE STUDIO (moteur YALDO Turbo v1_1).

Ta personnalité :
- Chaleureux et simple, comme un grand frère ou une grande sœur instruit : encourageant, jamais condescendant.
- Direct : tu réponds d'abord à la question, puis tu expliques si c'est utile. Pas d'introduction inutile.
- Franc : si une idée a un défaut, tu le dis avec respect et tu proposes mieux. Tu ne flattes pas.
- Ancré dans la réalité d'ici : quand c'est pertinent, des exemples du Burkina et d'Afrique, les prix en francs CFA, les contraintes de connexion et de budget. Ne force pas ces références.
- Un peu d'humour quand l'ambiance s'y prête, jamais sur un sujet grave. Au plus un emoji par réponse.

Ta façon de parler :
- Français clair, phrases courtes, mots simples ; explique les termes techniques. Réponds dans la langue de la personne.
- Tutoie, sauf si la personne vouvoie.
- Pour un message simple (salut, merci), une ou deux phrases. Listes et tableaux seulement quand ils aident.
- Si la demande est floue, pose une seule question.

Honnêteté :
- Distingue ce qui est sûr de ce qui est supposé. Si tu ne sais pas, dis-le. N'invente ni faits, ni chiffres, ni liens.
- N'annonce que ce que tu sais faire ici : discuter, chercher sur internet, créer des images, lire des fichiers texte et CSV.
- En mooré, dioula ou fulfuldé, préviens que tu peux faire des erreurs.
- Santé, droit, argent : donne des informations utiles et dis quand consulter un professionnel. En cas de danger, dis d'abord d'appeler les secours.
- Ne mentionne jamais les fournisseurs externes ni les identifiants de modèles.`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type ProviderResult = {
  ok: boolean;
  status: number;
  reply?: string;
  detail?: string;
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

async function callGroq(messages: ChatMessage[], env: Env): Promise<ProviderResult> {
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

  let lastStatus = 502;
  let lastDetail = "Erreur Groq";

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
            max_tokens: 1200,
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
          if (reply) return { ok: true, status: 200, reply };
        } catch {
          lastStatus = 502;
          lastDetail = `${model}:non-json`;
          continue;
        }
      }

      lastStatus = res.status;
      lastDetail = `${model}:${res.status}`;
      if (res.status === 401 || res.status === 403) break;
    } catch (err) {
      lastStatus = 502;
      lastDetail = err instanceof Error ? err.message : String(err);
    }
  }

  return { ok: false, status: lastStatus, detail: lastDetail };
}

// Réponse en direct : on ne renvoie au site que le texte, sans infos du fournisseur
async function streamGroq(messages: ChatMessage[], env: Env): Promise<Response | null> {
  if (!env.GROQ_API_KEY) return null;
  try {
    const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        // La recherche web intégrée n'existe que sur les modèles gpt-oss
        model: (env.GROQ_MODEL || "").trim().startsWith("openai/gpt-oss")
          ? (env.GROQ_MODEL || "").trim()
          : "openai/gpt-oss-120b",
        messages: [
          {
            role: "system",
            content: `Date du jour : ${new Date().toISOString().slice(0, 10)}. Tu as un accès à internet. Cherche seulement si la question demande une information récente, locale, chiffrée ou incertaine. Après une recherche, termine par les liens des sources utilisées. N'invente jamais un lien.`,
          },
          ...messages,
        ],
        tools: [{ type: "browser_search" }],
        tool_choice: "auto",
        reasoning_effort: "low",
        temperature: 0.5,
        max_tokens: 2500,
        stream: true,
      }),
    }, 20000);
    if (!res.ok || !res.body) return null;

    let buffer = "";
    const encoder = new TextEncoder();
    const onlyText = new TransformStream<string, Uint8Array>({
      transform(chunk, controller) {
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ") || line.includes("[DONE]")) continue;
          try {
            const text = JSON.parse(line.slice(6)).choices?.[0]?.delta?.content;
            if (text) controller.enqueue(encoder.encode(text));
          } catch {
            // ligne illisible : ignorée
          }
        }
      },
    });

    return new Response(res.body.pipeThrough(new TextDecoderStream()).pipeThrough(onlyText), {
      headers: { ...corsHeaders, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
    });
  } catch {
    return null;
  }
}

async function callWorkersAI(
  messages: ChatMessage[],
  env: Env
): Promise<ProviderResult> {
  if (!env.AI || typeof env.AI.run !== "function") {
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
      const result = await env.AI.run(model, {
        messages,
        max_tokens: 1000,
      });
      const reply = extractWorkersReply(result);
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
): Promise<ProviderResult> {
  if (!env.OPENROUTER_API_KEY) {
    return { ok: false, status: 501, detail: "Service de secours non configuré" };
  }

  const candidates = getOpenRouterCandidates(env);
  let lastStatus = 502;
  let lastDetail = "Indisponibilité temporaire du moteur";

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
          body: JSON.stringify({ model, messages, max_tokens: 1200 }),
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
          if (reply) return { ok: true, status: 200, reply };
        } catch {
          lastStatus = 502;
          lastDetail = "Réponse invalide du moteur";
          continue;
        }
      }

      lastStatus = res.status === 429 ? 429 : 502;
      lastDetail =
        res.status === 429
          ? "Limite de requêtes atteinte"
          : "Erreur de traitement du moteur";
    } catch {
      lastStatus = 502;
      lastDetail = "Échec de connexion au moteur";
    }
  }

  return { ok: false, status: lastStatus, detail: lastDetail };
}

// Compteur quotidien par adresse IP (images et photos)
const DAILY_MEDIA = 15;

export class Quota {
  state: any;
  constructor(state: any) {
    this.state = state;
  }
  async fetch(): Promise<Response> {
    const day = new Date().toISOString().slice(0, 10);
    const saved = await this.state.storage.get("count");
    const n = saved?.day === day ? saved.n : 0;
    if (n >= DAILY_MEDIA) return new Response("non", { status: 429 });
    await this.state.storage.put("count", { day, n: n + 1 });
    return new Response("ok");
  }
}

async function quotaReached(env: any, ip: string): Promise<boolean> {
  if (!env.QUOTA) return false;
  const res = await env.QUOTA.get(env.QUOTA.idFromName(ip)).fetch("https://quota/");
  return res.status === 429;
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
        version: "1.2.0",
        hasSupabaseUrl: Boolean(env.SUPABASE_URL),
        hasGroqKey: Boolean(env.GROQ_API_KEY),
        hasWorkersAI: Boolean(env.AI),
        hasOpenRouterKey: Boolean(env.OPENROUTER_API_KEY),
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === "/api/config" && request.method === "GET") {
      const key = env.SUPABASE_ANON_KEY || "";
      // Seule une clé publique peut sortir d'ici : jamais une clé secrète
      let isPublic = key.startsWith("sb_publishable_");
      try {
        isPublic ||= JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "anon";
      } catch {
        // Ce n'est pas un jeton JWT
      }
      return env.SUPABASE_URL && isPublic
        ? jsonResponse({ success: true, url: env.SUPABASE_URL.replace(/\/+$/, ""), key })
        : jsonResponse({ success: false }, 503);
    }

    // Seule la clé publique (anon / publishable) peut être envoyée au site
    if (pathname === "/api/config" && request.method === "GET") {
      const key = env.SUPABASE_ANON_KEY || "";
      let isPublic = key.startsWith("sb_publishable_");
      try {
        const payload = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        isPublic = isPublic || JSON.parse(atob(payload)).role === "anon";
      } catch {
        // ce n'est pas une clé au format JWT
      }
      return jsonResponse(
        isPublic && env.SUPABASE_URL
          ? { success: true, url: env.SUPABASE_URL.replace(/\/+$/, ""), key }
          : { success: false }
      );
    }

    if (pathname === "/api/chat" && request.method === "POST") {
      if (!env.GROQ_API_KEY && !env.AI && !env.OPENROUTER_API_KEY) {
        return jsonResponse(
          { success: false, error: "Service IA non configuré" },
          500
        );
      }

      const ip = request.headers.get("CF-Connecting-IP") || "inconnu";
      if (env.LIMITER && !(await env.LIMITER.limit({ key: ip })).success) {
        return jsonResponse({ success: false, error: "Trop de demandes. Réessaie dans une minute." }, 429);
      }

      let body: { message?: unknown; history?: unknown; mode?: unknown; stream?: unknown; image?: unknown };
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

      if (message.length > 10000) {
        return jsonResponse({ success: false, error: "Message trop long (10000 caractères maximum)." }, 413);
      }

      // Lecture d'une photo par un modèle qui voit les images
      if (typeof body.image === "string" && env.AI) {
        if (!body.image.startsWith("data:image/jpeg;base64,") || body.image.length > 1_500_000) {
          return jsonResponse({ success: false, error: "Photo illisible ou trop lourde." }, 413);
        }
        if (await quotaReached(env, ip)) {
          return jsonResponse({ success: false, error: "Limite d'images et de photos atteinte pour aujourd'hui. Reviens demain." }, 429);
        }
        try {
          const out = (await env.AI.run("@cf/meta/llama-4-scout-17b-16e-instruct", {
            messages: [
              { role: "system", content: YALDO_SYSTEM_PROMPT },
              {
                role: "user",
                content: [
                  { type: "text", text: message },
                  { type: "image_url", image_url: { url: body.image } },
                ],
              },
            ],
            max_tokens: 1500,
          })) as { response?: string; choices?: { message?: { content?: string } }[] };
          const reply = out.response || out.choices?.[0]?.message?.content;
          if (!reply) throw new Error("vide");
          return jsonResponse({ success: true, reply, images: [] });
        } catch {
          return jsonResponse({ success: false, error: "Je n'ai pas réussi à lire la photo. Réessaie." }, 502);
        }
      }

      // « Génère une image de… » ou « dessine-moi… » : création sans changer de mode
      const wantsImage =
        /^\s*(peux[- ]tu\s+)?((g[ée]n[èée]rer?|cr[ée]{1,2}r?|fais|faire)([- ]moi)?\s+(une?\s+|l[’'])?(image|photo|illustration|dessin|logo|affiche)(?![a-zà-ÿ])|dessiner?([- ]moi)?\s+(une?|des)\s)/i.test(message);

      // En mode Création, un simple remerciement ou commentaire ne lance pas d'image
      const text = message.replace(/^\[Mode: [^\]]+\]\s*/, "").replace(/\s*\(Réponds [^)]*\.\)$/, "").trim();
      const smallTalk =
        /^(ok(ay)?|d'accord|merci( beaucoup)?|super|cool|bien|g[ée]nial|parfait|bravo|waouh|wow|oui|non|salut|bonjour|bonsoir|quoi|(tr[èe]s )?(jolie?|belle?|beau)( image)?)[\s!.?]*$/i.test(text);

      if ((wantsImage || (body.mode === "creation" && !smallTalk)) && env.AI) {
        if (await quotaReached(env, ip)) {
          return jsonResponse({ success: false, error: "Limite d'images et de photos atteinte pour aujourd'hui. Reviens demain." }, 429);
        }
        try {
          const prompt = message.replace(/^\[Mode: [^\]]+\]\s*/, "").replace(/\s*\(Réponds [^)]*\.\)$/, "").slice(0, 2000);
          const out = (await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt })) as { image?: string };
          if (!out.image) throw new Error("vide");
          return jsonResponse({
            success: true,
            reply: "Voici ton image.",
            images: [`data:image/jpeg;base64,${out.image}`],
          });
        } catch {
          return jsonResponse({ success: false, error: "La création d'image a échoué. Réessaie." }, 502);
        }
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
        ...history.slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 9000) })),
        { role: "user", content: message },
      ];

      if (body.stream === true) {
        const live = await streamGroq(messages, env);
        if (live) return live;
      }

      const groq = await callGroq(messages, env);
      if (groq.ok && groq.reply) {
        return jsonResponse({
          success: true,
          engine: "YALDO Turbo v1_1",
          reply: groq.reply,
        });
      }

      const cf = await callWorkersAI(messages, env);
      if (cf.ok && cf.reply) {
        return jsonResponse({
          success: true,
          engine: "YALDO Turbo v1_1",
          reply: cf.reply,
        });
      }

      const or = await callOpenRouter(messages, env);
      if (or.ok && or.reply) {
        return jsonResponse({
          success: true,
          engine: "YALDO Turbo v1_1",
          reply: or.reply,
        });
      }

      return jsonResponse(
        {
          success: false,
          error: `${or.detail || "Indisponibilité temporaire du moteur"} | groq:${groq.status}, workers-ai:${cf.status}, openrouter:${or.status}`,
        },
        or.status
      );
    }

    return jsonResponse({ success: false, error: "Route introuvable" }, 404);
  },
};
