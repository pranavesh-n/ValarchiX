import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatGroq } from "@langchain/groq";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage, SystemMessage, AIMessage, BaseMessage } from "@langchain/core/messages";
import { VAATHI_SYSTEM_PROMPT, getVaathiOpenUISystemPrompt } from "./system-prompt";
import { vaathiTools } from "./tools";
import { formatOptimizedMemory } from "./memory";
import { formatToolResultToOpenUI } from "./openui-formatter";

export const DEPRECATED_GROQ_MODELS: Record<string, string> = {
  "llama-3.1-8b-instant": "qwen/qwen3.8-27b",
  "llama-3.3-70b-versatile": "qwen/qwen3.8-27b",
  "llama-3.3-70b-specdec": "qwen/qwen3.8-27b",
  "llama3-70b-8192": "qwen/qwen3.8-27b",
  "llama3-8b-8192": "qwen/qwen3.8-27b",
  "llama-3.2-1b-preview": "qwen/qwen3.8-27b",
  "llama-3.2-3b-preview": "qwen/qwen3.8-27b",
  "llama-3.2-11b-vision-preview": "qwen/qwen3.8-27b",
  "llama-3.2-90b-vision-preview": "qwen/qwen3.8-27b",
  "openai/gpt-oss-20b": "qwen/qwen3.8-27b",
  "openai/gpt-oss-120b": "qwen/qwen3.8-27b",
  "openai/gpt-oss-safeguard-20b": "qwen/qwen3.8-27b",
};

export const DEFAULT_GROQ_MODEL = "qwen/qwen3.8-27b";

export function resolveGroqModel(model?: string): string {
  const chosen = model || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
  return DEPRECATED_GROQ_MODELS[chosen] || chosen;
}

export function isGeminiModel(modelName?: string): boolean {
  return !!modelName && (modelName.startsWith("gemini") || modelName.includes("google"));
}

/**
 * Create the valarchi Vaathi agent
 * Tier 1: Groq (qwen/qwen3.8-27b)
 * Tier 2: Google Gemini (gemini-flash-latest)
 */
export function createVaathiAgent(overrideModel?: string) {
  const groqApiKey = process.env.GROQ_API_KEY;
  const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;

  if (isGeminiModel(overrideModel) || (!groqApiKey && googleApiKey)) {
    const modelName = isGeminiModel(overrideModel)
      ? overrideModel!
      : (process.env.GEMINI_MODEL || "gemini-flash-latest");
    const geminiLlm = new ChatGoogleGenerativeAI({
      model: modelName,
      apiKey: googleApiKey,
      temperature: 0.7,
      maxOutputTokens: 4096,
    });
    return createReactAgent({ llm: geminiLlm, tools: vaathiTools });
  }

  if (!groqApiKey) {
    throw new Error("No AI API key found. Please configure GROQ_API_KEY or GOOGLE_API_KEY.");
  }

  const groqModel = resolveGroqModel(overrideModel);
  const groqLlm = new ChatGroq({
    model: groqModel,
    apiKey: groqApiKey,
    temperature: 0.5,
    maxTokens: 4096,
  });
  return createReactAgent({ llm: groqLlm, tools: vaathiTools });
}

const LLM_TIMEOUT_MS = 30_000;

