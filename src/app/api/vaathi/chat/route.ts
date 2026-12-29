import { NextRequest } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { evaluateConversationGuardrail, sanitizeVaathiOutput } from "@/lib/vaathi/guardrails";
import { checkSemanticCache } from "@/lib/vaathi/cache";
import {
  executeSinglePassVaathi,
  getCandidateModels,
  isRateLimitError,
  isTransientOrUnavailable,
  LLM_TIMEOUT_MS,
} from "@/lib/vaathi/agent";
import { logger } from "@/lib/logger";
import type { ProofSource } from "@/lib/api/treg";

export const runtime = "nodejs";
export const maxDuration = 60;

const TOTAL_LLM_BUDGET_MS = 52_000;

const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(16000),
      })
    )
    .min(1)
    .max(30),
});

const DEGRADED_FALLBACK_MESSAGE =
  "Valarchi Vaathi's AI models are temporarily busy or unavailable right now. Please retry in a few seconds, or use our instant built-in calculators (SIP, Goal Planner, Retirement, Tax Regime, EMI, and Mutual Fund Screener) directly from the navigation menu.";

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

    // PIPELINE STEP 1: Pre-LLM Guardrail Check across all user turns (0 Tokens Spent!)
    const guardrail = evaluateConversationGuardrail(messages);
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

    // PIPELINE STEP 3: Multi-Model Failover (Groq gpt-oss-120b -> gpt-oss-20b -> qwen3.8-27b -> Gemini)
    const candidateModels = getCandidateModels();
    const deadline = Date.now() + TOTAL_LLM_BUDGET_MS;

    let result: {
      content: string;
      toolsUsed: string[];
      reasoning?: string;
      sources?: ProofSource[];
    } | null = null;

    for (const modelName of candidateModels) {
      const remainingMs = deadline - Date.now();
      if (remainingMs < 2_000) {
        console.warn("Vaathi LLM time budget exhausted before trying:", modelName);
        break;
      }

      try {
        const attemptTimeout = Math.min(LLM_TIMEOUT_MS, remainingMs);
        result = await executeSinglePassVaathi(messages, modelName, attemptTimeout);
        break;
      } catch (err) {
        if (isTransientOrUnavailable(err)) {
          logger.warn("vaathi_model_failover", {
            model: modelName,
            rateLimited: isRateLimitError(err),
            remainingMs: Math.max(0, deadline - Date.now()),
          });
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

    return createSSEResponse(
      {
        ...result,
        content: sanitizeVaathiOutput(result.content),
        reasoning: result.reasoning ? sanitizeVaathiOutput(result.reasoning) : undefined,
      },
      rl.headers
    );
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
  payload: {
    content: string;
    toolsUsed: string[];
    reasoning?: string;
    sources?: ProofSource[];
  },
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

      if (payload.reasoning) {
        const reasoningData = JSON.stringify({ type: "reasoning", content: payload.reasoning });
        controller.enqueue(encoder.encode(`data: ${reasoningData}\n\n`));
      }

      if (payload.sources && payload.sources.length > 0) {
        const sourcesData = JSON.stringify({ type: "sources", sources: payload.sources });
        controller.enqueue(encoder.encode(`data: ${sourcesData}\n\n`));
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
