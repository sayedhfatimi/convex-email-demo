import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { addressFor, OUTCOMES, type Outcome } from "../convex/constants";

const LABELS: Record<Outcome, string> = {
  delivered: "Delivered",
  bounced: "Bounced",
  complained: "Complained",
};

const FINAL = new Set([
  "delivered",
  "bounced",
  "complained",
  "failed",
  "rejected",
]);
const UNSENT = new Set(["failed", "rejected"]);

const time = (at: number) => new Date(at).toLocaleTimeString();
const words = (name: string) => name.replaceAll("_", " ");

function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof data.message === "string"
    ) {
      return data.message;
    }
  }
  return "Something went wrong. Try again in a moment.";
}

type Step = { key: string; label: string; at?: number; done: boolean };

/** queued → sending → sent → final status, with the provider's event times. */
function timeline(
  status: string,
  events: { type: string; at: number }[],
): Step[] {
  const sent = events.find((e) => e.type === "sent");
  const waiting = status === "queued" || status === "sending";
  const steps: Step[] = [
    { key: "queued", label: "queued", done: true },
    { key: "sending", label: "sending", done: status !== "queued" },
  ];
  // A message that failed or was rejected before it went out never reached "sent".
  if (sent || !UNSENT.has(status)) {
    steps.push({ key: "sent", label: "sent", at: sent?.at, done: !waiting });
  }
  for (const e of events) {
    if (e.type !== "sent") {
      steps.push({
        key: `${e.type}@${e.at}`,
        label: words(e.type),
        at: e.at,
        done: true,
      });
    }
  }
  const settled = !waiting && status !== "sent";
  if (settled && !events.some((e) => e.type === status)) {
    steps.push({ key: status, label: words(status), done: true });
  }
  if (!FINAL.has(status)) {
    steps.push({ key: "final", label: "final status", done: false });
  }
  return steps;
}

function Timeline({ steps }: { steps: Step[] }) {
  return (
    <ol className="timeline">
      {steps.map((step) => (
        <li key={step.key} className={step.done ? "done" : "waiting"}>
          <span>{step.label}</span>
          {step.at !== undefined && <time>{time(step.at)}</time>}
        </li>
      ))}
    </ol>
  );
}

/** One message's live status; `onSendAgain` appears once its address is suppressed. */
function MessageStatus({
  messageId,
  onSendAgain,
  pending,
}: {
  messageId: string;
  onSendAgain?: (outcome: Outcome) => void;
  pending: boolean;
}) {
  const status = useQuery(api.demo.status, { messageId });
  if (status === undefined) return <p className="muted">Waiting for status…</p>;
  if (status === null) {
    return (
      <p>
        This demo message has been deleted (demo data is kept for 24 hours).
      </p>
    );
  }
  if (status.status === "suppressed") {
    return (
      <p className="refused">
        Refused: the component did not send it (status <code>suppressed</code>).
      </p>
    );
  }
  const { suppression } = status;
  return (
    <>
      <p>
        Sent to <code>{status.to}</code>
      </p>
      <Timeline steps={timeline(status.status, status.events)} />
      {suppression && (
        <div className="suppression">
          <p>
            <code>{status.to}</code> is now suppressed (
            {suppression.reason === "bounce" ? "hard bounce" : "complaint"}) at{" "}
            {time(suppression.at)}
          </p>
          {onSendAgain && (
            <button
              type="button"
              disabled={pending}
              onClick={() => onSendAgain(status.outcome)}
            >
              Send again
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Sends to Resend's test address for the chosen outcome and follows the message. */
export function SendPanel({ visitor }: { visitor: string }) {
  const send = useMutation(api.demo.send);
  const [outcome, setOutcome] = useState<Outcome>("delivered");
  const [pending, setPending] = useState(false);
  const [first, setFirst] = useState<string | null>(null);
  const [again, setAgain] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [againError, setAgainError] = useState<string | null>(null);

  const run = async (
    chosen: Outcome,
    onSent: (id: string) => void,
    onError: (message: string) => void,
  ) => {
    setPending(true);
    try {
      onSent(await send({ outcome: chosen, visitor }));
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  const sendFirst = () => {
    setError(null);
    setAgainError(null);
    setAgain(null);
    void run(
      outcome,
      (id) => setFirst(id),
      (message) => {
        setFirst(null);
        setError(message);
      },
    );
  };

  const sendAgain = (chosen: Outcome) => {
    setAgainError(null);
    void run(chosen, setAgain, setAgainError);
  };

  return (
    <div className="panel">
      <h2>Send an email and watch it change status</h2>
      <p>
        Pick what should happen to it. The demo sends to Resend&apos;s test
        address for that outcome, here{" "}
        <code>{addressFor(outcome, visitor)}</code>, never to an address you
        type. A hard bounce or a complaint suppresses the address, and the
        component refuses the next send to it.
      </p>
      <form
        className="send"
        onSubmit={(e) => {
          e.preventDefault();
          sendFirst();
        }}
      >
        <fieldset>
          <legend>Outcome</legend>
          {OUTCOMES.map((name) => (
            <label key={name}>
              <input
                type="radio"
                name="outcome"
                value={name}
                checked={outcome === name}
                onChange={() => setOutcome(name)}
              />
              {LABELS[name]}
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={pending}>
          Send
        </button>
      </form>
      <div aria-live="polite">
        {error && <p className="error">{error}</p>}
        {first && (
          <MessageStatus
            key={first}
            messageId={first}
            onSendAgain={sendAgain}
            pending={pending}
          />
        )}
        {againError && <p className="error">{againError}</p>}
        {again && (
          <MessageStatus key={again} messageId={again} pending={pending} />
        )}
      </div>
    </div>
  );
}