async function invokeWithTimeout<T>(promise: Promise<T>, ms = LLM_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`LLM request timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Execute Vaathi using single-pass 1-call LLM execution
 * Tier 1: Groq models (Primary sub-second inference)
 * Tier 2: Google Gemini (Failover secondary tier)
 */
export async function executeSinglePassVaathi(
  messages: Array<{ role: string; content: string }>,
  overrideModel?: string
) {
  const groqApiKey = process.env.GROQ_API_KEY;
  const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;

  let llm: any;

  if (isGeminiModel(overrideModel) || (!groqApiKey && googleApiKey)) {
    if (!googleApiKey) {
      throw new Error("GOOGLE_API_KEY is not configured in environment variables.");
    }
    const modelName = isGeminiModel(overrideModel)
      ? overrideModel!
      : (process.env.GEMINI_MODEL || "gemini-flash-latest");
    llm = new ChatGoogleGenerativeAI({
      model: modelName,
      apiKey: googleApiKey,
      temperature: 0.7,
      maxOutputTokens: 4096,
    }).bindTools(vaathiTools);
  } else if (groqApiKey) {
    const groqModel = resolveGroqModel(overrideModel);
    llm = new ChatGroq({
      model: groqModel,
      apiKey: groqApiKey,
      temperature: 0.5,
      maxTokens: 4096,
    }).bindTools(vaathiTools);
  } else {
    throw new Error("No AI API key found. Please configure GROQ_API_KEY or GOOGLE_API_KEY.");
  }

  // Token-Optimized Memory: Sliding Window (Last 4 Messages) + Entity State Extraction
  const formatted = formatOptimizedMemory(messages, getVaathiOpenUISystemPrompt(), 4);

  // Call 1: Single LLM API Request with 30s timeout
  const response: any = await invokeWithTimeout(llm.invoke(formatted));

  const toolsUsedNames: string[] = [];
  const openuiDashboards: string[] = [];

  if (response.tool_calls && response.tool_calls.length > 0) {
    const toolsMap = new Map<string, any>();
    for (const t of vaathiTools) {
      toolsMap.set(t.name, t);
    }

    for (const tc of response.tool_calls) {
      const targetTool = toolsMap.get(tc.name);
      if (targetTool) {
        toolsUsedNames.push(tc.name);
        try {
          const rawResultStr = await targetTool.invoke(tc.args);
          const data = JSON.parse(rawResultStr);
          openuiDashboards.push(formatToolResultToOpenUI(tc.name, data));
        } catch (toolErr) {
          console.error(`Vaathi tool ${tc.name} failed:`, toolErr);
        }
      }
    }
  }

  const textContent =
    typeof response.content === "string"
      ? response.content.trim()
      : Array.isArray(response.content)
      ? response.content
          .map((block: unknown) =>
            typeof block === "string"
              ? block
              : typeof block === "object" && block !== null && "text" in block
              ? String((block as { text: unknown }).text)
              : ""
          )
          .join("")
          .trim()
      : "";

  let finalContent = "";
  if (openuiDashboards.length === 1) {
    finalContent = openuiDashboards[0];
  } else if (openuiDashboards.length > 1) {
    // Combine multiple tool dashboards into a single valid OpenUI Lang root Stack
    const cardRefs: string[] = [];
    const bodyLines: string[] = [];
    openuiDashboards.forEach((program, idx) => {
      const prefix = `t${idx}_`;
      const lines = program.split("\n").filter((l) => !l.startsWith("root = "));
      const names = new Set(
        lines.map((l) => l.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=/)?.[1]).filter(Boolean) as string[]
      );
      cardRefs.push(`${prefix}mainCard`);
      for (const line of lines) {
        let updated = line;
        for (const name of names) {
          updated = updated.replace(new RegExp(`\\b${name}\\b`, "g"), `${prefix}${name}`);
        }
        bodyLines.push(updated);
      }
    });
    finalContent = [`root = Stack([${cardRefs.join(", ")}])`, ...bodyLines].join("\n");
  } else {
    finalContent = textContent;
  }

  if (!finalContent.trim()) {
    finalContent =
      "I ran into an issue completing that calculation. Please verify your input numbers or try the ValarchiX calculators directly.";
  }

  return {
    content: finalContent,
    toolsUsed: toolsUsedNames
  };
}

/**
 * Convert chat messages from client format to LangChain format
 */
export function formatMessages(
  messages: Array<{ role: string; content: string }>
): BaseMessage[] {
  const formatted: BaseMessage[] = [new SystemMessage(VAATHI_SYSTEM_PROMPT)];

  for (const msg of messages) {
    if (msg.role === "user") {
      formatted.push(new HumanMessage(msg.content));
    } else if (msg.role === "assistant") {
      formatted.push(new AIMessage(msg.content));
    }
  }

  return formatted;
}
