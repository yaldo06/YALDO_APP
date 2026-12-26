      const debug: Array<{ provider: string; status: number | string; detail?: string }> = [];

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
        debug.push({ provider: "groq", status: g.status });
      } catch (err) {
        debug.push({ provider: "groq", status: "exception", detail: String(err) });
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
        debug.push({ provider: "workers-ai", status: cf.status });
      } catch (err) {
        debug.push({ provider: "workers-ai", status: "exception", detail: String(err) });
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
      debug.push({ provider: "openrouter", status: or.status, detail: or.error });

      return jsonResponse(
        {
          success: false,
          error: `${or.error} | ${debug.map((d) => `${d.provider}:${d.status}`).join(", ")}`,
          debug,
        },
        or.status
      );
