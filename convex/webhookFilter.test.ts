import { describe, expect, test } from "vitest";
import { eventType, involvesDomain } from "./webhookFilter";

const DOMAIN = "demo.convex-email.dev";
const body = (data: Record<string, unknown>) => JSON.stringify({ data });

describe("involvesDomain", () => {
  test.each([
    ["from", { from: "Convex Email Demo <demo@demo.convex-email.dev>" }],
    ["to", { to: ["hello@demo.convex-email.dev"] }],
    [
      "to, mixed case with a name",
      { to: ["Someone <HELLO@Demo.Convex-Email.dev>"] },
    ],
    ["cc only", { cc: ["hello@demo.convex-email.dev"] }],
    ["bcc only", { bcc: ["hello@demo.convex-email.dev"] }],
    ["received_for only", { received_for: ["hello@demo.convex-email.dev"] }],
    [
      "received_for as a string",
      { received_for: "hello@demo.convex-email.dev" },
    ],
  ])("demo events pass: %s", (_name, data) => {
    expect(involvesDomain(body(data), DOMAIN)).toBe(true);
  });

  test("other products' events are dropped", () => {
    expect(
      involvesDomain(
        body({
          from: "Valeon <no-reply@valeon.blog>",
          to: ["reader@example.org"],
        }),
        DOMAIN,
      ),
    ).toBe(false);
  });

  test.each([
    "x@demo.convex-email.dev.evil.com",
    "x@evil-demo.convex-email.dev",
    "x@sub.demo.convex-email.dev",
    "demo.convex-email.dev@evil.com",
    "Demo <x@demo.convex-email.dev.evil.com>",
  ])("look-alike domains are dropped: %s", (address) => {
    expect(involvesDomain(body({ from: address, to: [address] }), DOMAIN)).toBe(
      false,
    );
  });

  test.each([
    "",
    "not json",
    "{}",
    "null",
    '{"data":{"to":42,"from":null}}',
    '{"data":{"to":[1,null,{}]}}',
    '{"data":"x"}',
  ])("malformed bodies are dropped: %j", (raw) => {
    expect(involvesDomain(raw, DOMAIN)).toBe(false);
  });
});

describe("eventType", () => {
  test("reads the type of a valid event", () => {
    expect(eventType('{"type":"email.received","data":{}}')).toBe(
      "email.received",
    );
  });

  test.each(["", "not json", "null", "{}", '{"type":42}', "[]"])(
    "gives undefined for %j",
    (raw) => {
      expect(eventType(raw)).toBeUndefined();
    },
  );
});
