import {
  type CredentialPurpose,
  Email,
  type ProviderName,
  type ResendCredentials,
  vCredentialPurpose,
  vProviderName,
} from "@sayedhfatimi/convex-email";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { DEMO_DOMAIN } from "./constants";

// #region mount
export const mail = new Email(components.email, {
  providers: ["resend"],
  sendVia: "resend",
  credentials: internal.email.credentials,
  onInbound: internal.inbound.onInbound,
  testMode: false,
  resend: { ownDomains: [DEMO_DOMAIN] },
});
// #endregion

/** A required environment variable; a missing one fails with its name. */
const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

/**
 * The only place a secret is read. The demo has one Resend account and no
 * tenants, so anything else is refused.
 */
export const credentials = internalAction({
  args: {
    provider: v.union(vProviderName, v.null()),
    tenant: v.union(v.string(), v.null()),
    purpose: vCredentialPurpose,
  },
  handler: async (
    _ctx,
    args: {
      provider: ProviderName | null;
      tenant: string | null;
      purpose: CredentialPurpose;
    },
  ): Promise<ResendCredentials> => {
    if (
      args.tenant !== null ||
      args.provider !== "resend" ||
      args.purpose === "unsubscribe"
    ) {
      throw new Error("unsupported credentials request");
    }
    return {
      provider: "resend",
      apiKey: need("RESEND_API_KEY"),
      webhookSecret: need("RESEND_WEBHOOK_SECRET"),
    };
  },
});
