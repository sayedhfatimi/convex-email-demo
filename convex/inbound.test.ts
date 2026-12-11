/// <reference types="vite/client" />
import type { InboundForApp } from "@sayedhfatimi/convex-email";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { INBOX } from "./constants";
import { setup } from "./test.setup";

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

/** A bare arrival; each call gets its own message id and thread. */
function arrival(over: Partial<InboundForApp> = {}): InboundForApp {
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
    ...over,
  };
}

type Row = Record<string, unknown>;

describe("onInbound", () => {
  test("onInbound stores only the listed metadata", async () => {
    const { t, rows } = setup();
    const result = await t.mutation(
      internal.inbound.onInbound,
      arrival({
        subject: "Secret plans",
        text: "Body text",
        html: "<p>Body text</p>",
        from: { address: "alice@Example.ORG", name: "Alice Smith" },
        to: [{ address: INBOX }],
        attachments: [
          {
            id: "att1",
            filename: "passport.pdf",
            contentType: "application/pdf",
            size: 10,
          },
        ],
        verdicts: { spf: "pass", dkim: "pass", dmarc: "pass" },
        textFromHtml: true,
        threadId: "<CAsecret.alice@mail.example.org>",
        headers: [{ name: "X-Secret", value: "s" }],
      }),
    );
    expect(result).toEqual({ handled: true });
    const all = await rows<Row>("demoInbound");
    expect(all).toHaveLength(1);
    expect(all[0]).toEqual({
      _id: expect.anything(),
      _creationTime: expect.any(Number),
      arrivedAt: Date.now(),
      ticket: expect.stringMatching(/^[0-9a-f]{32}$/),
      followUp: false,
      senderDomain: "example.org",
      spf: "pass",
      dkim: "pass",
      dmarc: "pass",
      attachmentCount: 1,
      textFromHtml: true,
    });
    const json = JSON.stringify(all[0]);
    for (const secret of [
      "Secret plans",
      "Body text",
      "alice",
      "Alice Smith",
      "passport.pdf",
      "X-Secret",
      "hello@",
      "CAsecret",
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  test("a bare message is stored with defaults", async () => {
    const { t, rows } = setup();
    await t.mutation(internal.inbound.onInbound, arrival());
    const [row] = await rows<Row>("demoInbound");
    expect(row).not.toHaveProperty("spf");
    expect(row).not.toHaveProperty("dkim");
    expect(row).not.toHaveProperty("dmarc");
    expect(row).toMatchObject({
      senderDomain: "unverified",
      attachmentCount: 0,
      textFromHtml: false,
      followUp: false,
    });
  });

  test("the onInbound fields convex-email 0.1.5 added are accepted and not stored", async () => {
    const { t, rows } = setup();
    // `parent.threadId` is always the message's own `threadId`.
    const threadId = "<CAthread-secret@mail.example.org>";
    const result = await t.mutation(
      internal.inbound.onInbound,
      arrival({
        threadId,
        deliveredTo: ["bcc-only@demo.convex-email.dev"],
        parent: {
          messageId: "parent1",
          threadId,
          tags: { ticket: "secret-tag" },
          senderWasRecipient: false,
        },
      }),
    );
    expect(result).toEqual({ handled: true });
    const all = await rows<Row>("demoInbound");
    expect(all).toHaveLength(1);
    const json = JSON.stringify(all[0]);
    for (const secret of [
      "bcc-only",
      "parent1",
      "secret-tag",
      "CAthread-secret",
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  test("the sender domain is shown only when DMARC passed", async () => {
    const { t, rows } = setup();
    for (const dmarc of ["fail", "none", "softfail", undefined] as const) {
      await t.mutation(
        internal.inbound.onInbound,
        arrival({
          from: { address: "a@example.org" },
          verdicts: dmarc ? { dmarc } : {},
        }),
      );
    }
    await t.mutation(
      internal.inbound.onInbound,
      arrival({
        from: { address: "a@example.org" },
        verdicts: { dmarc: "pass" },
      }),
    );
    const domains = (await rows<Row>("demoInbound")).map((r) => r.senderDomain);
    expect(domains).toEqual([
      "unverified",
      "unverified",
      "unverified",
      "unverified",
      "example.org",
    ]);
  });

  test('the sender domain is reduced to a hostname or "unknown"', async () => {
    const { t, rows } = setup();
    const cases: [string, string][] = [
      ["a@Mail.Example.org", "mail.example.org"],
      ["a@bücher.de", "unknown"],
      ["a@example.org>", "unknown"],
      [`a@${"x".repeat(250)}.com`, "unknown"],
      ["no-at-sign", "unknown"],
      ["a@evil.com <b>buy</b>", "unknown"],
      ["a@localhost", "unknown"],
      ["a@", "unknown"],
    ];
    for (const [address] of cases) {
      await t.mutation(
        internal.inbound.onInbound,
        arrival({ from: { address }, verdicts: { dmarc: "pass" } }),
      );
    }
    const domains = (await rows<Row>("demoInbound")).map((r) => r.senderDomain);
    expect(domains).toEqual(cases.map(([, expected]) => expected));
  });

  test("a follow-up in the same thread joins its ticket", async () => {
    const { t } = setup();
    for (const threadId of ["T1", "T2", "T1"]) {
      await t.mutation(internal.inbound.onInbound, arrival({ threadId }));
      vi.advanceTimersByTime(1000);
    }
    const { tickets, paused } = await t.query(api.inbound.list, {});
    expect(paused).toBe(false);
    expect(tickets).toHaveLength(2);
    const [first, second] = tickets;
    expect(first?.messages.map((m) => m.followUp)).toEqual([false, true]);
    expect(second?.messages.map((m) => m.followUp)).toEqual([false]);
    expect(first?.lastAt).toBeGreaterThan(second?.lastAt ?? 0);
    expect(first?.id).toBe(first?.messages[0]?.id);
  });

  test("list returns the newest 20 with no other fields", async () => {
    const { t } = setup();
    let latest = 0;
    for (let i = 0; i < 25; i++) {
      latest = Date.now();
      await t.mutation(internal.inbound.onInbound, arrival());
      vi.advanceTimersByTime(1000);
    }
    const { tickets, paused } = await t.query(api.inbound.list, {});
    expect(paused).toBe(false);
    expect(tickets).toHaveLength(20);
    expect(tickets.flatMap((k) => k.messages)).toHaveLength(20);
    const lastAts = tickets.map((k) => k.lastAt);
    expect(lastAts).toEqual([...lastAts].sort((a, b) => b - a));
    expect(tickets[0]?.lastAt).toBe(latest);
    const allowed = new Set([
      "id",
      "arrivedAt",
      "senderDomain",
      "spf",
      "dkim",
      "dmarc",
      "attachmentCount",
      "textFromHtml",
      "followUp",
    ]);
    for (const ticket of tickets) {
      expect(Object.keys(ticket).sort()).toEqual(["id", "lastAt", "messages"]);
      for (const message of ticket.messages) {
        for (const key of Object.keys(message)) expect(allowed).toContain(key);
      }
    }
    expect(JSON.stringify(tickets)).not.toMatch(/ticket"|threadId/);
  });

  test("beyond 200 a day mail is acknowledged but not listed", async () => {
    const { t, rows } = setup();
    for (let i = 0; i < 201; i++) {
      await expect(
        t.mutation(internal.inbound.onInbound, arrival()),
      ).resolves.toEqual({ handled: true });
    }
    expect(await rows("demoInbound")).toHaveLength(200);
    vi.setSystemTime(new Date("2026-12-04T00:00:01Z"));
    await t.mutation(internal.inbound.onInbound, arrival());
    expect(await rows("demoInbound")).toHaveLength(201);
  });

  test("DEMO_INBOUND_OFF=true records nothing and lists nothing", async () => {
    const { t, rows } = setup();
    await t.mutation(internal.inbound.onInbound, arrival());
    vi.stubEnv("DEMO_INBOUND_OFF", "true");
    await expect(
      t.mutation(internal.inbound.onInbound, arrival()),
    ).resolves.toEqual({ handled: true });
    expect(await rows("demoInbound")).toHaveLength(1);
    await expect(t.query(api.inbound.list, {})).resolves.toEqual({
      paused: true,
      tickets: [],
    });
    vi.stubEnv("DEMO_INBOUND_OFF", "false");
    const listed = await t.query(api.inbound.list, {});
    expect(listed.paused).toBe(false);
    expect(listed.tickets).toHaveLength(1);
  });
});
