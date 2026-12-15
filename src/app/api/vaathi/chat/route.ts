import { NextRequest } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { evaluatePreLLMGuardrail } from "@/lib/vaathi/guardrails";
import { checkSemanticCache } from "@/lib/vaathi/cache";
import { executeSinglePassVaathi, resolveGroqModel } from "@/lib/vaathi/agent";

export const runtime = "nodejs";
export const maxDuration = 60;

const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "system"]),
        content: z.string().trim().min(1).max(16000),
      })
    )
    .min(1)
    .max(30),
});

const DEGRADED_FALLBACK_MESSAGE =
  "Valarchi Vaathi's AI models are temporarily busy or unavailable right now. Please retry in a few seconds, or use our instant built-in calculators (SIP, Goal Planner, Retirement, Tax Regime, EMI, and Mutual Fund Screener) directly from the navigation menu.";

function isTransientOrUnavailable(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: string; message?: string };
  const status = anyErr?.status;
  if (status === 429 || status === 404 || (typeof status === "number" && status >= 500)) {
    return true;
  }
  const msg = `${anyErr?.message || ""} ${anyErr?.code || ""} ${String(err)}`.toLowerCase();
  if (status === 400 && (msg.includes("tool_use_failed") || msg.includes("tool call validation failed"))) {
    return true;
  }
  return (
    msg.includes("429") ||
    msg.includes("500") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("504") ||
    msg.includes("tool_use_failed") ||
    msg.includes("tool call validation failed") ||
    msg.includes("rate limit") ||
    msg.includes("quota exceeded") ||
    msg.includes("model_not_found") ||
    msg.includes("does not exist") ||
    msg.includes("decommissioned") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("fetch failed") ||
    msg.includes("timed out") ||
    msg.includes("timeout") ||
    msg.includes("aborted") ||
    msg.includes("api key") ||
    msg.includes("not configured")
  );
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, "/api/vaathi/chat", 20, 60_000);
  if (!rl.allowed) {
    return new Response(
      JSON.stringify({ error: "Too many chat requests. Please wait a moment and try again." }),
      {
        status: 429,
        headers: { "Content-Type": "application/json", ...rl.headers },
      }
    );
  }

  try {
    const rawBody = await req.json();
    const parsed = chatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: "Invalid chat request payload." }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...rl.headers },
        }
      );
    }

    const { messages } = parsed.data;
    const latestMessage = messages[messages.length - 1]?.content || "";

    // PIPELINE STEP 1: Pre-LLM Guardrail Check (0 Tokens Spent!)
    const guardrail = evaluatePreLLMGuardrail(latestMessage);
    if (guardrail.intercepted && guardrail.content) {
      return createSSEResponse(
        { content: guardrail.content, toolsUsed: [] },
        rl.headers
      );
    }

    // PIPELINE STEP 2: Semantic Response Cache Check (0 Tokens Spent, 0ms Latency!)
    const cacheHit = checkSemanticCache(latestMessage);
    if (cacheHit) {
      return createSSEResponse(
        { content: cacheHit.answer, toolsUsed: cacheHit.toolsUsed || [] },
        rl.headers
      );
    }

    // PIPELINE STEP 3: Multi-Tier Failover (1st: Fast Gemini Flash Lite, 2nd: Groq, 3rd: Gemini Flash)
    const hasGoogleKey = !!(process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY);
    const hasGroqKey = !!process.env.GROQ_API_KEY;
    const candidateModels = Array.from(
      new Set([
        ...(hasGoogleKey ? [process.env.GEMINI_MODEL || "gemini-flash-lite-latest"] : []),
        ...(hasGroqKey ? [resolveGroqModel(process.env.GROQ_MODEL)] : []),
        ...(hasGoogleKey ? ["gemini-flash-latest"] : []),
      ])
    );

    let result: { content: string; toolsUsed: string[] } | null = null;

    for (const modelName of candidateModels) {
      try {
        result = await executeSinglePassVaathi(messages, modelName);
        break;
      } catch (err) {
        if (isTransientOrUnavailable(err)) {
          console.warn(`Model ${modelName} unavailable, trying fallback:`, err);
          continue;
        }
        throw err;
      }
    }

    if (!result) {
      return createSSEResponse(
        { content: DEGRADED_FALLBACK_MESSAGE, toolsUsed: [] },
        rl.headers
      );
    }

    return createSSEResponse(result, rl.headers);
  } catch (error) {
    console.error("Vaathi API route error:", error);
    return new Response(
      JSON.stringify({ error: "Unable to process chat request right now. Please try again." }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...rl.headers },
      }
    );
  }
}

/** Helper to format SSE Stream Response */
function createSSEResponse(
  payload: { content: string; toolsUsed: string[] },
  extraHeaders: Record<string, string> = {}
) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      if (payload.toolsUsed && payload.toolsUsed.length > 0) {
        const toolData = JSON.stringify({ type: "tools_used", tools: payload.toolsUsed });
        controller.enqueue(encoder.encode(`data: ${toolData}\n\n`));
      }

      if (payload.content) {
        const contentData = JSON.stringify({ type: "content", content: payload.content });
        controller.enqueue(encoder.encode(`data: ${contentData}\n\n`));
      }

      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      ...extraHeaders,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    },
  });
}
