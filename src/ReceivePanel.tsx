import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import { INBOX } from "../convex/constants";

type Ticket = FunctionReturnType<typeof api.inbound.list>["tickets"][number];
type Message = Ticket["messages"][number];

const time = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "medium",
  });

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Verdict({ value }: { value: string | undefined }) {
  if (value === undefined) return <span className="muted">not reported</span>;
  return <span className={`verdict verdict-${value}`}>{value}</span>;
}

function Arrival({ message }: { message: Message }) {
  const domain =
    message.senderDomain === "unverified"
      ? "unverified sender"
      : message.senderDomain;
  return (
    <li className="arrival">
      {message.followUp && <span className="tag">follow-up</span>}
      <dl>
        <dt>Arrived</dt>
        <dd>{time(message.arrivedAt)}</dd>
        <dt>Sender domain</dt>
        <dd>{domain}</dd>
        <dt>SPF</dt>
        <dd>
          <Verdict value={message.spf} />
        </dd>
        <dt>DKIM</dt>
        <dd>
          <Verdict value={message.dkim} />
        </dd>
        <dt>DMARC</dt>
        <dd>
          <Verdict value={message.dmarc} />
        </dd>
        <dt>Attachments</dt>
        <dd>{message.attachmentCount}</dd>
        <dt>Text from HTML</dt>
        <dd>{message.textFromHtml ? "yes" : "no"}</dd>
      </dl>
    </li>
  );
}

function TicketCard({ ticket }: { ticket: Ticket }) {
  return (
    <li className="ticket">
      <header>
        <strong>Ticket</strong>
        <span className="muted">
          {plural(ticket.messages.length, "message")}, last at{" "}
          {time(ticket.lastAt)}
        </span>
      </header>
      <ol>
        {ticket.messages.map((message) => (
          <Arrival key={message.id} message={message} />
        ))}
      </ol>
    </li>
  );
}

function Inbox() {
  const inbox = useQuery(api.inbound.list, {});
  if (inbox === undefined) return <p className="muted">Loading the inbox…</p>;
  if (inbox.paused) return <p>Inbound listing is paused.</p>;
  if (inbox.tickets.length === 0) return <p>No mail yet.</p>;
  const tickets = [...inbox.tickets].sort((a, b) => b.lastAt - a.lastAt);
  return (
    <ul className="tickets">
      {tickets.map((ticket) => (
        <TicketCard key={ticket.id} ticket={ticket} />
      ))}
    </ul>
  );
}

/** The live support desk: what the component worked out about each arrival. */
export function ReceivePanel() {
  return (
    <div className="panel">
      <h2>
        Email <a href={`mailto:${INBOX}`}>{INBOX}</a> and watch it arrive,
        parsed and verified
      </h2>
      <p>
        The component fetches each message from Resend, parses it, reads its
        SPF, DKIM and DMARC verdicts and threads it. The demo&apos;s{" "}
        <code>onInbound</code> keeps a few fields and files them by thread, one
        ticket per conversation. The sender&apos;s domain is shown only when
        DMARC passed.
      </p>
      <p>
        Reply to the message you sent to the inbox and your follow-up joins the
        same ticket.
      </p>
      <p className="muted">
        The demo keeps only what is below. The component&apos;s own copy of each
        message (subject, body, attachments) is deleted by the purge within a
        day, and this page never shows it.
      </p>
      <Inbox />
    </div>
  );
}
