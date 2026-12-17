# convex-email demo

A live demo of [`@sayedhfatimi/convex-email`](https://www.npmjs.com/package/@sayedhfatimi/convex-email), a Convex component that sends, receives and tracks email through Resend or Amazon SES.

Try it at [demo.convex-email.dev](https://demo.convex-email.dev). The component's docs are at [convex-email.dev](https://convex-email.dev), and it is on [npm](https://www.npmjs.com/package/@sayedhfatimi/convex-email) and [GitHub](https://github.com/sayedhfatimi/convex-email).

## What the demo shows

The page has a Receive panel and a Send panel, receiving first, each with excerpts of the demo's own source beside it.

**Receive.** Email `hello@demo.convex-email.dev` and watch it arrive. The component fetches the message from Resend, parses it, reads its SPF, DKIM and DMARC verdicts and threads it. The demo files each arrival into a ticket by thread, one ticket per conversation, so a follow-up to your own message to the inbox joins the same ticket. The demo's own table keeps only metadata: the arrival time, the verdicts, the attachment count, whether the text came from HTML, and the sender's domain. The domain is shown only when DMARC passed, otherwise the row says "unverified sender" (and it reads `unknown` when it is not a plain hostname). The demo's table never stores the subject, body, sender address, attachment names or thread id, and the page never shows them. The component keeps its own copy of each message until the retention purge deletes it, within a day. A ticket is keyed by a hash of its thread id, and no query returns the id.

**Send.** Pick an outcome (delivered, bounced or complained), send one email and watch its status change as Resend's webhook events arrive. A bounce or a complaint suppresses the address, and "Send again" is then refused, which is the component's own suppression rule at work.

## How it stays safe on a shared Resend account

The demo sends real mail from a verified domain on a Resend account that other things also use, and it accepts mail from anyone, so it is built to do very little.

- **Recipients are fixed.** Every recipient is `<outcome>+<visitor>@resend.dev`, built from one of Resend's three test addresses (`delivered`, `bounced`, `complained`) and the browser's anonymous demo id. No argument from the page reaches `to`, `from`, the subject or the body, so the demo cannot mail a real person.
- **`testMode` is off.** The component's test mode is an allowlist of exact addresses, and a recipient outside it gets the status `test` and nothing is sent, so it cannot cover per-visitor `+` addresses. The real guard is the `send` mutation, which builds every recipient itself from three fixed Resend test addresses.
- **The webhook route filters.** Resend sends every event on a shared account to the one webhook, other products' mail included. `convex/http.ts` drops any request whose addresses do not name `demo.convex-email.dev` exactly (case-insensitive, so `x@demo.convex-email.dev.evil.com` and `x@sub.demo.convex-email.dev` fail), then hands the rest to `mail.handleWebhook`, which verifies the signature. The component also ignores received mail for domains outside `ownDomains`.
- **Inbound is metadata-only.** `onInbound` stores the fields listed above and nothing else, and the demo never reads the message content. The component's own copy (subject, body, attachments) is purged within a day.
- **Inbound fetches are bounded.** Every received message makes the component fetch it from Resend, so the webhook route lets one through every 2 seconds, in bursts of 5; the rest are acknowledged and not fetched. `DEMO_INBOUND_OFF=true` stops the fetches too.
- **Four rate limits** bound what a stranger can cost. Each daily window resets at 00:00 UTC.
  - `sendBurst`: one send every 2 seconds across the whole demo, with no burst.
  - `sendDaily`: 300 sends a day across the whole demo.
  - `visitorDaily`: 20 sends a day per browser.
  - `inboundDaily`: 200 received messages a day across the whole demo; arrivals past that are acknowledged and not recorded.
- **Everything is deleted after 24 hours.** An hourly cron runs the component's `cleanup` with `purge: true` for its own tables, then prunes the demo's tables and lifts the suppression a bounce or complaint left on each test address, so the demo does not fill up or stay blocked.
- **A kill switch.** Set `DEMO_INBOUND_OFF=true` on the Convex deployment and the demo fetches, records and lists no inbound mail. If that is not enough, remove the MX record of `demo.convex-email.dev` in DNS and the domain stops receiving at all.

The Resend key must be `full_access`, because the Receiving API cannot be read with a sending-only key. The key lives only in the Convex production environment and never reaches the browser, and the demo fetches only mail whose event passed both the domain filter and the signature check.

## Run it yourself

You need [Bun](https://bun.sh), a [Convex](https://convex.dev) account and a Resend account with a verified sending domain that also has receiving enabled.

```sh
bun install
bunx convex dev
```

`bunx convex dev` creates a dev deployment and writes `VITE_CONVEX_URL` for the page. In a second terminal start the page:

```sh
bun run dev
```

Set these on the Convex deployment (the dashboard, or `bunx convex env set`):

- `RESEND_API_KEY`: a `full_access` Resend API key.
- `RESEND_WEBHOOK_SECRET`: the signing secret of the webhook below.
- `DEMO_INBOUND_OFF`: optional, `true` to switch inbound off.

Change `DEMO_DOMAIN`, `SENDER` and `INBOX` in `convex/constants.ts` to your own domain.

Then register a webhook in Resend at `https://<your deployment>.convex.site/email/webhook/resend` for these events: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed` and `email.received`. Resend can only reach a public URL, so for a dev deployment use its `.convex.site` address.

`bun run check` runs Biome, the type checks for the app and for `convex/`, and the tests.

## Deploy

The site is a static Vite build served by a Cloudflare Worker (`convex-email-demo`, assets only: `wrangler.jsonc`), and Convex deploys with it. `.github/workflows/deploy.yml` runs `bunx convex deploy --cmd 'bun run build' --cmd-url-env-var-name VITE_CONVEX_URL`, so each deploy ships the backend first and builds the page against it, then `bunx wrangler deploy` uploads `dist/`. Set the three variables above on the Convex production deployment.

- **Trigger:** a push to `main` deploys only when the repository variable `AUTO_DEPLOY` is `true`; otherwise the run deploys nothing and says so in a warning. Running the workflow by hand from `main` always deploys.
- **Secrets:** `CONVEX_DEPLOY_KEY` (a production deploy key from the Convex dashboard) and `CLOUDFLARE_API_TOKEN` are secrets of the GitHub environment `cloudflare-production`, which admits only `main`. `CLOUDFLARE_ACCOUNT_ID` is a repository variable.
- **Headers:** the response headers (`Referrer-Policy`, `X-Content-Type-Options` and the Content Security Policy) are in `public/_headers`, which the build copies into `dist/`; `src/headers.test.ts` checks them.
- **Preview:** `.github/workflows/preview.yml` (run by hand from `main`) builds against the production Convex URL (the repository variable `CONVEX_URL`) and uploads a version to `https://preview-convex-email-demo.sayedhfatimi.workers.dev/` without touching the live demo. It talks to production Convex, so what it sends is real mail and counts against the demo's rate limits.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
