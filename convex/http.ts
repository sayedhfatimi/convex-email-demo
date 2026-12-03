import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { DEMO_DOMAIN } from "./constants";
import { mail } from "./email";
import { involvesDomain } from "./webhookFilter";

const http = httpRouter();

// #region webhook
// Resend sends every event of a shared account here, other products' mail
// included, so anything that does not involve the demo domain is dropped before
// the component sees it. The body is not verified yet: it only drops requests.
http.route({
  path: "/email/webhook/resend",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await request.clone().text();
    if (!involvesDomain(body, DEMO_DOMAIN)) {
      return new Response("ignored", { status: 200 });
    }
    return await mail.handleWebhook(ctx, request, "resend");
  }),
});
// #endregion

export default http;
