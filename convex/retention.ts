import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation } from "./_generated/server";
import { RETENTION_MS } from "./constants";
import { mail } from "./email";

export const MAX_ROUNDS = 50;
export const PRUNE_BATCH = 200;
/** Each address also costs a component call, so its batch is smaller. */
export const ADDRESS_BATCH = 50;

/** Call `step` until it reports no more work, at most `maxRounds` times. */
export async function drain(
  step: () => Promise<{ more: boolean }>,
  maxRounds: number,
): Promise<{ rounds: number; more: boolean }> {
  let rounds = 0;
  let more = true;
  while (more && rounds < maxRounds) {
    more = (await step()).more;
    rounds += 1;
  }
  return { rounds, more };
}

/** One bounded round of the component's purge. */
export const purgeStep = internalMutation({
  args: {},
  returns: v.object({ removed: v.number(), more: v.boolean() }),
  handler: async (ctx) =>
    await mail.cleanup(ctx, { olderThanMs: RETENTION_MS, purge: true }),
});

/** One bounded round over the demo's own tables. */
export const pruneStep = internalMutation({
  args: {},
  returns: v.object({ more: v.boolean() }),
  handler: async (ctx) => {
    const cutoff = Date.now() - RETENTION_MS;

    const sends = await ctx.db
      .query("demoSends")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", cutoff))
      .take(PRUNE_BATCH + 1);
    const inbound = await ctx.db
      .query("demoInbound")
      .withIndex("by_arrivedAt", (q) => q.lt("arrivedAt", cutoff))
      .take(PRUNE_BATCH + 1);
    const addresses = await ctx.db
      .query("demoAddresses")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", cutoff))
      .take(ADDRESS_BATCH + 1);

    for (const row of sends.slice(0, PRUNE_BATCH)) await ctx.db.delete(row._id);
    for (const row of inbound.slice(0, PRUNE_BATCH)) {
      await ctx.db.delete(row._id);
    }
    for (const row of addresses.slice(0, ADDRESS_BATCH)) {
      // Lifts the suppression a bounce or complaint left on the test address.
      await mail.suppressions.remove(ctx, { address: row.address });
      await ctx.db.delete(row._id);
    }

    return {
      more:
        sends.length > PRUNE_BATCH ||
        inbound.length > PRUNE_BATCH ||
        addresses.length > ADDRESS_BATCH,
    };
  },
});

// #region retention
/** The hourly run: the component's purge, then the demo's own rows. */
export const run = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const purged = await drain(
      () => ctx.runMutation(internal.retention.purgeStep, {}),
      MAX_ROUNDS,
    );
    const pruned = await drain(
      () => ctx.runMutation(internal.retention.pruneStep, {}),
      MAX_ROUNDS,
    );
    for (const { rounds, more } of [purged, pruned]) {
      // The next hourly run picks up what is left.
      if (more) console.warn("retention: more left after", rounds, "rounds");
    }
    return null;
  },
});
// #endregion
