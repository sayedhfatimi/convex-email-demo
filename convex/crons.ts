import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "purge demo data older than 24 hours",
  { hourUTC: 3, minuteUTC: 0 },
  internal.retention.run,
);

export default crons;
