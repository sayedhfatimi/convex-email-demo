/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import {
  addressFor,
  BAD_VISITOR,
  BUSY,
  DAILY_LIMIT,
  OUTCOMES,
  SENDER,
  VISITOR_LIMIT,
} from "./constants";
import { BURST_GAP_MS, resendEvent, setup, WEBHOOK_SECRET } from "./test.setup";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("credentials", () => {
  const ask = (
    t: ReturnType<typeof setup>["t"],
    args: {
      provider: "resend" | "ses" | null;
      tenant: string | null;
      purpose: "send" | "fetchInbound" | "verifyWebhook" | "unsubscribe";
    },
  ) => t.action(internal.email.credentials, args);

  test("credentials returns the Resend key and webhook secret from the environment", async () => {
    const { t } = setup();
    await expect(
      ask(t, { provider: "resend", tenant: null, purpose: "send" }),
    ).resolves.toEqual({
      provider: "resend",
      apiKey: "re_test_key",
      webhookSecret: WEBHOOK_SECRET,
    });
  });

  test("a missing RESEND_API_KEY fails with its name", async () => {
    const { t } = setup();
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(
      ask(t, { provider: "resend", tenant: null, purpose: "send" }),
    ).rejects.toThrow(/RESEND_API_KEY is not set/);
  });

  test("a tenant, another provider or the unsubscribe purpose is refused", async () => {
    const { t } = setup();
    for (const args of [
      { provider: "resend", tenant: "acme", purpose: "send" },
      { provider: "ses", tenant: null, purpose: "send" },
      { provider: null, tenant: null, purpose: "send" },
      { provider: "resend", tenant: null, purpose: "unsubscribe" },
    ] as const) {
      await expect(ask(t, args)).rejects.toThrow(
        /unsupported credentials request/,
      );
    }
  });
});

describe("send", () => {
  test("each outcome goes to its test address with the visitor label", async () => {
    const { send, drain, resendRequests, rows, componentRows } = setup();
    const ids: string[] = [];
    for (const outcome of OUTCOMES) ids.push(await send(outcome, "abcd1234"));
    await drain();

    expect(resendRequests.map((r) => r.url)).toEqual(
      Array(3).fill("https://api.resend.com/emails"),
    );
    expect(resendRequests.map((r) => r.body.to)).toEqual([
      ["delivered+abcd1234@resend.dev"],
      ["bounced+abcd1234@resend.dev"],
      ["complained+abcd1234@resend.dev"],
    ]);
    expect(resendRequests.every((r) => r.body.from === SENDER)).toBe(true);

    const sends = await rows<{
      outcome: string;
      address: string;
      messageId: string;
    }>("demoSends");
    expect(sends.map((s) => [s.outcome, s.address, s.messageId])).toEqual(
      OUTCOMES.map((o, i) => [o, addressFor(o, "abcd1234"), ids[i]]),
    );
    expect(await rows("demoAddresses")).toHaveLength(3);

    const messages = await componentRows<{ _id: string; status: string }>(
      "messages",
    );
    expect(messages).toHaveLength(3);
    for (const id of ids) {
      expect(messages.find((m) => m._id === id)?.status).toBe("sent");
    }
  });

  test("a send cannot name its own recipient", async () => {
    const { t, drain, resendRequests } = setup();
    await expect(
      t.mutation(api.demo.send, {
        outcome: "delivered",
        visitor: "abcd1234",
        to: "someone@example.org",
      } as never),
    ).rejects.toThrow();
    await drain();
    expect(resendRequests).toEqual([]);
  });

  test("an unknown outcome is rejected", async () => {
    const { t, drain, resendRequests } = setup();
    await expect(
      t.mutation(api.demo.send, {
        outcome: "accepted",
        visitor: "abcd1234",
      } as never),
    ).rejects.toThrow();
    await drain();
    expect(resendRequests).toEqual([]);
  });

  test("visitor ids outside ^[a-z0-9]{8,32}$ are rejected", async () => {
    const { t } = setup();
    for (const visitor of [
      "abc1234",
      "a".repeat(33),
      "ABCD1234",
      "abcd+123",
      "abcd@123",
      "abcd 123",
      "",
    ]) {
      await expect(
        t.mutation(api.demo.send, { outcome: "delivered", visitor }),
      ).rejects.toMatchObject({
        data: { code: "bad_visitor", message: BAD_VISITOR },
      });
    }
    for (const visitor of ["a".repeat(8), "a".repeat(32)]) {
      vi.advanceTimersByTime(BURST_GAP_MS);
      await expect(
        t.mutation(api.demo.send, { outcome: "delivered", visitor }),
      ).resolves.toEqual(expect.any(String));
    }
  });

  test("a second send within two seconds is refused as busy", async () => {
    const { t } = setup();
    await t.mutation(api.demo.send, {
      outcome: "delivered",
      visitor: "aaaaaaaa",
    });
    await expect(
      t.mutation(api.demo.send, { outcome: "delivered", visitor: "bbbbbbbb" }),
    ).rejects.toMatchObject({ data: { code: "busy", message: BUSY } });
    vi.advanceTimersByTime(BURST_GAP_MS);
    await expect(
      t.mutation(api.demo.send, { outcome: "delivered", visitor: "cccccccc" }),
    ).resolves.toEqual(expect.any(String));
  });

  test("the 21st send from one visitor in a day is refused", async () => {
    const { send } = setup();
    for (let i = 0; i < 20; i++) await send("delivered", "abcd1234");
    await expect(send("delivered", "abcd1234")).rejects.toMatchObject({
      data: { code: "visitor_limit", message: VISITOR_LIMIT },
    });
    await expect(send("delivered", "wxyz9876")).resolves.toEqual(
      expect.any(String),
    );
  });

  test("the 301st send of the day is refused for everyone", async () => {
    const { send } = setup();
    for (let v = 0; v < 15; v++) {
      for (let i = 0; i < 20; i++)
        await send("delivered", `visitor${v}`.padEnd(8, "x"));
    }
    await expect(send("delivered", "visitor15")).rejects.toMatchObject({
      data: { code: "daily_limit", message: DAILY_LIMIT },
    });
    vi.setSystemTime(new Date("2026-12-04T00:00:01Z"));
    await expect(send("delivered", "visitor15")).resolves.toEqual(
      expect.any(String),
    );
  });

  test("a refused send uses up no shared budget", async () => {
    const { t, send } = setup();
    for (let i = 0; i < 20; i++) await send("delivered", "aaaaaaaa");
    vi.advanceTimersByTime(BURST_GAP_MS);
    await expect(
      t.mutation(api.demo.send, { outcome: "delivered", visitor: "aaaaaaaa" }),
    ).rejects.toMatchObject({ data: { code: "visitor_limit" } });
    // No time has passed: had the refusal kept its sendBurst token, this would be busy.
    await expect(
      t.mutation(api.demo.send, { outcome: "delivered", visitor: "bbbbbbbb" }),
    ).resolves.toEqual(expect.any(String));
  });
});

