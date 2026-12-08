import { handle } from "hono/vercel";
import { app } from "../server/app.js";

export const config = { runtime: "nodejs" };

const handler = handle(app);

// Vercel Node runtime: a default export is treated as (req, res) and a returned
// Response is ignored (requests hang until timeout). Named HTTP method exports
// take Fetch-style Request -> Response handlers.
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export const HEAD = handler;
