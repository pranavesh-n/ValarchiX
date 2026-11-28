import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatGroq } from "@langchain/groq";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage, SystemMessage, AIMessage, BaseMessage } from "@langchain/core/messages";
import { VAATHI_SYSTEM_PROMPT } from "./system-prompt";
import { vaathiTools } from "./tools";
import { formatOptimizedMemory } from "./memory";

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
      maxOutputTokens: 2048,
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
    maxTokens: 2048,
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
      maxOutputTokens: 2048,
    }).bindTools(vaathiTools);
  } else if (groqApiKey) {
    const groqModel = resolveGroqModel(overrideModel);
    llm = new ChatGroq({
      model: groqModel,
      apiKey: groqApiKey,
      temperature: 0.5,
      maxTokens: 2048,
    }).bindTools(vaathiTools);
  } else {
    throw new Error("No AI API key found. Please configure GROQ_API_KEY or GOOGLE_API_KEY.");
  }

  // Token-Optimized Memory: Sliding Window (Last 4 Messages) + Key Entity Extraction
  const formatted = formatOptimizedMemory(messages, VAATHI_SYSTEM_PROMPT, 4);

  // Call 1: Single LLM API Request with 30s timeout
  const response: any = await invokeWithTimeout(llm.invoke(formatted));

  const toolsUsedNames: string[] = [];
  const calculations: string[] = [];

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

          if (tc.name === "sipCalculator") {
            calculations.push(`The SIP investment of **₹${(data.monthlyAmount || 0).toLocaleString("en-IN")}/month** at **${data.annualReturn}%** for **${data.years} years** will result in a future value of **₹${(data.futureValue || 0).toLocaleString("en-IN")}**, with a total investment of ₹${(data.totalInvested || 0).toLocaleString("en-IN")} and a wealth gain of ₹${(data.wealthGained || 0).toLocaleString("en-IN")}. This represents a ${data.multiplesOfInvestment || "1.94x"} multiple of the initial investment.`);
          } else if (tc.name === "lumpsumCalculator") {
            calculations.push(`A one-time lumpsum investment of **₹${(data.investedAmount || data.amount || 0).toLocaleString("en-IN")}** at **${data.annualReturn}%** for **${data.years} years** will grow to **₹${(data.futureValue || 0).toLocaleString("en-IN")}** (Total Wealth Gained: **₹${(data.wealthGained || 0).toLocaleString("en-IN")}**, a **${data.multiplesOfInvestment || "3.1x"}** multiplier).`);
          } else if (tc.name === "compoundInterestCalc") {
            let tableText = "";
            if (data.yearByYear && Array.isArray(data.yearByYear)) {
              tableText = "\n\n| Year | Starting Amount | Interest Earned | Ending Balance |\n| :--- | :--- | :--- | :--- |\n" +
                data.yearByYear.map((y: any) => `| Year ${y.year} | ₹${y.startingAmount.toLocaleString("en-IN")} | ₹${y.interestEarned.toLocaleString("en-IN")} | **₹${y.endingAmount.toLocaleString("en-IN")}** |`).join("\n");
            }
            calculations.push(`An initial investment of **₹${(data.principal || 0).toLocaleString("en-IN")}** at **${data.rate}% annual return** over **${data.years} years** will grow to **₹${(data.finalAmount || 0).toLocaleString("en-IN")}** (Total Interest Earned: **₹${(data.totalInterest || 0).toLocaleString("en-IN")}**).\n\n💡 *${data.ruleOf72 || `At ${data.rate}% return, your money doubles every ~${(72 / data.rate).toFixed(1)} years.`}*${tableText}`);
          } else if (tc.name === "goalPlanner") {
            calculations.push(`To reach your target goal of **₹${(data.goalAmount || 0).toLocaleString("en-IN")}** in **${data.years} years** (assuming ${data.expectedReturn}% return & ${data.inflationRate || 6}% inflation), you need a monthly SIP of **₹${(data.requiredMonthlySIP || 0).toLocaleString("en-IN")}**.`);
          } else if (tc.name === "retirementCalc") {
            const corpus = data.corpusNeeded ?? data.requiredCorpus ?? 0;
            const monthlySip = data.requiredMonthlySIP ?? data.requiredMonthlySip ?? 0;
            calculations.push(`To retire at age **${data.retireAge || 60}** with today's monthly expense of **₹${(data.currentMonthlyExpense || 50000).toLocaleString("en-IN")}**, your required retirement corpus is **₹${corpus.toLocaleString("en-IN")}**. A monthly SIP of **₹${monthlySip.toLocaleString("en-IN")}** is recommended to build this corpus.`);
          } else if (tc.name === "taxCompare") {
            const oldTax = data.oldRegime?.taxPayable ?? data.oldRegimeTax ?? 0;
            const newTax = data.newRegime?.taxPayable ?? data.newRegimeTax ?? 0;
            const recommendation = data.recommendation || data.recommendedRegime || (oldTax > newTax ? "New Tax Regime" : "Old Tax Regime");
            calculations.push(`**Tax Regime Comparison:**\n- Old Tax Regime: **₹${oldTax.toLocaleString("en-IN")}**\n- New Tax Regime: **₹${newTax.toLocaleString("en-IN")}**\n- Recommendation: **${recommendation}**`);
          } else if (tc.name === "fdVsMfCompare") {
            const fdPost = data.fd?.postTaxNominal ?? data.fdMaturityPostTax ?? 0;
            const mfPost = data.mutualFund?.postTaxNominal ?? data.mfMaturityPostTax ?? 0;
            const diff = mfPost - fdPost;
            const verdictText = data.verdict || (diff > 0 ? `Mutual Fund wins by ₹${diff.toLocaleString("en-IN")} in real purchasing power` : `FD vs MF comparison complete`);
            calculations.push(`**FD vs Mutual Fund Yield:**\n- ${data.years || 5}-Year Fixed Deposit (Post-Tax): **₹${fdPost.toLocaleString("en-IN")}**\n- ${data.years || 5}-Year Equity Mutual Fund (Post-Tax): **₹${mfPost.toLocaleString("en-IN")}**\n- Verdict: **${verdictText}**`);
          } else if (tc.name === "ppfCalc") {
            calculations.push(`**Public Provident Fund (PPF):**\nAn annual deposit of **₹${(data.annualDeposit || 0).toLocaleString("en-IN")}** at **7.1% tax-free interest** over **${data.years || 15} years** matures at **₹${(data.maturityAmount || 0).toLocaleString("en-IN")}** (Total Deposited: ₹${(data.totalInvested || 0).toLocaleString("en-IN")}, Tax-Free Interest Earned: ₹${(data.interestEarned || 0).toLocaleString("en-IN")}).`);
          } else if (tc.name === "emiCalc") {
            calculations.push(`**Loan EMI Calculation:**\nFor a loan of **₹${(data.loanAmount || 0).toLocaleString("en-IN")}** at **${data.annualInterestRate}%** for **${data.tenureYears} years**:\n- Monthly EMI: **₹${(data.monthlyEmi || 0).toLocaleString("en-IN")}**\n- Total Interest Payable: ₹${(data.totalInterestPayable || 0).toLocaleString("en-IN")}\n- Total Repayment: ₹${(data.totalAmountPayable || 0).toLocaleString("en-IN")}.`);
          } else if (tc.name === "emergencyFundCalc") {
            calculations.push(`**Emergency Safety Net:**\nBased on essential monthly expenses of **₹${(data.monthlyExpenses || 0).toLocaleString("en-IN")}**, your recommended emergency buffer (${data.monthsOfSafety || 6} months) is **₹${(data.requiredEmergencyFund || 0).toLocaleString("en-IN")}**.\n- Cash in Bank (20%): ₹${(data.recommendedAllocation?.instantCashInBank || 0).toLocaleString("en-IN")}\n- Liquid/Arbitrage Funds (80%): ₹${(data.recommendedAllocation?.liquidOrArbitrageFunds || 0).toLocaleString("en-IN")}`);
          } else {
            // Human-friendly key-value rendering without mislabeling years/rates as ₹
            const isNonCurrencyKey = (key: string) =>
              /(year|month|age|rate|pct|percent|ratio|tenure|count|score|multiple|slab|stepup)/i.test(key);
            const formattedLines = Object.entries(data)
              .filter(([, v]) => v !== null && typeof v !== "object")
              .map(([k, v]) => {
                const label = k.replace(/([A-Z])/g, " $1").replace(/^./, (str) => str.toUpperCase());
                let formattedVal = String(v);
                if (typeof v === "number") {
                  formattedVal = isNonCurrencyKey(k)
                    ? v.toLocaleString("en-IN")
                    : `₹${v.toLocaleString("en-IN")}`;
                }
                return `- **${label}**: ${formattedVal}`;
              });
            calculations.push(`**${tc.name.replace("Calc", " Calculator")} Result:**\n${formattedLines.join("\n")}`);
          }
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
  if (textContent) {
    finalContent = textContent + (calculations.length > 0 ? "\n\n" + calculations.join("\n\n") : "");
  } else {
    finalContent = calculations.join("\n\n");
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
