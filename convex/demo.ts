import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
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
    if (!known)
      await ctx.db.insert("demoAddresses", { address, createdAt: now });

    const messageId = await mail.send(ctx, {
      from: SENDER,
      to: address,
      subject: `convex-email demo: ${outcome}`,
      text: "This message was sent by the convex-email demo: https://convex-email.dev",
      html: '<p>This message was sent by the convex-email demo: <a href="https://convex-email.dev">https://convex-email.dev</a></p>',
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
