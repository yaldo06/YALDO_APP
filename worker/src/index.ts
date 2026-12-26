export interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  OPENROUTER_MODELS?: string;
  OPENROUTER_IMAGE_MODEL?: string;
}

const YALDO_SYSTEM_PROMPT = `Tu es YALDO IA, propulsé par le moteur YALDO Turbo v1_1 (YALDO — Intelligence • Création • Innovation), créé par YALDO CREATIVE STUDIO au Burkina Faso.
Règles :
- Ne mentionne jamais les fournisseurs externes (OpenRouter, Google, etc.) ni les identifiants de modèles bruts.
- Sois rigoureux, critique, objectif et transparent (distingue faits, analyses, hypothèses, estimations et incertitudes).
- Adapte la profondeur de réponse à la complexité, en tenant compte des réalités techniques et contextuelles lorsque c'est pertinent.`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

function getModelCandidates(env: Env): string[] {
  const fromList = (env.OPENROUTER_MODELS || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  if (fromList.length > 0) return fromList;

  const single = (env.OPENROUTER_MODEL || "").trim();
  return [single || "openrouter/free"];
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
        version: "1.0.0",
        hasSupabaseUrl: Boolean(env.SUPABASE_URL),
        hasOpenRouterKey: Boolean(env.OPENROUTER_API_KEY),
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === "/api/chat" && request.method === "POST") {
      if (!env.OPENROUTER_API_KEY) {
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

      const candidates = getModelCandidates(env);
      const messages = [
        { role: "system" as const, content: YALDO_SYSTEM_PROMPT },
        ...history.slice(-10),
        { role: "user" as const, content: message },
      ];

      let lastError = "Indisponibilité temporaire du moteur";
      let lastStatus = 502;

      for (const model of candidates) {
        try {
          const upstream = await fetch(
            "https://openrouter.ai/api/v1/chat/completions",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ model, messages }),
            }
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

          const reply = data?.choices?.[0]?.message?.content ?? "";
          return jsonResponse({
            success: true,
            engine: "YALDO Turbo v1_1",
            reply,
          });
        } catch {
          lastError = "Échec de connexion au moteur";
          lastStatus = 502;
        }
      }

      return jsonResponse(
        { success: false, error: lastError },
        lastStatus
      );
    }

    return jsonResponse({ success: false, error: "Route introuvable" }, 404);
  },
};
