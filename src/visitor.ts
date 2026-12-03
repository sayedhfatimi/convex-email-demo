import { VISITOR_RE } from "../convex/constants";

const KEY = "convex-email-demo.visitor";
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

const cryptoRandom = (n: number): Uint8Array =>
  crypto.getRandomValues(new Uint8Array(n));

/**
 * This browser's anonymous demo id: the stored one when it is valid, otherwise
 * a new random one, stored for next time.
 */
export function visitorId(
  storage: Pick<Storage, "getItem" | "setItem">,
  random: (n: number) => Uint8Array = cryptoRandom,
): string {
  const stored = storage.getItem(KEY);
  if (stored !== null && VISITOR_RE.test(stored)) return stored;
  const id = Array.from(random(16), (byte) => ALPHABET[byte % 36]).join("");
  try {
    storage.setItem(KEY, id);
  } catch {
    // Blocked or full storage: the id still serves this page view.
  }
  return id;
}

/** `localStorage`, or a stand-in for this page view when the browser blocks it. */
export function browserStorage(): Pick<Storage, "getItem" | "setItem"> {
  try {
    const storage = window.localStorage;
    storage.getItem(KEY);
    return storage;
  } catch {
    const items = new Map<string, string>();
    return {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value);
      },
    };
  }
}
