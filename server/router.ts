import { router } from "./trpc.js";
import { authRouter } from "./routers/auth.js";
import { categoryRouter } from "./routers/category.js";
import { productRouter } from "./routers/product.js";
import { orderRouter } from "./routers/order.js";
import { walletRouter } from "./routers/wallet.js";
import { supplierRouter } from "./routers/supplier.js";
import { marketRouter } from "./routers/market.js";
import { chatRouter } from "./routers/chat.js";
import { notificationRouter } from "./routers/notification.js";
import { vendorRouter } from "./routers/vendor.js";
import { chilimbaRouter } from "./routers/chilimba.js";
import { riderRouter } from "./routers/rider.js";
import { importerRouter } from "./routers/importer.js";
import { adminRouter } from "./routers/admin.js";
import { storiesRouter } from "./routers/stories.js";
import { attributionRouter } from "./routers/attribution.js";
import { seoRouter } from "./routers/seo.js";
import { opportunitiesRouter } from "./routers/opportunities.js";
import { employerRouter } from "./routers/employer.js";
import { oppAdminRouter } from "./routers/oppAdmin.js";
import { assistantRouter } from "./routers/assistant.js";
import { tradeRouter } from "./routers/trade.js";

export const appRouter = router({
  auth: authRouter,
  category: categoryRouter,
  product: productRouter,
  order: orderRouter,
  wallet: walletRouter,
  supplier: supplierRouter,
  market: marketRouter,
  chat: chatRouter,
  notification: notificationRouter,
  vendor: vendorRouter,
  chilimba: chilimbaRouter,
  rider: riderRouter,
  importer: importerRouter,
  admin: adminRouter,
  stories: storiesRouter,
  attribution: attributionRouter,
  seo: seoRouter,
  opps: opportunitiesRouter,
  employer: employerRouter,
  oppAdmin: oppAdminRouter,
  assistant: assistantRouter,
  trade: tradeRouter,
});

export type AppRouter = typeof appRouter;
