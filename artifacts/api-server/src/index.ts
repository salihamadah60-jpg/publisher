import app from "./app";
import { logger } from "./lib/logger";

process.on("unhandledRejection", (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  if (
    msg.includes("TIMEOUT") ||
    msg.includes("socket hang up") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("NetworkError") ||
    msg.includes("CONNECTION_NOT_INITED") ||
    msg.includes("AUTH_KEY") ||
    msg.includes("RPCError")
  ) {
    logger.warn({ msg }, "Suppressed GramJS background error (non-fatal)");
    return;
  }
  logger.error({ reason }, "Unhandled promise rejection");
});

process.on("uncaughtException", (err) => {
  const msg = err.message ?? "";
  if (
    msg.includes("TIMEOUT") ||
    msg.includes("socket hang up") ||
    msg.includes("ECONNRESET") ||
    msg.includes("CONNECTION_NOT_INITED")
  ) {
    logger.warn({ msg }, "Suppressed GramJS uncaught exception (non-fatal)");
    return;
  }
  logger.error({ err }, "Uncaught exception — process exiting");
  process.exit(1);
});

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  // Start AI key auto-renewal checker (runs every 30 min in background)
  import("./lib/ai-provider.js").then(({ startDailyKeyRenewalChecker }) => {
    startDailyKeyRenewalChecker();
  }).catch(() => {});

  const mongoUrl = process.env.MONGODB_URI || process.env.MONGODB_URL;
  if (mongoUrl) {
    import("./lib/store.js").then(({ syncFromMongoDB }) => {
      syncFromMongoDB().catch((e) =>
        logger.warn({ err: e }, "MongoDB startup sync failed — using JSON store")
      );
    });
  }
});
