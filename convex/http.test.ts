/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { INBOX } from "./constants";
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

const OTHER = {
  from: "Valeon <no-reply@valeon.blog>",
  to: ["reader@example.org"],
};

describe("POST /email/webhook/resend", () => {
  test("a signed event from another product stores nothing", async () => {
    const { postResend, componentRows } = setup();
    const res = await postResend(resendEvent("email.delivered", "re_x", OTHER));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ignored");
    expect(await componentRows("events")).toEqual([]);
    expect(await componentRows("messages")).toEqual([]);
    expect(await componentRows("inbound")).toEqual([]);
  });

  test("a signed inbound mail for another domain stores nothing", async () => {
    const { postResend, componentRows } = setup();
    const res = await postResend(
      resendEvent("email.received", "in_x", {
        from: "Reader <reader@example.org>",
        to: ["reader@valeon.blog"],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ignored");
    expect(await componentRows("inbound")).toEqual([]);
    expect(await componentRows("events")).toEqual([]);
  });

  test("a demo event reaches the component", async () => {
    const { send, drain, postResend, componentRows } = setup();
    const id = await send("delivered", "abcd1234");
    await drain();
    const res = await postResend(
      resendEvent("email.delivered", "re_1", {
        to: ["delivered+abcd1234@resend.dev"],
      }),
    );
    expect(res.status).toBe(200);
    const events = await componentRows<{
      type: string;
      messageId?: string;
      orphan?: boolean;
    }>("events");
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("delivered");
    expect(events[0]?.messageId).toBe(id);
    expect(events[0]?.orphan).not.toBe(true);
  });

  test("a forged demo event is rejected and stores nothing", async () => {
    const { send, drain, postResend, componentRows } = setup();
    await send("delivered", "abcd1234");
    await drain();
    const res = await postResend(
      resendEvent("email.delivered", "re_1", {
        to: ["delivered+abcd1234@resend.dev"],
      }),
      { badSignature: true },
    );
    expect(res.status).toBe(401);
    expect(await componentRows("events")).toEqual([]);
  });

  test("mail to the demo inbox is accepted", async () => {
    const { postResend, componentRows } = setup();
    const res = await postResend(
      resendEvent("email.received", "in_1", {
        from: "Reader <reader@example.org>",
        to: [INBOX],
        email_id: "in_1",
      }),
    );
    expect(res.status).toBe(200);
    expect(await componentRows("inbound")).toHaveLength(1);
  });

  const inboxMail = (n: number) =>
    resendEvent("email.received", `in_${n}`, {
      from: "Reader <reader@example.org>",
      to: [INBOX],
      email_id: `in_${n}`,
    });

  test("with the inbound switch off, mail is acknowledged and not fetched", async () => {
    vi.stubEnv("DEMO_INBOUND_OFF", "true");
    const { postResend, componentRows } = setup();
    const res = await postResend(inboxMail(1));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ignored");
    expect(await componentRows("inbound")).toEqual([]);
  });

  test("a burst of mail is bounded: five are taken, the sixth is ignored", async () => {
    const { postResend, componentRows } = setup();
    for (let n = 1; n <= 5; n++) {
      const res = await postResend(inboxMail(n));
      expect(await res.text()).not.toBe("ignored");
    }
    expect(await componentRows("inbound")).toHaveLength(5);
    const sixth = await postResend(inboxMail(6));
    expect(sixth.status).toBe(200);
    expect(await sixth.text()).toBe("ignored");
    expect(await componentRows("inbound")).toHaveLength(5);
  });

  test("delivery events never use the inbound fetch budget", async () => {
    const { postResend, componentRows } = setup();
    for (let n = 1; n <= 5; n++) await postResend(inboxMail(n));
    const res = await postResend(
      resendEvent("email.delivered", "re_1", {
        to: ["delivered+abcd1234@resend.dev"],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).not.toBe("ignored");
    expect(await componentRows("events")).toHaveLength(1);
  });
});
