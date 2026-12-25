export interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
}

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
          { success: false, error: "OPENROUTER_API_KEY is not configured" },
          500
        );
      }

      let body: { message?: unknown; history?: unknown };
      try {
        body = await request.json();
      } catch {
        return jsonResponse(
          { success: false, error: "Invalid JSON body" },
          400
        );
      }

      const message =
        typeof body.message === "string" ? body.message.trim() : "";
      if (!message) {
        return jsonResponse(
          { success: false, error: "Field 'message' is required" },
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

      const model = env.OPENROUTER_MODEL || "openrouter/free";

      try {
        const upstream = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model,
              messages: [
                ...history.slice(-10),
                { role: "user", content: message },
              ],
            }),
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
          return jsonResponse(
            {
              success: false,
              error: "Upstream returned non-JSON response",
              status: upstream.status,
            },
            502
          );
        }

        if (!upstream.ok) {
          return jsonResponse(
            {
              success: false,
              error: data?.error?.message || "Upstream AI error",
              status: upstream.status,
            },
            502
          );
        }

        const reply = data?.choices?.[0]?.message?.content ?? "";
        return jsonResponse({
          success: true,
          model,
          reply,
        });
      } catch (err) {
        return jsonResponse(
          {
            success: false,
            error: "Failed to reach AI provider",
            message: err instanceof Error ? err.message : String(err),
          },
          502
        );
      }
    }

    return jsonResponse({ success: false, error: "Route not found" }, 404);
  },
};