describe("status", () => {
  test("status returns only the safe fields", async () => {
    const { t, send, drain } = setup();
    const id = await send("delivered", "abcd1234");
    await drain();
    await expect(t.query(api.demo.status, { messageId: id })).resolves.toEqual({
      to: "delivered+abcd1234@resend.dev",
      outcome: "delivered",
      status: "sent",
      events: [],
      suppression: null,
    });
  });

  test("a delivered event moves the status and adds the event", async () => {
    const { t, send, drain, postResend } = setup();
    const id = await send("delivered", "abcd1234");
    await drain();
    const at = Date.now();
    const res = await postResend(
      resendEvent("email.delivered", "re_1", {
        to: ["delivered+abcd1234@resend.dev"],
      }),
    );
    expect(res.status).toBe(200);
    await expect(
      t.query(api.demo.status, { messageId: id }),
    ).resolves.toMatchObject({
      status: "delivered",
      events: [{ type: "delivered", at }],
      suppression: null,
    });
  });

  test("a hard bounce shows the suppression and the next send is refused", async () => {
    const { t, send, drain, postResend, resendRequests } = setup();
    const id = await send("bounced", "abcd1234");
    await drain();
    const at = Date.now();
    await postResend(
      resendEvent("email.bounced", "re_1", {
        to: ["bounced+abcd1234@resend.dev"],
        bounce: { type: "Permanent" },
      }),
    );
    await expect(
      t.query(api.demo.status, { messageId: id }),
    ).resolves.toMatchObject({
      status: "bounced",
      suppression: { reason: "bounce", at },
    });

    const second = await send("bounced", "abcd1234");
    await drain();
    await expect(
      t.query(api.demo.status, { messageId: second }),
    ).resolves.toMatchObject({ status: "suppressed" });
    expect(resendRequests).toHaveLength(1);
  });

  test("a complaint shows the suppression", async () => {
    const { t, send, drain, postResend } = setup();
    const id = await send("complained", "abcd1234");
    await drain();
    await postResend(
      resendEvent("email.complained", "re_1", {
        to: ["complained+abcd1234@resend.dev"],
      }),
    );
    const view = await t.query(api.demo.status, { messageId: id });
    expect(view?.suppression?.reason).toBe("complaint");
  });

  test("a soft bounce shows no suppression", async () => {
    const { t, send, drain, postResend } = setup();
    const id = await send("bounced", "abcd1234");
    await drain();
    await postResend(
      resendEvent("email.bounced", "re_1", {
        to: ["bounced+abcd1234@resend.dev"],
        bounce: { type: "Transient" },
      }),
    );
    await expect(
      t.query(api.demo.status, { messageId: id }),
    ).resolves.toMatchObject({ status: "bounced", suppression: null });
  });

  test("an id the demo did not create returns null", async () => {
    const { t, send, drain } = setup();
    await send("delivered", "abcd1234");
    await drain();
    const addressId = await t.run(async (ctx) => {
      const row = await ctx.db.query("demoAddresses").first();
      return row?._id as string;
    });
    expect(addressId).toEqual(expect.any(String));
    for (const messageId of ["not-an-id", addressId]) {
      await expect(t.query(api.demo.status, { messageId })).resolves.toBeNull();
    }
  });
});
