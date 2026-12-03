import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

const DAY = 24 * 60 * MINUTE;

/** Every daily window starts at 0, so it resets at 00:00 UTC. */
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  sendBurst: { kind: "token bucket", rate: 1, period: 2000, capacity: 1 },
  sendDaily: { kind: "fixed window", rate: 300, period: DAY, start: 0 },
  visitorDaily: { kind: "fixed window", rate: 20, period: DAY, start: 0 },
  inboundDaily: { kind: "fixed window", rate: 200, period: DAY, start: 0 },
});
