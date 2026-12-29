import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatGroq } from "@langchain/groq";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage, SystemMessage, AIMessage, ToolMessage, BaseMessage } from "@langchain/core/messages";
import { VAATHI_SYSTEM_PROMPT, getVaathiOpenUISystemPrompt } from "./system-prompt";
import { vaathiTools } from "./tools";
import { formatOptimizedMemory } from "./memory";
import { formatToolResultToOpenUI } from "./openui-formatter";
import { getLiveRates } from "@/lib/api/rates";
import { dedupeSources, isTregConfigured, type ProofSource } from "@/lib/api/treg";
import { logger } from "@/lib/logger";

export const DEFAULT_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
] as const;

export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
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

export const LLM_TIMEOUT_MS = 25_000;
const MAX_REASONING_STEPS = 4;

/**
 * Create the Valarchi Vaathi ReAct agent (used by scratch/diagnostic scripts).
 * Tier 1: Groq (openai/gpt-oss-120b)
 * Tier 2: Google Gemini (gemini-3.1-flash-lite, gemini-3.5-flash-lite)
 */
export function createVaathiAgent(overrideModel?: string) {
  const groqApiKey = process.env.GROQ_API_KEY;
  const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;

  if (isGeminiModel(overrideModel) || (!groqApiKey && googleApiKey)) {
    const modelName = isGeminiModel(overrideModel)
      ? overrideModel!
      : (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODELS[0]);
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

export function isRateLimitError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: string; message?: string };
  if (anyErr?.status === 429) return true;
  const msg = `${anyErr?.message || ""} ${anyErr?.code || ""} ${String(err)}`.toLowerCase();
  return msg.includes("429") || msg.includes("rate limit") || msg.includes("rate_limit_exceeded") || msg.includes("tokens per minute");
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
const TOOLS_WITH_INFLATION = new Set(["goalPlanner", "retirementCalc", "fdVsMfCompare"]);

const OPENUI_DATA_COMPONENT_REGEX =
  /\b(Table|PieChart|BarChart|AreaChart|LineChart|HorizontalBarChart|RadarChart|RadialChart|SingleStackedBarChart|ScatterChart|Callout|TextContent|MarkDownRenderer)\s*\(/;

export function isBrokenStubOpenUI(content: string): boolean {
  const trimmed = content.trim();
  const isOpenUI = /^root\s*=/.test(trimmed) || /\nroot\s*=/.test(trimmed);
  if (!isOpenUI) return false;
  if (/\bForm\s*\(/.test(trimmed)) return true;
  return !OPENUI_DATA_COMPONENT_REGEX.test(trimmed);
}

/**
 * Select relevant tools using recent user turns so follow-ups ("what if inflation is 8%?",
 * "add 10% step-up", "change to 15 years") keep the right calculators bound.
 */
export function selectRelevantTools(messages: Array<{ role: string; content: string }>) {
  const recentUserText = messages
    .filter((m) => m.role === "user")
    .slice(-3)
    .map((m) => m.content)
    .join(" ")
    .toLowerCase();

  const hasNumbers = /\d/.test(recentUserText);
  const hasCalcIntent = /\b(calculat|comput|how much|what if|compare|project|plan|target|need|save|invest|corpus|monthly|annual|return|interest|inflat|step[- ]?up|lpa|lakhs?|crores?|cr\b)\b/i.test(
    recentUserText
  );

  const keywordMap: Array<[RegExp, string[]]> = [
    [/\bsip\b|systematic|step[- ]?up/i, ["sipCalculator", "goalPlanner"]],
    [/\blumpsum|one[- ]?time/i, ["lumpsumCalculator", "compoundInterestCalc"]],
    [/\bcompound|rule of 72|doubl/i, ["compoundInterestCalc"]],
    [/\bfd\b|fixed deposit|mutual fund|\bmf\b|ltcg|stcg/i, ["fdVsMfCompare", "sipCalculator"]],
    [/\bgoal|house|car|wedding|education|lakhs?|crores?|\bcr\b|target|need\s+₹?\d/i, ["goalPlanner", "sipCalculator"]],
    [/\bretire|fire\b|pension|corpus|swp|withdrawal/i, ["retirementCalc", "swpCalc", "npsCalc"]],
    [/\btax|regime|80c|80d|slab|hra|lpa\b|salary|income/i, ["taxCompare", "hraExemptionCalc"]],
    [/\bppf|epf|nps|ssy|sukanya|apy|atal|pomis|\bmis\b|\brd\b|recurring/i, ["ppfCalc", "epfCalc", "npsCalc", "ssyCalc", "apyCalc", "pomisCalc", "rdCalc"]],
    [/\bemi|loan|mortgage|home loan|tenure/i, ["emiCalc", "rentVsBuyCalc"]],
    [/\bemergency|safety|buffer|runway/i, ["emergencyFundCalc"]],
    [/\bdelay|latte|coffee|habit|start\s+later|wait/i, ["costOfDelayCalc", "latteFactorCalc"]],
    [/\brent\b|\bbuy\b|property|flat/i, ["rentVsBuyCalc", "emiCalc"]],
    [/\bnet worth|asset|liabilit|hlv|term|insurance|cover|gratuity|credit card|payoff|debt/i, ["netWorthCalc", "hlvCalc", "gratuityCalc", "creditCardPayoffCalc"]],
  ];

  const matched = new Set<string>();
  for (const [regex, names] of keywordMap) {
    if (regex.test(recentUserText)) names.forEach((n) => matched.add(n));
  }

  const isInternalOnlyQuery =
    /\b(xirr|financial\s*dna|dna\s*score|portfolio\s+allocation|asset\s+allocation)\b/i.test(
      recentUserText
    );
  const needsWebProof =
    /\b(latest|current|today|live|verify|proof|source|cite|citation|official|rbi|repo|cpi|budget|2025|2026|2027|fy\s*\d{2}|tax\s*slab|ltcg|stcg|rule|law|act|circular|sebi|amfi|nsc|scss|fd\s*rate|loan\s*rate|interest\s*rate|news|change|updated?|market\s+info)\b/i.test(
      recentUserText
    );
  const needsCompanyIntel =
    /\b(company|profile|identify|research|competitor|domain|corporate|about\s+[a-z]+\.(?:com|in|org))\b/i.test(
      recentUserText
    );
  const needsIndustryIntel =
    /\b(industry|sector\s+code|classify|classification|fintech|asset\s+management|naics)\b/i.test(
      recentUserText
    );

  // Do not invoke external Treg tools for pure internal math/XIRR/DNA/allocation queries
  if (isInternalOnlyQuery && !needsWebProof && !needsCompanyIntel && !needsIndustryIntel) {
    return vaathiTools.filter((t) => matched.has(t.name));
  }

  if (needsCompanyIntel) {
    matched.add("identifyCompany");
    matched.add("webSearch");
  }
  if (needsIndustryIntel) {
    matched.add("resolveIndustry");
  }
  if (needsWebProof) {
    matched.add("webSearch");
    if (/\b(proof|verify|source|official|circular)\b/i.test(recentUserText)) {
      matched.add("extractPageProof");
    }
  }

  if (matched.size > 0) {
    return vaathiTools.filter((t) => matched.has(t.name));
  }
  if (!hasNumbers && !hasCalcIntent) {
    return [];
  }
  const core = new Set([
    "sipCalculator",
    "lumpsumCalculator",
    "compoundInterestCalc",
    "goalPlanner",
    "retirementCalc",
    "taxCompare",
    "fdVsMfCompare",
    "emiCalc",
    "swpCalc",
    "emergencyFundCalc",
  ]);
  return vaathiTools.filter((t) => core.has(t.name));
}

function extractTextContent(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((block: unknown) =>
        typeof block === "string"
          ? block
          : typeof block === "object" && block !== null && "text" in block
          ? String((block as { text: unknown }).text)
          : ""
      )
      .join("")
      .trim();
  }
  return "";
}

function buildBaseLlm(overrideModel?: string) {
  const groqApiKey = process.env.GROQ_API_KEY;
  const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;

  if (isGeminiModel(overrideModel) || (!groqApiKey && googleApiKey)) {
    if (!googleApiKey) {
      throw new Error("GOOGLE_API_KEY is not configured in environment variables.");
    }
    const modelName = isGeminiModel(overrideModel)
      ? overrideModel!
      : (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODELS[0]);
    return new ChatGoogleGenerativeAI({
      model: modelName,
      apiKey: googleApiKey,
      temperature: 0.3,
      maxOutputTokens: 4096,
      maxRetries: 0,
    });
  }

  if (groqApiKey) {
    const groqModel = resolveGroqModel(overrideModel);
    return new ChatGroq({
      model: groqModel,
      apiKey: groqApiKey,
      temperature: 0.3,
      maxTokens: 1024,
      maxRetries: 0,
    });
  }

  throw new Error("No AI API key found. Please configure GROQ_API_KEY or GOOGLE_API_KEY.");
}

const NON_DASHBOARD_TOOLS = new Set(["webSearch", "identifyCompany", "resolveIndustry", "extractPageProof"]);

export async function executeSinglePassVaathi(
  messages: Array<{ role: string; content: string }>,
  overrideModel?: string,
  timeoutMs: number = LLM_TIMEOUT_MS
): Promise<{
  content: string;
  toolsUsed: string[];
  reasoning?: string;
  sources: ProofSource[];
}> {
  const startTime = Date.now();
  const activeTools = selectRelevantTools(messages);
  const liveRates = await getLiveRates();
  const tregConfigured = isTregConfigured();
  const baseLlm = buildBaseLlm(overrideModel);
  const llm = activeTools.length > 0 ? baseLlm.bindTools(activeTools) : baseLlm;

  // Token-Optimized Memory: Sliding Window (Last 6 Messages) + Entity State Extraction
  const conversation: BaseMessage[] = formatOptimizedMemory(
    messages,
    getVaathiOpenUISystemPrompt({ ...liveRates, tregConfigured }),
    6
  );

  const toolsMap = new Map<string, any>();
  for (const t of vaathiTools) {
    toolsMap.set(t.name, t);
  }

  const toolsUsedNames: string[] = [];
  const openuiDashboards: string[] = [];
  const collectedSources: ProofSource[] = [];
  let textContent = "";

  // Multi-step ReAct reasoning loop: verify facts with webSearch -> calculate -> synthesize with proofs
  for (let step = 0; step < MAX_REASONING_STEPS; step++) {
    const remainingMs = timeoutMs - (Date.now() - startTime);
    if (remainingMs < 2_000) break;

    let response: any;
    try {
      response = await invokeWithTimeout(llm.invoke(conversation), remainingMs);
    } catch (stepErr) {
      // Preserve verified calculator dashboards/sources if a later reasoning step hits 429/timeout
      if (openuiDashboards.length > 0 || collectedSources.length > 0) {
        logger.warn("vaathi_step_degraded", {
          model: overrideModel,
          step: step + 1,
          rateLimited: isRateLimitError(stepErr),
          hasDashboards: openuiDashboards.length > 0,
          sourceCount: collectedSources.length,
        });
        break;
      }
      throw stepErr;
    }
    const stepText = extractTextContent(response.content);

    if (!response.tool_calls || response.tool_calls.length === 0) {
      textContent = stepText;
      break;
    }

    const toolMessages: ToolMessage[] = [];
    await Promise.all(
      response.tool_calls.map(async (tc: { id?: string; name: string; args?: Record<string, unknown> }) => {
        const targetTool = toolsMap.get(tc.name);
        if (!targetTool) {
          toolMessages.push(
            new ToolMessage({
              content: JSON.stringify({ error: `Tool ${tc.name} is not available.` }),
              tool_call_id: tc.id || tc.name,
            })
          );
          return;
        }

        const safeArgs: Record<string, unknown> = { ...(tc.args || {}) };
        // Inject live India CPI inflation when omitted on inflation-aware tools
        if (
          TOOLS_WITH_INFLATION.has(tc.name) &&
          (safeArgs.inflationRate === undefined || safeArgs.inflationRate === null)
        ) {
          safeArgs.inflationRate = liveRates.inflationRate;
        }

        try {
          const rawResultStr = await targetTool.invoke(safeArgs);
          const data = JSON.parse(rawResultStr);
          if (!toolsUsedNames.includes(tc.name)) {
            toolsUsedNames.push(tc.name);
          }

          if ((tc.name === "webSearch" || tc.name === "identifyCompany") && Array.isArray(data?.sources)) {
            collectedSources.push(...(data.sources as ProofSource[]));
          } else if (tc.name === "extractPageProof" && data?.url && data?.content) {
            collectedSources.push({
              title: String(data.title || data.url),
              url: String(data.url),
              snippet: String(data.content).slice(0, 300),
              provider: typeof data.provider === "string" ? data.provider : undefined,
            });
          } else if (!NON_DASHBOARD_TOOLS.has(tc.name)) {
            openuiDashboards.push(formatToolResultToOpenUI(tc.name, data, liveRates.inflationRate));
          }

          toolMessages.push(
            new ToolMessage({
              content: rawResultStr,
              tool_call_id: tc.id || tc.name,
            })
          );
        } catch (toolErr) {
          const errMsg = toolErr instanceof Error ? toolErr.message : String(toolErr);
          console.error(`Vaathi tool ${tc.name} failed:`, toolErr);
          toolMessages.push(
            new ToolMessage({
              content: JSON.stringify({ error: `Calculation failed: ${errMsg}` }),
              tool_call_id: tc.id || tc.name,
            })
          );
        }
      })
    );

    conversation.push(response, ...toolMessages);
    if (stepText && !textContent) {
      textContent = stepText;
    }
  }

  // If tool calls ran and we don't yet have final synthesized reasoning, run one final tool-free pass
  if (toolsUsedNames.length > 0 && !textContent.trim()) {
    const remainingForSynthesis = timeoutMs - (Date.now() - startTime);
    if (remainingForSynthesis >= 2_500) {
      try {
        const followUp: any = await invokeWithTimeout(
          baseLlm.invoke([
            ...conversation,
            new HumanMessage(
              "Synthesize a clear, concise explanation of the results above: key takeaway, reasoning/trade-offs, assumptions used, and exact proof links from tool outputs (if any). Do NOT output OpenUI code."
            ),
          ]),
          remainingForSynthesis
        );
        const synthesized = extractTextContent(followUp.content);
        if (synthesized && !isBrokenStubOpenUI(synthesized)) {
          textContent = synthesized;
        }
      } catch (synthErr) {
        logger.warn("vaathi_synthesis_failed", {
          model: overrideModel,
          rateLimited: isRateLimitError(synthErr),
        });
      }
    }
  }

  // Guard against broken stub OpenUI (e.g., Form or Header+TagBlock with zero data)
  if (openuiDashboards.length === 0 && isBrokenStubOpenUI(textContent)) {
    const remainingForRetry = timeoutMs - (Date.now() - startTime);
    if (remainingForRetry >= 2_500) {
      try {
        const retryMsg = new HumanMessage(
          "Do NOT output OpenUI Form or empty cards. Answer my previous question directly in clear plain text with concrete calculations, stated assumptions, and proof links if available."
        );
        const retryResp: any = await invokeWithTimeout(
          baseLlm.invoke([...conversation, retryMsg]),
          remainingForRetry
        );
        const retryText = extractTextContent(retryResp.content);
        if (retryText && !isBrokenStubOpenUI(retryText)) {
          textContent = retryText;
        }
      } catch (retryErr) {
        console.warn("Vaathi stub-OpenUI retry failed:", retryErr);
      }
    }
  }

  let finalContent = "";
  let reasoning: string | undefined;

  if (openuiDashboards.length === 1) {
    finalContent = openuiDashboards[0];
    if (textContent.trim() && !isBrokenStubOpenUI(textContent)) {
      reasoning = textContent.trim();
    }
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
    if (textContent.trim() && !isBrokenStubOpenUI(textContent)) {
      reasoning = textContent.trim();
    }
  } else {
    finalContent = textContent;
  }

  if (!finalContent.trim()) {
    finalContent =
      "I ran into an issue completing that calculation. Please verify your input numbers or try the ValarchiX calculators directly.";
  }

  return {
    content: finalContent,
    toolsUsed: toolsUsedNames,
    reasoning,
    sources: dedupeSources(collectedSources).slice(0, 6),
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
