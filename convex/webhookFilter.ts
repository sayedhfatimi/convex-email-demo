const FIELDS = ["from", "to", "cc", "bcc", "received_for"] as const;

/** `Name <a@b>` gives `a@b`; a bare `a@b` is trimmed. */
function addressOf(value: string): string {
  const inBrackets = /<([^<>]*)>\s*$/.exec(value)?.[1];
  return (inBrackets ?? value).trim();
}

function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

/**
 * Whether a Resend webhook body names `domain` in any address field. The match
 * is exact: `x@domain.evil.com`, `x@evil-domain` and `x@sub.domain` all fail.
 * The body is not verified yet, so use this only to drop requests. It never
 * throws: a body that is not JSON, or has no usable `data`, is not ours.
 */
export function involvesDomain(body: string, domain: string): boolean {
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return false;
  }
  const data = (event as { data?: unknown } | null)?.data;
  if (typeof data !== "object" || data === null) return false;
  const wanted = domain.toLowerCase();
  return FIELDS.some((field) => {
    const value = (data as Record<string, unknown>)[field];
    return (Array.isArray(value) ? value : [value]).some(
      (entry) =>
        typeof entry === "string" &&
        entry.includes("@") &&
        domainOf(addressOf(entry)) === wanted,
    );
  });
}
