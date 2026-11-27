const SENSITIVE_KEY_PATTERN =
  /(authorization|apikey|api[_-]?key|password|token|secret|cookie|^key$)/i;

type LogLevel = "info" | "warn" | "error";

interface LogContext {
  [key: string]: unknown;
}

function formatError(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) {
    return { value: String(err) };
  }
  const formatted: Record<string, unknown> = {
    name: err.name,
    message: err.message,
  };
  if ("digest" in err && typeof err.digest === "string") {
    formatted.digest = err.digest;
  }
  if (err.stack && process.env.NODE_ENV !== "production") {
    formatted.stack = err.stack;
  }
  return formatted;
}

function redactValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Error) return formatError(value);
  if (typeof value !== "object") return value;

  if (seen.has(value)) return "[Circular]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }

  const redacted: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    redacted[k] = SENSITIVE_KEY_PATTERN.test(k)
      ? "[REDACTED]"
      : redactValue(v, seen);
  }
  return redacted;
}

function writeLog(level: LogLevel, message: string, context?: LogContext): void {
  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    message,
  };

  if (context && Object.keys(context).length > 0) {
    entry.context = redactValue(context);
  }

  const payload = JSON.stringify(entry);
  if (level === "error") {
    console.error(payload);
  } else if (level === "warn") {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

export const logger = {
  info: (message: string, context?: LogContext) => writeLog("info", message, context),
  warn: (message: string, context?: LogContext) => writeLog("warn", message, context),
  error: (message: string, context?: LogContext) => writeLog("error", message, context),
};
