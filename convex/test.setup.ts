/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import email from "@sayedhfatimi/convex-email/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import { api } from "./_generated/api";
import type { Outcome } from "./constants";
import schema from "./schema";

// Vite 8 matches no files for the extglob `!(*.*.*)*.*s` from the Convex docs, so
// the multi-dot files (tests, this helper) are excluded explicitly instead.
export const modules = import.meta.glob([
  "./**/*.*s",
  "!./**/*.test.ts",
  "!./**/test.setup.ts",
]);

/**
 * One more than the 2000 ms burst period. The limiter refills a token bucket
 * with `elapsed * (rate / period)`, and `2000 * (1 / 2000)` can land a hair
 * under 1 in floating point, so an exact 2000 ms gap is refused now and then.
 */
export const BURST_GAP_MS = 2001;

/** A well-formed Svix secret, generated here rather than a real one. */
export const WEBHOOK_SECRET = `whsec_${btoa("convex-email-demo-test-secret-32")}`;

type InComponent = {
  runInComponent: <T>(
    path: string,
    fn: (ctx: {
      db: { query: (table: string) => { collect: () => Promise<unknown[]> } };
    }) => Promise<T>,
  ) => Promise<T>;
};

/** A fresh backend with both components, a stubbed Resend and a fake key. */
export function setup() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("RESEND_WEBHOOK_SECRET", WEBHOOK_SECRET);

  const resendRequests: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url !== "https://api.resend.com/emails" || init?.method !== "POST") {
        throw new Error(`unexpected fetch ${url}`);
      }
      resendRequests.push({
        url,
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
      });
      return new Response(
        JSON.stringify({ id: `re_${resendRequests.length}` }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    },
  );

  const t = convexTest(schema, modules);
  email.register(t);
  rateLimiter.register(t);

  return {
    t,
    resendRequests,
    rows: <T>(table: string) =>
      t.run(
        async (ctx) => (await ctx.db.query(table as never).collect()) as T[],
      ),
    componentRows: <T>(table: string) =>
      (t as unknown as InComponent)
        .runInComponent("email", (ctx) => ctx.db.query(table).collect())
        .then((rows) => rows as T[]),
    drain: () => t.finishAllScheduledFunctions(vi.runAllTimers),
    /** Spaced after the last send, so the burst bucket has refilled. */
    send: async (outcome: Outcome, visitor: string) => {
      vi.advanceTimersByTime(BURST_GAP_MS);
      return await t.mutation(api.demo.send, { outcome, visitor });
    },
  };
}
