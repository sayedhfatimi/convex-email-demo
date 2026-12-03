/// <reference types="vite/client" />
import type { InboundForApp } from "@sayedhfatimi/convex-email";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { addressFor, INBOX, RETENTION_MS } from "./constants";
import { drain, MAX_ROUNDS } from "./retention";
import { resendEvent, setup } from "./test.setup";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

let counter = 0;

function arrival(): InboundForApp {
  counter += 1;
  return {
    messageId: `m${counter}`,
    provider: "resend",
    from: { address: "a@example.org" },
    to: [{ address: INBOX }],
    cc: [],
    subject: "Hello",
    bodyByReference: false,
    hasRemoteImages: false,
    attachments: [],
    verdicts: {},
    threadId: `<thread-${counter}@mail.example.org>`,
    headers: [],
  };
}

type Row = Record<string, unknown>;

const VISITOR_A = "visitora1";
const VISITOR_B = "visitorb2";
const HOUR = 60 * 60 * 1000;

/** Visitor A's day-old data, then 25 hours pass and visitor B's fresh data. */
async function twoDays() {
  const ctx = setup();
  const { t, drain: settle, send, postResend } = ctx;

  const bounced = await send("bounced", VISITOR_A);
  await settle();
  const delivered = await send("delivered", VISITOR_A);
  await settle();
  expect((await postResend(resendEvent("email.bounced", "re_1"))).status).toBe(
    200,
  );
  expect(
    (await postResend(resendEvent("email.delivered", "re_2"))).status,
  ).toBe(200);
  await t.mutation(internal.inbound.onInbound, arrival());
  expect(await ctx.componentRows("suppressions")).toHaveLength(1);

  vi.advanceTimersByTime(25 * HOUR);

  const fresh = await send("delivered", VISITOR_B);
  await settle();
  expect(
    (await postResend(resendEvent("email.delivered", "re_3"))).status,
  ).toBe(200);
  await t.mutation(internal.inbound.onInbound, arrival());
  return { ...ctx, bounced, delivered, fresh };
}

describe("drain", () => {
  test("drain calls the step until more is false", async () => {
    const answers = [true, true, false];
    const step = vi.fn(async () => ({ more: answers.shift() ?? false }));
    expect(await drain(step, 50)).toEqual({ rounds: 3, more: false });
    expect(step).toHaveBeenCalledTimes(3);
  });

  test("drain stops after maxRounds when more never clears", async () => {
    const step = vi.fn(async () => ({ more: true }));
    expect(await drain(step, MAX_ROUNDS)).toEqual({ rounds: 50, more: true });
    expect(step).toHaveBeenCalledTimes(50);
  });
});

describe("address retention", () => {
  test("an address lives 24 hours from its latest send", async () => {
    const { rows, send, drain: settle, t } = setup();
    const address = addressFor("bounced", VISITOR_A);
    await send("bounced", VISITOR_A);
    await settle();
    vi.advanceTimersByTime(23 * HOUR);
    await send("bounced", VISITOR_A);
    await settle();

    vi.advanceTimersByTime(2 * HOUR); // 25 h after the first send
    await t.action(internal.retention.run, {});
    expect((await rows<Row>("demoAddresses")).map((r) => r.address)).toEqual([
      address,
    ]);

    vi.advanceTimersByTime(23 * HOUR); // 48 h after the first send
    await t.action(internal.retention.run, {});
    expect(await rows<Row>("demoAddresses")).toEqual([]);
  });
});

describe("the hourly run", () => {
  test("the run deletes day-old demo data and lifts the visitor's suppression", async () => {
    const { t, rows, componentRows, bounced, delivered, fresh } =
      await twoDays();

    await t.action(internal.retention.run, {});

    const messages = await componentRows<Row>("messages");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ _id: fresh });
    const events = await componentRows<Row>("events");
    for (const gone of [bounced, delivered]) {
      expect(events.filter((e) => e.messageId === gone)).toEqual([]);
    }
    expect(events.length).toBeGreaterThan(0);
    expect(await componentRows("suppressions")).toEqual([]);

    const sends = await rows<Row>("demoSends");
    expect(sends.map((r) => r.messageId)).toEqual([fresh]);
    const addresses = await rows<Row>("demoAddresses");
    expect(addresses.map((r) => r.address)).toEqual([
      addressFor("delivered", VISITOR_B),
    ]);
    const inbound = await rows<Row>("demoInbound");
    expect(inbound).toHaveLength(1);
    expect(inbound[0]?.arrivedAt).toBeGreaterThan(Date.now() - RETENTION_MS);

    expect(await t.query(api.demo.status, { messageId: bounced })).toBeNull();
    expect(await t.query(api.demo.status, { messageId: delivered })).toBeNull();
    expect(await t.query(api.demo.status, { messageId: fresh })).not.toBeNull();
  });

  test("after the purge the visitor can send to the bounced address again", async () => {
    const { t, drain: settle, send, resendRequests } = await twoDays();
    await t.action(internal.retention.run, {});

    const before = resendRequests.length;
    const again = await send("bounced", VISITOR_A);
    await settle();
    expect(resendRequests).toHaveLength(before + 1);
    expect(resendRequests.at(-1)?.body.to).toEqual([
      addressFor("bounced", VISITOR_A),
    ]);
    expect((await t.query(api.demo.status, { messageId: again }))?.status).toBe(
      "sent",
    );
  });
});
