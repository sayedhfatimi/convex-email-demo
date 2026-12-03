# convex-email demo

A live demo of [`@sayedhfatimi/convex-email`](https://www.npmjs.com/package/@sayedhfatimi/convex-email), a Convex component that sends, receives and tracks email through Resend or Amazon SES.

Try it at [convex-email.dev](https://convex-email.dev). The component is on [npm](https://www.npmjs.com/package/@sayedhfatimi/convex-email) and [GitHub](https://github.com/sayedhfatimi/convex-email).

## What the demo shows

The page has a Receive panel and a Send panel, receiving first, each with excerpts of the demo's own source beside it.

**Receive.** Email `hello@demo.convex-email.dev` and watch it arrive. The component fetches the message from Resend, parses it, reads its SPF, DKIM and DMARC verdicts and threads it. The demo files each arrival into a ticket by thread, one ticket per conversation, so a reply to the message you sent joins the same ticket. Only metadata is kept: the arrival time, the verdicts, the attachment count, whether the text came from HTML, and the sender's domain. The domain is shown only when DMARC passed, otherwise the row says "unverified sender". The subject, body, sender address, attachment names and thread id are never stored. A ticket is keyed by a hash of its thread id, and no query returns the id.

**Send.** Pick an outcome (delivered, bounced or complained), send one email and watch its status change as Resend's webhook events arrive. A bounce or a complaint suppresses the address, and "Send again" is then refused, which is the component's own suppression rule at work.

## How it stays safe on a shared Resend account

The demo sends real mail from a verified domain on a Resend account that other things also use, and it accepts mail from anyone, so it is built to do very little.

- **Recipients are fixed.** Every recipient is `<outcome>+<visitor>@resend.dev`, built from one of Resend's three test addresses (`delivered`, `bounced`, `complained`) and the browser's anonymous demo id. No argument from the page reaches `to`, `from`, the subject or the body, so the demo cannot mail a real person.
- **`testMode` is off.** The component's test mode would rewrite recipients to Resend's test addresses, which the demo already uses. It stays off so that bounces and complaints are real events that suppress the address.
- **The webhook route filters.** Resend sends every event on a shared account to the one webhook, other products' mail included. `convex/http.ts` drops any request whose addresses do not name `demo.convex-email.dev` exactly (case-insensitive, so `x@demo.convex-email.dev.evil.com` and `x@sub.demo.convex-email.dev` fail), then hands the rest to `mail.handleWebhook`, which verifies the signature. The component also ignores received mail for domains outside `ownDomains`.
- **Inbound is metadata-only.** `onInbound` stores the fields listed above and nothing else. It never reads or keeps the message content.
- **Four rate limits** bound what a stranger can cost. Each daily window resets at 00:00 UTC.
  - `sendBurst`: one send every 2 seconds across the whole demo, with no burst.
  - `sendDaily`: 300 sends a day across the whole demo.
  - `visitorDaily`: 20 sends a day per browser.
  - `inboundDaily`: 200 received messages a day across the whole demo; arrivals past that are acknowledged and not recorded.
- **Everything is deleted after 24 hours.** A daily cron (03:00 UTC) runs the component's `cleanup` with `purge: true` for its own tables, then prunes the demo's tables and lifts the suppression a bounce or complaint left on each test address, so the demo does not fill up or stay blocked.
- **A kill switch.** Set `DEMO_INBOUND_OFF=true` on the Convex deployment and the demo records and lists no inbound mail. If that is not enough, remove the MX record of `demo.convex-email.dev` in DNS and the domain stops receiving at all.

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

The site is a static Vite build on Vercel, and Convex deploys with it. `vercel.json` sets the build command to `bunx convex deploy --cmd 'bun run build' --cmd-url-env-var-name VITE_CONVEX_URL`, so each build ships the backend first and then builds the page against it. In the Vercel project set `CONVEX_DEPLOY_KEY` (Production) to a production deploy key from the Convex dashboard, and set the three variables above on the Convex production deployment.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
