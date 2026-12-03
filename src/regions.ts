import demoSource from "../convex/demo.ts?raw";
import emailSource from "../convex/email.ts?raw";
import httpSource from "../convex/http.ts?raw";
import inboundSource from "../convex/inbound.ts?raw";
import retentionSource from "../convex/retention.ts?raw";

export type Region = { file: string; source: string; region: string };

/** The code the page shows: excerpts of the real files the deployment runs. */
export const REGIONS: Region[] = [
  { file: "convex/http.ts", source: httpSource, region: "webhook" },
  { file: "convex/inbound.ts", source: inboundSource, region: "inbound" },
  { file: "convex/retention.ts", source: retentionSource, region: "retention" },
  { file: "convex/email.ts", source: emailSource, region: "mount" },
  { file: "convex/demo.ts", source: demoSource, region: "send" },
  { file: "convex/demo.ts", source: demoSource, region: "status" },
];

/** The entries for the named regions, in the order given. */
export const regionsNamed = (...names: string[]): Region[] =>
  names.map((name) => {
    const found = REGIONS.find((r) => r.region === name);
    if (!found) throw new Error(`region ${name} not found`);
    return found;
  });
