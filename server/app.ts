import { Hono } from "hono";
import { cors } from "hono/cors";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "./router.js";
import { createContext } from "./trpc.js";
import { paymentWebhookRoutes } from "./routers/paymentWebhook.js";
import { whatsappRoutes } from "./routes/whatsapp.js";
import { cronRoutes } from "./routes/cron.js";
import { trackRoutes } from "./routes/track.js";

export const app = new Hono().basePath("/api");
const DEFAULT_ALLOWED_ORIGINS = ["https://www.peza.africa", "https://peza.africa", "https://shop.peza.africa"];
const envOrigins = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
const allowedOrigins = new Set([...DEFAULT_ALLOWED_ORIGINS, ...envOrigins]);
app.use("/*", cors({ origin: (origin) => { if (!origin) return undefined; if (allowedOrigins.has(origin) || /^https:\/\/peza-africa-.*\.vercel\.app$/.test(origin)) return origin; return undefined; } }));
app.route("/webhooks", paymentWebhookRoutes);
app.route("/whatsapp", whatsappRoutes);
app.route("/cron", cronRoutes);
app.route("/t", trackRoutes);

app.all("/trpc/*", (c) => fetchRequestHandler({ endpoint: "/api/trpc", req: c.req.raw, router: appRouter, createContext: () => createContext(c.req.raw), onError: ({ path, error }) => {
  if (error.code !== "INTERNAL_SERVER_ERROR") return;
  // Drizzle wraps the driver error; log only its code and message, never query params.
  const root = (error.cause?.cause ?? error.cause) as { code?: string; message?: string } | undefined;
  console.error(`[trpc] ${path}: ${root?.code ?? ""} ${root?.message ?? "unknown error"}`);
} }));
app.get("/health", (c) => c.json({ ok: true }));
