"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Renderer, type LibraryActionEvent } from "@openuidev/react-lang";
import { ThemeProvider, createTheme } from "@openuidev/react-ui";
import { library } from "@/lib/openui";
import {
  Send,
  Sparkles,
  Calculator,
  RefreshCw,
  Trash2,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";

const vaathiDarkTheme = createTheme({
  background: "#0b0f19",
  foreground: "#111827",
  textNeutralPrimary: "#f8fafc",
  interactiveAccentDefault: "#10b981",
  interactiveAccentHover: "#059669",
  textAccentPrimary: "#ffffff",
  borderDefault: "#1f2937",
  radiusM: "12px",
});

const vaathiLightTheme = createTheme({
  background: "#f8fafc",
  foreground: "#ffffff",
  textNeutralPrimary: "#0f172a",
  interactiveAccentDefault: "#059669",
  interactiveAccentHover: "#047857",
  textAccentPrimary: "#ffffff",
  borderDefault: "#e2e8f0",
  radiusM: "12px",
});

function isOpenUIProgram(text: string): boolean {
  const trimmed = text.trim();
  return (
    /^root\s*=/.test(trimmed) ||
    /\nroot\s*=/.test(trimmed) ||
    /```(?:openui|openui-lang)?\s*\n\s*root\s*=/.test(trimmed)
  );
}

interface ProofSource {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
  provider?: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  sources?: ProofSource[];
  toolsUsed?: string[];
  timestamp: number;
}

const SUGGESTION_CHIPS = [
  "Calculate SIP for ₹5,000/month at 12% for 10 years",
  "Why Mutual Funds instead of FDs?",
  "I earn ₹12 LPA, which tax regime is better?",
  "I need ₹50 lakhs in 10 years, how much SIP?",
  "How much do I need to retire at 45?",
  "Explain Rule of 72 with an example",
];

const TOOL_LABELS: Record<string, string> = {
  sipCalculator: "SIP Calculator",
  lumpsumCalculator: "Lumpsum Calculator",
  compoundInterestCalc: "Compound Interest",
  fdVsMfCompare: "FD vs MF Comparison",
  goalPlanner: "Goal Planner",
  retirementCalc: "Retirement Calculator",
  taxCompare: "Tax Regime Comparison",
  ppfCalc: "PPF Calculator",
  epfCalc: "EPF Calculator",
  npsCalc: "NPS Calculator",
  ssyCalc: "SSY Sukanya Calculator",
  apyCalc: "Atal Pension (APY)",
  pomisCalc: "Post Office MIS",
  rdCalc: "Recurring Deposit (RD)",
  hraExemptionCalc: "HRA Exemption",
  emiCalc: "Loan EMI Calculator",
  swpCalc: "SWP Pension Calculator",
  costOfDelayCalc: "Cost of Delay",
  latteFactorCalc: "Latte Factor",
  emergencyFundCalc: "Emergency Fund",
  rentVsBuyCalc: "Rent vs Buy Property",
  netWorthCalc: "Net Worth Tracker",
  hlvCalc: "Term Cover / HLV",
  gratuityCalc: "Gratuity Calculator",
  creditCardPayoffCalc: "Credit Card Payoff",
  webSearch: "Live Web Proof",
  identifyCompany: "Company Research",
  resolveIndustry: "Industry Lookup",
  extractPageProof: "Source Verification",
};

export default function VaathiPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [themeMode, setThemeMode] = useState<"light" | "dark">("dark");
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const syncTheme = () => {
      setThemeMode(document.documentElement.classList.contains("light") ? "light" : "dark");
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container) return;

    if (messages.length === 0) {
      container.scrollTop = 0;
      return;
    }

    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.role === "user" || isStreaming) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    } else if (lastMessageRef.current) {
      const top = Math.max(0, lastMessageRef.current.offsetTop - container.offsetTop - 8);
      container.scrollTo({ top, behavior: "smooth" });
    }
  }, [messages, isStreaming]);

  const clearChat = () => {
    setMessages([]);
    inputRef.current?.focus();
  };

  const sendMessage = async (content: string) => {
    if (!content.trim() || isLoading) return;

    const now = new Date().getTime();
    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: content.trim(),
      timestamp: now,
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput("");
    setIsLoading(true);
    setIsStreaming(true);

    const assistantId = crypto.randomUUID();
    const assistantMessage: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      timestamp: now + 1,
    };
    setMessages([...updatedMessages, assistantMessage]);

    try {
      const response = await fetch("/api/vaathi/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updatedMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!response.ok) {
        let errorMsg = `Server error (${response.status})`;
        try {
          const rawText = await response.text();
          const errorData = JSON.parse(rawText);
          errorMsg = errorData.error || errorMsg;
        } catch {
          // Non-JSON error body
        }
        throw new Error(errorMsg);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let toolsUsed: string[] = [];
      let sources: ProofSource[] = [];

      if (reader) {
        let streamBuffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          streamBuffer += decoder.decode(value, { stream: true });
          const events = streamBuffer.split("\n\n");
          streamBuffer = events.pop() || "";

          for (const event of events) {
            for (const line of event.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              const jsonStr = line.slice(6).trim();
              if (!jsonStr) continue;

              let data: {
                type?: string;
                content?: string;
                tools?: string[];
                sources?: ProofSource[];
                error?: string;
              };
              try {
                data = JSON.parse(jsonStr);
              } catch {
                continue;
              }

              if (data.type === "content" && data.content) {
                const chunk = data.content;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, content: m.content + chunk } : m
                  )
                );
              } else if (data.type === "reasoning" && data.content) {
                const reasoningText = data.content;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, reasoning: reasoningText } : m
                  )
                );
              } else if (data.type === "sources" && Array.isArray(data.sources)) {
                sources = data.sources;
              } else if (data.type === "tools_used" && Array.isArray(data.tools)) {
                toolsUsed = data.tools;
              } else if (data.type === "error") {
                throw new Error(data.error || "Unknown streaming error");
              }
            }
          }
        }
      }

      if (toolsUsed.length > 0 || sources.length > 0) {
        const finalTools = toolsUsed;
        const finalSources = sources;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  ...(finalTools.length > 0 ? { toolsUsed: finalTools } : {}),
                  ...(finalSources.length > 0 ? { sources: finalSources } : {}),
                }
              : m
          )
        );
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Sorry, I encountered an error. Please try again.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: `⚠️ ${msg}` } : m
        )
      );
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
      inputRef.current?.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleOpenUIAction = useCallback(
    (event: LibraryActionEvent<typeof library>) => {
      if (event.type === "continue_conversation" && event.humanFriendlyMessage) {
        sendMessage(event.humanFriendlyMessage);
      } else if (event.type === "open_url" && event.params?.url) {
        const url = String(event.params.url);
        if (url.startsWith("https://") || url.startsWith("/")) {
          window.open(url, "_blank", "noopener,noreferrer");
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, isLoading]
  );

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col h-[calc(100dvh-10.5rem)] md:h-[calc(100vh-6.5rem)] px-1 sm:px-2">
      {/* Compact Sikkanam-style Header Banner */}
      <div className="pt-1 pb-3 shrink-0">
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-2xl px-4 py-3 flex items-center gap-3 shadow-md">
          <img
            src="/vaathi-avatar.jpg"
            alt="Valarchi Vaathi"
            className="w-9 h-9 rounded-full object-cover border border-white/40 shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h1 className="font-extrabold text-sm tracking-tight leading-tight">
              Valarchi Vaathi AI
            </h1>
            <p className="text-[11px] text-white/90 truncate">
              Your Indian personal finance &amp; wealth companion
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearChat}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white transition cursor-pointer shrink-0"
              title="Clear conversation"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Chat / Empty State Area */}
      <ThemeProvider mode={themeMode} lightTheme={vaathiLightTheme} darkTheme={vaathiDarkTheme}>
      <div ref={chatContainerRef} className="flex-1 overflow-y-auto px-1 sm:px-2 pb-4 space-y-3">
        {messages.length === 0 ? (
          <div className="space-y-3 pt-2">
            <p className="text-xs font-semibold text-muted-grey uppercase tracking-wider">
              Try asking
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SUGGESTION_CHIPS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="text-left bg-navy-card border border-border-navy rounded-xl px-3.5 py-3 text-sm text-heading font-medium active:scale-[0.98] transition-all hover:border-emerald/50 hover:bg-navy-light/40 cursor-pointer"
                >
                  💬 {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={msg.id}
              ref={idx === messages.length - 1 ? lastMessageRef : undefined}
              className={`flex gap-2.5 animate-fadeIn ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              {msg.role === "assistant" && (
                <img
                  src="/vaathi-avatar.jpg"
                  alt="Vaathi"
                  className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5 border border-emerald/40"
                />
              )}

              <div
                className={`${
                  msg.role === "assistant" && isOpenUIProgram(msg.content)
                    ? "w-full max-w-[96%] sm:max-w-[90%]"
                    : "max-w-[90%] sm:max-w-[82%]"
                } rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                  msg.role === "user"
                    ? "bg-emerald-600 text-white font-medium rounded-tr-sm"
                    : "bg-navy-card border border-border-navy text-heading rounded-tl-sm"
                }`}
              >
                {msg.role === "assistant" && msg.content === "" && isStreaming ? (
                  <div className="flex items-center gap-2 text-emerald py-0.5">
                    <Sparkles className="w-4 h-4 animate-pulse" />
                    <span className="text-xs font-semibold">Reasoning &amp; verifying with live data...</span>
                  </div>
                ) : msg.role === "user" ? (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                ) : isOpenUIProgram(msg.content) ? (
                  <div className="w-full overflow-x-auto">
                    <Renderer
                      library={library}
                      response={msg.content}
                      isStreaming={isStreaming && msg.id === messages[messages.length - 1]?.id}
                      onAction={handleOpenUIAction}
                    />
                  </div>
                ) : (
                  <div className="prose dark:prose-invert max-w-none space-y-2.5 text-heading text-sm leading-relaxed">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        table: (props) => (
                          <div className="overflow-x-auto my-2.5 border border-border-navy rounded-xl">
                            <table className="min-w-full divide-y divide-border-navy text-xs sm:text-sm" {...props} />
                          </div>
                        ),
                        thead: (props) => (
                          <thead className="bg-navy-light/60 text-emerald font-bold text-xs" {...props} />
                        ),
                        th: (props) => (
                          <th className="px-3 py-2 text-left border-b border-border-navy font-semibold" {...props} />
                        ),
                        td: (props) => (
                          <td className="px-3 py-2 border-b border-border-navy/40" {...props} />
                        ),
                        h1: (props) => (
                          <h1 className="text-base sm:text-lg font-extrabold text-heading mt-3 mb-1.5" {...props} />
                        ),
                        h2: (props) => (
                          <h2 className="text-sm sm:text-base font-bold text-heading mt-3 mb-1" {...props} />
                        ),
                        h3: (props) => (
                          <h3 className="text-sm font-bold text-emerald mt-2.5 mb-1" {...props} />
                        ),
                        p: (props) => <p className="my-1.5 leading-relaxed" {...props} />,
                        ul: (props) => <ul className="list-disc list-inside space-y-1 my-1.5" {...props} />,
                        ol: (props) => <ol className="list-decimal list-inside space-y-1 my-1.5" {...props} />,
                        blockquote: (props) => (
                          <blockquote className="border-l-4 border-emerald bg-emerald/5 px-3 py-1.5 my-2 rounded-r-lg italic text-xs text-muted-grey" {...props} />
                        ),
                        strong: (props) => <strong className="font-bold text-emerald" {...props} />,
                        code: (props) => (
                          <code className="bg-navy-light/70 px-1.5 py-0.5 rounded text-emerald font-mono text-xs" {...props} />
                        ),
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                )}

                {msg.reasoning && (
                  <div className="mt-3 pt-3 border-t border-border-navy/60">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald mb-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Reasoning &amp; Assumptions</span>
                    </div>
                    <div className="prose dark:prose-invert max-w-none space-y-2 text-heading text-xs sm:text-sm leading-relaxed">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.reasoning}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}

                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-border-navy/50">
                    <p className="text-[11px] font-semibold text-muted-grey mb-1.5">
                      Sources &amp; Proofs
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.sources
                        .filter((s) => s.url.startsWith("https://") || s.url.startsWith("http://"))
                        .map((s) => (
                          <a
                            key={s.url}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={s.snippet || s.title}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-heading bg-navy-light/50 hover:bg-emerald/15 hover:text-emerald border border-border-navy rounded-full px-2.5 py-0.5 transition max-w-[260px]"
                          >
                            <span className="truncate">{s.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                          </a>
                        ))}
                    </div>
                  </div>
                )}

                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5 pt-2 border-t border-border-navy/50">
                    <Calculator className="w-3.5 h-3.5 text-emerald shrink-0" />
                    {msg.toolsUsed.map((tool) => (
                      <span
                        key={tool}
                        className="text-[11px] font-semibold text-emerald bg-emerald/10 border border-emerald/20 px-2 py-0.5 rounded-full"
                      >
                        {TOOL_LABELS[tool] || tool}
                      </span>
                    ))}
                  </div>
                )}

                {msg.content.startsWith("⚠️") && !isLoading && (
                  <button
                    type="button"
                    onClick={() => {
                      const msgIdx = messages.findIndex((m) => m.id === msg.id);
                      const lastUserMsg = messages
                        .slice(0, msgIdx)
                        .reverse()
                        .find((m) => m.role === "user");
                      if (lastUserMsg) {
                        setMessages((prev) => prev.slice(0, msgIdx));
                        sendMessage(lastUserMsg.content);
                      }
                    }}
                    className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald/10 hover:bg-emerald/20 border border-emerald/30 text-emerald rounded-full text-xs font-bold transition cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
      </ThemeProvider>

      {/* Sikkanam-style Pill Input Bar */}
      <div className="px-2 pt-2 pb-2 border-t border-border-navy bg-navy-bg/95 backdrop-blur shrink-0">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about SIPs, mutual funds, taxes, retirement…"
            className="flex-1 bg-navy-card border border-border-navy rounded-full px-4 py-2.5 text-sm text-heading placeholder:text-muted-grey focus:outline-none focus:ring-2 focus:ring-emerald/40 focus:border-emerald/60 transition"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            aria-label="Send"
            className="w-11 h-11 grid place-items-center rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md active:scale-95 disabled:opacity-50 transition-all cursor-pointer shrink-0"
          >
            {isLoading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </form>
        <p className="text-[10px] text-muted-grey text-center mt-1.5">
          Educational finance tutor only — not SEBI-registered investment advice.
        </p>
      </div>
    </div>
  );
}
