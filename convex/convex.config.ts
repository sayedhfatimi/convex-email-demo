import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import email from "@sayedhfatimi/convex-email/convex.config.js";
import { defineApp } from "convex/server";

const app = defineApp();
app.use(email);
app.use(rateLimiter);

export default app;
