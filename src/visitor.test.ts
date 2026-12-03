import { describe, expect, test } from "vitest";
import { VISITOR_RE } from "../convex/constants";
import { visitorId } from "./visitor";

const KEY = "convex-email-demo.visitor";

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
  };
}

const counting = (n: number) => Uint8Array.from({ length: n }, (_, i) => i);

describe("visitorId", () => {
  test("a valid stored id is kept", () => {
    const storage = memoryStorage({ [KEY]: "abc12345xyz" });
    expect(visitorId(storage, counting)).toBe("abc12345xyz");
    expect(storage.items.get(KEY)).toBe("abc12345xyz");
  });

  test("an invalid stored id is replaced", () => {
    const storage = memoryStorage({ [KEY]: "BAD+ID" });
    const id = visitorId(storage);
    expect(id).toHaveLength(16);
    expect(id).toMatch(VISITOR_RE);
    expect(storage.items.get(KEY)).toBe(id);
  });

  test("a storage that refuses to write still gives a valid id", () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota exceeded");
      },
    };
    const id = visitorId(storage);
    expect(id).toHaveLength(16);
    expect(id).toMatch(VISITOR_RE);
  });

  test("a new id is 16 chars of a-z0-9", () => {
    const storage = memoryStorage();
    expect(visitorId(storage, counting)).toBe("abcdefghijklmnop");
    expect(storage.items.get(KEY)).toBe("abcdefghijklmnop");
  });
});
