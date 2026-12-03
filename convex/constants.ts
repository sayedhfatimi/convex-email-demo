import { v } from "convex/values";

/** The domain the demo sends from and receives on. */
export const DEMO_DOMAIN = "demo.convex-email.dev";
export const SENDER = "Convex Email Demo <demo@demo.convex-email.dev>";
export const INBOX = "hello@demo.convex-email.dev";

/** The three outcomes Resend simulates through its test addresses. */
export const OUTCOMES = ["delivered", "bounced", "complained"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const vOutcome = v.union(
  v.literal("delivered"),
  v.literal("bounced"),
  v.literal("complained"),
);

/** A browser's anonymous demo id. */
export const VISITOR_RE = /^[a-z0-9]{8,32}$/;

/** Everything the demo stores is purged after this long. */
export const RETENTION_MS = 24 * 60 * 60 * 1000;

/** What a visitor sees when a send is refused. */
export const BUSY = "The demo is busy, try again in a moment.";
export const DAILY_LIMIT = "Daily demo limit reached. Try again tomorrow.";
export const VISITOR_LIMIT =
  "This browser has used its 20 demo sends for today. Try again tomorrow.";
export const BAD_VISITOR =
  "This browser's demo id is not valid. Reload the page to get a new one.";

/** The only recipients the demo ever uses: Resend's own test addresses. */
export function addressFor(outcome: Outcome, visitor: string): string {
  return `${outcome}+${visitor}@resend.dev`;
}
