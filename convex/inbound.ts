import { vInboundForApp } from "@sayedhfatimi/convex-email";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, query } from "./_generated/server";
import { rateLimiter } from "./limits";

const HOSTNAME_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/**
 * The sender's domain, which a stranger chooses, so it is shown only when DMARC
 * passed and only when it is a plain hostname.
 */
export function senderDomain(
  address: string,
  dmarc: string | undefined,
): string {
  if (dmarc !== "pass") return "unverified";
  const domain = address.slice(address.lastIndexOf("@") + 1).trim();
  const lower = domain.toLowerCase();
  return address.includes("@") && lower.length <= 253 && HOSTNAME_RE.test(lower)
    ? lower
    : "unknown";
}

/** Groups a thread without keeping its id, which can name the sender's mail host. */
export async function ticketKey(threadId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(threadId),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .slice(0, 32);
}

/** The kill switch: set DEMO_INBOUND_OFF=true to record and list nothing. */
export const inboundOff = (): boolean =>
  process.env.DEMO_INBOUND_OFF === "true";

/** Whether to let the component fetch one more received message from Resend. */
export const admit = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) =>
    !inboundOff() && (await rateLimiter.limit(ctx, "inboundFetch")).ok,
});

// #region inbound
/** Keeps a few fields of each arrival; the demo's table never stores the subject, body, sender or thread id. */
export const onInbound = internalMutation({
  args: vInboundForApp,
  returns: v.object({ handled: v.boolean() }),
  handler: async (ctx, mail) => {
    // Always acknowledge: a throw or `handled: false` leaves the component's copy
    // unhandled, and cleanup never purges unhandled mail.
    if (inboundOff()) return { handled: true };
    if (!(await rateLimiter.limit(ctx, "inboundDaily")).ok) {
      return { handled: true };
    }
    const ticket = await ticketKey(mail.threadId);
    const earlier = await ctx.db
      .query("demoInbound")
      .withIndex("by_ticket", (q) => q.eq("ticket", ticket))
      .first();
    const { spf, dkim, dmarc } = mail.verdicts;
    await ctx.db.insert("demoInbound", {
      arrivedAt: Date.now(),
      ticket,
      followUp: earlier !== null,
      senderDomain: senderDomain(mail.from.address, dmarc),
      ...(spf !== undefined ? { spf } : {}),
      ...(dkim !== undefined ? { dkim } : {}),
      ...(dmarc !== undefined ? { dmarc } : {}),
      attachmentCount: mail.attachments.length,
      textFromHtml: mail.textFromHtml === true,
    });
    return { handled: true };
  },
});
// #endregion

const vMessage = v.object({
  id: v.id("demoInbound"),
  arrivedAt: v.number(),
  senderDomain: v.string(),
  spf: v.optional(v.string()),
  dkim: v.optional(v.string()),
  dmarc: v.optional(v.string()),
  attachmentCount: v.number(),
  textFromHtml: v.boolean(),
  followUp: v.boolean(),
});

const LISTED = 20;

export const list = query({
  args: {},
  returns: v.object({
    paused: v.boolean(),
    tickets: v.array(
      v.object({
        id: v.id("demoInbound"),
        lastAt: v.number(),
        messages: v.array(vMessage),
      }),
    ),
  }),
  handler: async (ctx) => {
    if (inboundOff()) return { paused: true, tickets: [] };
    const newest = await ctx.db
      .query("demoInbound")
      .withIndex("by_arrivedAt")
      .order("desc")
      .take(LISTED);
    // Newest first, so a ticket is created at its newest arrival.
    const byTicket = new Map<
      string,
      {
        id: Id<"demoInbound">;
        lastAt: number;
        messages: (typeof vMessage.type)[];
      }
    >();
    for (const row of newest) {
      const message = {
        id: row._id,
        arrivedAt: row.arrivedAt,
        senderDomain: row.senderDomain,
        ...(row.spf !== undefined ? { spf: row.spf } : {}),
        ...(row.dkim !== undefined ? { dkim: row.dkim } : {}),
        ...(row.dmarc !== undefined ? { dmarc: row.dmarc } : {}),
        attachmentCount: row.attachmentCount,
        textFromHtml: row.textFromHtml,
        followUp: row.followUp,
      };
      const ticket = byTicket.get(row.ticket);
      if (ticket) {
        ticket.messages.unshift(message);
        ticket.id = row._id;
      } else {
        byTicket.set(row.ticket, {
          id: row._id,
          lastAt: row.arrivedAt,
          messages: [message],
        });
      }
    }
    return { paused: false, tickets: [...byTicket.values()] };
  },
});
