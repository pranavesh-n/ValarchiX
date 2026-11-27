import type { Instrumentation } from "next";
import { logger } from "@/lib/logger";

export function register() {
  logger.info("ValarchiX server instrumentation registered", {
    runtime: process.env.NEXT_RUNTIME ?? "nodejs",
  });
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  logger.error("Unhandled server request error", {
    error: err,
    digest:
      typeof err === "object" && err !== null && "digest" in err
        ? (err as { digest?: unknown }).digest
        : undefined,
    request: {
      path: request.path,
      method: request.method,
      headers: request.headers,
    },
    route: {
      routerKind: context.routerKind,
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
      revalidateReason: context.revalidateReason,
    },
  });
};
