import { Hono } from "hono";
import { corsMiddleware, rateLimitMiddleware, errorHandler } from "./middleware/common";
import store from "./routes/store";
import price from "./routes/price";

const app = new Hono();

app.use("*", corsMiddleware);
app.use("*", rateLimitMiddleware);
app.onError(errorHandler);

app.get("/", (c) =>
  c.json({
    name: "ShopIntel API",
    version: "1.0.0",
    description:
      "Shopify Competitor Intelligence API. Analyze any Shopify store's products, prices, and inventory. Compare competitors, track price changes, get alerts.",
    endpoints: {
      "/store/analyze": "POST - Full store analysis (products, prices, categories, vendors)",
      "/store/products": "POST - List all products with pricing and variants",
      "/store/compare": "POST - Compare two Shopify stores side-by-side",
      "/store/search": "POST - Search products by keyword in any store",
      "/store/detect": "GET - Detect if a URL is a Shopify store",
      "/price/changes": "POST - Diff two product snapshots for price changes",
      "/price/alerts": "POST - Flag products breaching price thresholds",
    },
    documentation: "https://rapidapi.com/hermenyjunior7-default/api/shopintel-api",
  }),
);

app.get("/health", (c) => c.json({ status: "ok", timestamp: new Date().toISOString() }));

app.route("/store", store);
app.route("/price", price);

app.notFound((c) =>
  c.json(
    {
      success: false,
      error: { code: "NOT_FOUND", message: "Endpoint not found. Visit / for available endpoints." },
      timestamp: new Date().toISOString(),
    },
    404,
  ),
);

export default app;
