import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { vOutcome } from "./constants";

export default defineSchema({
  /** One row per demo send, so a visitor sees only their own messages. */
  demoSends: defineTable({
    visitor: v.string(),
    outcome: vOutcome,
    address: v.string(),
    messageId: v.string(),
    createdAt: v.number(),
  })
    .index("by_messageId", ["messageId"])
    .index("by_createdAt", ["createdAt"]),
  /** Test addresses the demo has used, so retention can clear their suppressions. */
  demoAddresses: defineTable({
    address: v.string(),
    createdAt: v.number(),
  })
    .index("by_address", ["address"])
    .index("by_createdAt", ["createdAt"]),
  /** Inbound mail reduced to what the page shows. */
  demoInbound: defineTable({
    arrivedAt: v.number(),
    ticket: v.string(),
    followUp: v.boolean(),
    senderDomain: v.string(),
    spf: v.optional(v.string()),
    dkim: v.optional(v.string()),
    dmarc: v.optional(v.string()),
    attachmentCount: v.number(),
    textFromHtml: v.boolean(),
  })
    .index("by_arrivedAt", ["arrivedAt"])
    .index("by_ticket", ["ticket", "arrivedAt"]),
});
