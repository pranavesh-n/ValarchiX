import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatGroq } from "@langchain/groq";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage, SystemMessage, AIMessage, BaseMessage } from "@langchain/core/messages";
import { VAATHI_SYSTEM_PROMPT, getVaathiOpenUISystemPrompt } from "./system-prompt";
import { vaathiTools } from "./tools";
import { formatOptimizedMemory } from "./memory";
import { formatToolResultToOpenUI } from "./openui-formatter";
import { getLiveRates } from "@/lib/api/rates";

export const DEFAULT_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
] as const;

export const DEFAULT_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
] as const;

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
};

export const DEFAULT_GROQ_MODEL = DEFAULT_GROQ_MODELS[0];

export function resolveGroqModel(model?: string): string {
  const chosen = model || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
  return DEPRECATED_GROQ_MODELS[chosen] || chosen;
}

export function isGeminiModel(modelName?: string): boolean {
  return !!modelName && (modelName.startsWith("gemini") || modelName.includes("google"));
}

function parseModelList(raw?: string): string[] {
  return (raw || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

/**
 * Resolve ordered failover candidate models from environment config.
 * Tier 1: Groq models (GROQ_MODELS -> GROQ_MODEL -> gpt-oss-120b, gpt-oss-20b, qwen3.8-27b)
 * Tier 2: Google Gemini models (GEMINI_MODELS -> GEMINI_MODEL -> flash-lite, flash)
 */
export function getCandidateModels(env: NodeJS.ProcessEnv = process.env): string[] {
  const hasGroqKey = Boolean(env.GROQ_API_KEY);
  const hasGoogleKey = Boolean(env.GOOGLE_API_KEY || env.GEMINI_API_KEY);

  const groqConfigured = parseModelList(env.GROQ_MODELS);
  const groqModels = (
    groqConfigured.length > 0
      ? groqConfigured
      : env.GROQ_MODEL
        ? [env.GROQ_MODEL.trim(), ...DEFAULT_GROQ_MODELS]
        : [...DEFAULT_GROQ_MODELS]
  ).map((m) => DEPRECATED_GROQ_MODELS[m] || m);

  const geminiConfigured = parseModelList(env.GEMINI_MODELS);
  const geminiModels =
    geminiConfigured.length > 0
      ? geminiConfigured
      : env.GEMINI_MODEL
        ? [env.GEMINI_MODEL.trim(), ...DEFAULT_GEMINI_MODELS]
        : [...DEFAULT_GEMINI_MODELS];

  return Array.from(
    new Set([
      ...(hasGroqKey ? groqModels : []),
      ...(hasGoogleKey ? geminiModels : []),
    ])
  );
}

export const LLM_TIMEOUT_MS = 12_000;

/**
 * Create the Valarchi Vaathi ReAct agent (used by scratch/diagnostic scripts).
 * Tier 1: Groq (openai/gpt-oss-120b)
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
      maxRetries: 0,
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
    maxRetries: 0,
  });
  return createReactAgent({ llm: groqLlm, tools: vaathiTools });
}

export function isTransientOrUnavailable(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: string; message?: string };
  const status = anyErr?.status;
  if (
    status === 401 ||
    status === 403 ||
    status === 404 ||
    status === 429 ||
    (typeof status === "number" && status >= 500)
  ) {
    return true;
  }
  const msg = `${anyErr?.message || ""} ${anyErr?.code || ""} ${String(err)}`.toLowerCase();
  if (
    status === 400 &&
    (msg.includes("tool_use_failed") ||
      msg.includes("tool call validation failed") ||
      msg.includes("invalid_request_error") ||
      msg.includes("unsupported") ||
      msg.includes("not supported"))
  ) {
    return true;
  }
  return (
    msg.includes("401") ||
    msg.includes("403") ||
    msg.includes("429") ||
    msg.includes("500") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("504") ||
    msg.includes("tool_use_failed") ||
    msg.includes("tool call validation failed") ||
    msg.includes("invalid_request_error") ||
    msg.includes("rate limit") ||
    msg.includes("quota exceeded") ||
    msg.includes("model_not_found") ||
    msg.includes("does not exist") ||
    msg.includes("decommissioned") ||
    msg.includes("not supported") ||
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
function selectRelevantTools(query: string) {
  const q = query.toLowerCase();
  const hasNumbers = /\d/.test(q);
  const keywordMap: Array<[RegExp, string[]]> = [
    [/\bsip\b|systematic/i, ["sipCalculator", "goalPlanner"]],
    [/\blumpsum|one[- ]?time/i, ["lumpsumCalculator", "compoundInterestCalc"]],
    [/\bcompound|rule of 72|doubl/i, ["compoundInterestCalc"]],
    [/\bfd\b|fixed deposit|mutual fund|\bmf\b/i, ["fdVsMfCompare", "sipCalculator"]],
    [/\bgoal|house|car|wedding|education|lakhs?|crores?/i, ["goalPlanner", "sipCalculator"]],
    [/\bretire|fire\b|pension|corpus/i, ["retirementCalc", "swpCalc", "npsCalc"]],
    [/\btax|regime|80c|slab|hra/i, ["taxCompare", "hraExemptionCalc"]],
    [/\bppf|epf|nps|ssy|sukanya|apy|atal|pomis|\brd\b|recurring/i, ["ppfCalc", "epfCalc", "npsCalc", "ssyCalc", "apyCalc", "pomisCalc", "rdCalc"]],
    [/\bemi|loan|mortgage|home loan/i, ["emiCalc", "rentVsBuyCalc"]],
    [/\bemergency|safety|buffer/i, ["emergencyFundCalc"]],
    [/\bdelay|latte|coffee|habit/i, ["costOfDelayCalc", "latteFactorCalc"]],
    [/\brent\b|\bbuy\b|property/i, ["rentVsBuyCalc"]],
    [/\bnet worth|hlv|term|insurance|gratuity|credit card|debt/i, ["netWorthCalc", "hlvCalc", "gratuityCalc", "creditCardPayoffCalc"]],
  ];

  const matched = new Set<string>();
  for (const [regex, names] of keywordMap) {
    if (regex.test(q)) names.forEach((n) => matched.add(n));
  }

  if (matched.size > 0) {
    return vaathiTools.filter((t) => matched.has(t.name));
  }
  if (!hasNumbers) {
    return [];
  }
  const core = new Set(["sipCalculator", "lumpsumCalculator", "goalPlanner", "retirementCalc", "taxCompare", "fdVsMfCompare", "emiCalc"]);
  return vaathiTools.filter((t) => core.has(t.name));
}

export async function executeSinglePassVaathi(
  messages: Array<{ role: string; content: string }>,
  overrideModel?: string,
  timeoutMs: number = LLM_TIMEOUT_MS
) {
  const groqApiKey = process.env.GROQ_API_KEY;
  const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
  const latestQuery = messages[messages.length - 1]?.content || "";
  const activeTools = selectRelevantTools(latestQuery);

  let llm: any;

  if (isGeminiModel(overrideModel) || (!groqApiKey && googleApiKey)) {
    if (!googleApiKey) {
      throw new Error("GOOGLE_API_KEY is not configured in environment variables.");
    }
    const modelName = isGeminiModel(overrideModel)
      ? overrideModel!
      : (process.env.GEMINI_MODEL || "gemini-flash-latest");
    const baseGemini = new ChatGoogleGenerativeAI({
      model: modelName,
      apiKey: googleApiKey,
      temperature: 0.7,
      maxOutputTokens: 4096,
      maxRetries: 0,
    });
    llm = activeTools.length > 0 ? baseGemini.bindTools(activeTools) : baseGemini;
  } else if (groqApiKey) {
    const groqModel = resolveGroqModel(overrideModel);
    const baseGroq = new ChatGroq({
      model: groqModel,
      apiKey: groqApiKey,
      temperature: 0.5,
      maxTokens: 4096,
      maxRetries: 0,
    });
    llm = activeTools.length > 0 ? baseGroq.bindTools(activeTools) : baseGroq;
  } else {
    throw new Error("No AI API key found. Please configure GROQ_API_KEY or GOOGLE_API_KEY.");
  }

  // Token-Optimized Memory: Sliding Window (Last 4 Messages) + Entity State Extraction
  const formatted = formatOptimizedMemory(messages, getVaathiOpenUISystemPrompt(), 4);

  // Call 1: Single LLM API Request with bounded timeout
  const response: any = await invokeWithTimeout(llm.invoke(formatted), timeoutMs);

  const toolsUsedNames: string[] = [];
  const openuiDashboards: string[] = [];

  if (response.tool_calls && response.tool_calls.length > 0) {
    const toolsMap = new Map<string, any>();
    for (const t of vaathiTools) {
      toolsMap.set(t.name, t);
    }
    const { inflationRate } = await getLiveRates();

    for (const tc of response.tool_calls) {
      const targetTool = toolsMap.get(tc.name);
      if (targetTool) {
        toolsUsedNames.push(tc.name);
        try {
          const rawResultStr = await targetTool.invoke(tc.args);
          const data = JSON.parse(rawResultStr);
          openuiDashboards.push(formatToolResultToOpenUI(tc.name, data, inflationRate));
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
