import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  addressFor,
  BAD_VISITOR,
  BUSY,
  DAILY_LIMIT,
  SENDER,
  VISITOR_LIMIT,
  VISITOR_RE,
  vOutcome,
} from "./constants";
import { mail } from "./email";
import { rateLimiter } from "./limits";

const refuse = (code: string, message: string) =>
  new ConvexError({ code, message });

// #region send
export const send = mutation({
  args: { outcome: vOutcome, visitor: v.string() },
  returns: v.string(),
  handler: async (ctx, { outcome, visitor }) => {
    if (!VISITOR_RE.test(visitor)) throw refuse("bad_visitor", BAD_VISITOR);
    // A refusal throws, which rolls back every limiter write made above it.
    if (!(await rateLimiter.limit(ctx, "sendBurst")).ok) {
      throw refuse("busy", BUSY);
    }
    if (!(await rateLimiter.limit(ctx, "sendDaily")).ok) {
      throw refuse("daily_limit", DAILY_LIMIT);
    }
    if (!(await rateLimiter.limit(ctx, "visitorDaily", { key: visitor })).ok) {
      throw refuse("visitor_limit", VISITOR_LIMIT);
    }

    const address = addressFor(outcome, visitor);
    const now = Date.now();
    const known = await ctx.db
      .query("demoAddresses")
      .withIndex("by_address", (q) => q.eq("address", address))
      .first();
    // Replaced on every send, so retention lifts a suppression 24 hours after
    // the latest send to this address.
    if (known) await ctx.db.delete(known._id);
    await ctx.db.insert("demoAddresses", { address, createdAt: now });

    const messageId = await mail.send(ctx, {
      from: SENDER,
      to: address,
      subject: `convex-email demo: ${outcome}`,
      text: "This message was sent by the convex-email demo: https://demo.convex-email.dev",
      html: '<p>This message was sent by the convex-email demo: <a href="https://demo.convex-email.dev">https://demo.convex-email.dev</a></p>',
    });
    await ctx.db.insert("demoSends", {
      visitor,
      outcome,
      address,
      messageId,
      createdAt: now,
    });
    return messageId;
  },
});
// #endregion

// #region status
/** The component's own rule: a complaint, or a hard bounce, suppresses the address. */
const vSuppression = v.union(
  v.null(),
  v.object({
    reason: v.union(v.literal("bounce"), v.literal("complaint")),
    at: v.number(),
  }),
);

export const status = query({
  args: { messageId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      to: v.string(),
      outcome: vOutcome,
      status: v.string(),
      events: v.array(v.object({ type: v.string(), at: v.number() })),
      suppression: vSuppression,
    }),
  ),
  handler: async (ctx, { messageId }) => {
    // The component takes its own message id, so only ids the demo stored reach it.
    const row = await ctx.db
      .query("demoSends")
      .withIndex("by_messageId", (q) => q.eq("messageId", messageId))
      .first();
    if (!row) return null;
    const message = await mail.get(ctx, messageId);
    if (!message) return null;

    const events = [...message.events].sort((a, b) => a.at - b.at);
    const cause = events.find(
      (e) =>
        e.type === "complained" ||
        (e.type === "bounced" && e.bounceType === "hard"),
    );
    return {
      to: row.address,
      outcome: row.outcome,
      status: message.status,
      events: events.map(({ type, at }) => ({ type, at })),
      suppression: cause
        ? {
            reason:
              cause.type === "complained"
                ? ("complaint" as const)
                : ("bounce" as const),
            at: cause.at,
          }
        : null,
    };
  },
});
// #endregion
