import { type ReactNode, useState } from "react";
import { CodePanel } from "./CodePanel";
import { ReceivePanel } from "./ReceivePanel";
import { type Region, regionsNamed } from "./regions";
import { SendPanel } from "./SendPanel";
import { ThemeToggle } from "./ThemeToggle";
import { browserStorage, visitorId } from "./visitor";

const NPM = "https://www.npmjs.com/package/@sayedhfatimi/convex-email";
const COMPONENT_REPO = "https://github.com/sayedhfatimi/convex-email";
const DEMO_REPO = "https://github.com/sayedhfatimi/convex-email-demo";

/** A live panel beside the code that drives it. */
function Demo({
  id,
  children,
  code,
}: {
  id: string;
  children: ReactNode;
  code: Region[];
}) {
  return (
    <section className="demo" id={id}>
      {children}
      <div className="code-column">
        {code.map((entry) => (
          <CodePanel key={`${entry.file}#${entry.region}`} {...entry} />
        ))}
      </div>
    </section>
  );
}

export function App() {
  const [visitor] = useState(() => visitorId(browserStorage()));
  return (
    <>
      <header className="site">
        <ThemeToggle />
        <h1>
          <img
            className="on-light"
            src="/brand/convex-email.svg"
            alt="convex-email"
          />
          <img
            className="on-dark"
            src="/brand/convex-email.on-dark.svg"
            alt="convex-email"
          />
        </h1>
        <p className="tagline">Email for Convex, both ways.</p>
        <p className="lede">
          A Convex component that receives and sends email on Resend or Amazon
          SES: inbound mail lands in your database parsed, verified and
          threaded, and every message you send is tracked through to delivery,
          with bounces and complaints suppressed for you.
        </p>
        <p>Everything below is live, beside the code that drives it.</p>
        <nav>
          <a href={NPM}>npm</a>
          <a href={COMPONENT_REPO}>Component on GitHub</a>
          <a href={DEMO_REPO}>This demo&apos;s source</a>
        </nav>
      </header>
      <main>
        <Demo
          id="receive"
          code={regionsNamed("webhook", "inbound", "retention")}
        >
          <ReceivePanel />
        </Demo>
        <Demo id="send" code={regionsNamed("mount", "send", "status")}>
          <SendPanel visitor={visitor} />
        </Demo>
      </main>
      <footer className="site">
        <p>
          No cookies, no analytics. This browser keeps a random id so your test
          sends are yours, and your theme if you pick one. Demo data is deleted
          after 24 hours.
        </p>
        <a
          className="endorsement"
          href="https://valeon.blog/about/"
          aria-label="A Valeon project"
        >
          <img
            className="on-light"
            src="/brand/valeon-endorsement.svg"
            alt=""
          />
          <img
            className="on-dark"
            src="/brand/valeon-endorsement.on-dark.svg"
            alt=""
          />
        </a>
      </footer>
    </>
  );
}
