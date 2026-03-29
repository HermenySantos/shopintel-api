import { Hono } from "hono";
import { ok, fail } from "../utils/response";
import { requireStoreUrl, requireString, optionalInt } from "../utils/validation";
import {
  fetchStoreProducts,
  detectShopify,
  summarizeProduct,
  type ProductSummary,
} from "../lib/shopify-client";

const store = new Hono();

store.post("/analyze", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const storeUrl = requireStoreUrl(body.url, "url");

  const result = await fetchStoreProducts(storeUrl);
  if (!result.isShopify) {
    return fail(c, "NOT_SHOPIFY", "URL does not appear to be a Shopify store or /products.json is disabled", 422);
  }

  const products = result.products.map((p) => summarizeProduct(p, storeUrl));
  const allPrices = products.flatMap((p) => [p.price.min, p.price.max]).filter((n) => n > 0);

  const vendors = new Map<string, number>();
  const types = new Map<string, number>();
  const tagCounts = new Map<string, number>();

  for (const p of products) {
    vendors.set(p.vendor, (vendors.get(p.vendor) || 0) + 1);
    if (p.type) types.set(p.type, (types.get(p.type) || 0) + 1);
    for (const tag of p.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }

  const onSale = products.filter((p) => p.compareAtPrice !== null);
  const outOfStock = products.filter((p) => p.availableVariants === 0);
  const totalVariants = products.reduce((s, p) => s + p.variants, 0);
  const avgPrice = allPrices.length > 0 ? allPrices.reduce((a, b) => a + b, 0) / allPrices.length : 0;

  return ok(c, {
    store: storeUrl,
    summary: {
      totalProducts: products.length,
      totalVariants,
      averagePrice: Math.round(avgPrice * 100) / 100,
      priceRange: {
        min: allPrices.length > 0 ? Math.min(...allPrices) : 0,
        max: allPrices.length > 0 ? Math.max(...allPrices) : 0,
      },
      onSaleCount: onSale.length,
      outOfStockCount: outOfStock.length,
    },
    vendors: sortedEntries(vendors, 20),
    productTypes: sortedEntries(types, 20),
    topTags: sortedEntries(tagCounts, 30),
    pagesFetched: result.pagesFetched,
  });
});

store.post("/products", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const storeUrl = requireStoreUrl(body.url, "url");
  const limit = optionalInt(body.limit, "limit", 1, 5000, 250);
  const sortBy = (body.sort as string) || "title";
  const order = (body.order as string) === "desc" ? "desc" : "asc";

  const result = await fetchStoreProducts(storeUrl, limit);
  if (!result.isShopify) {
    return fail(c, "NOT_SHOPIFY", "URL does not appear to be a Shopify store", 422);
  }

  let products = result.products.map((p) => summarizeProduct(p, storeUrl));

  products = sortProducts(products, sortBy, order);

  return ok(c, {
    store: storeUrl,
    total: products.length,
    products,
  });
});

store.post("/compare", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const urlA = requireStoreUrl(body.store_a, "store_a");
  const urlB = requireStoreUrl(body.store_b, "store_b");

  const [resultA, resultB] = await Promise.all([
    fetchStoreProducts(urlA, 2000),
    fetchStoreProducts(urlB, 2000),
  ]);

  if (!resultA.isShopify) return fail(c, "NOT_SHOPIFY", `store_a is not a Shopify store`, 422);
  if (!resultB.isShopify) return fail(c, "NOT_SHOPIFY", `store_b is not a Shopify store`, 422);

  const productsA = resultA.products.map((p) => summarizeProduct(p, urlA));
  const productsB = resultB.products.map((p) => summarizeProduct(p, urlB));

  const pricesA = productsA.flatMap((p) => [p.price.min, p.price.max]).filter((n) => n > 0);
  const pricesB = productsB.flatMap((p) => [p.price.min, p.price.max]).filter((n) => n > 0);

  const avgA = pricesA.length > 0 ? pricesA.reduce((a, b) => a + b, 0) / pricesA.length : 0;
  const avgB = pricesB.length > 0 ? pricesB.reduce((a, b) => a + b, 0) / pricesB.length : 0;

  const titlesB = new Map(productsB.map((p) => [p.title.toLowerCase(), p]));
  const overlapping: Array<{
    title: string;
    storeA: { price: number; url: string };
    storeB: { price: number; url: string };
    priceDiff: number;
    priceDiffPercent: number;
  }> = [];

  for (const a of productsA) {
    const b = titlesB.get(a.title.toLowerCase());
    if (b) {
      const diff = b.price.min - a.price.min;
      const pct = a.price.min > 0 ? (diff / a.price.min) * 100 : 0;
      overlapping.push({
        title: a.title,
        storeA: { price: a.price.min, url: a.url },
        storeB: { price: b.price.min, url: b.url },
        priceDiff: Math.round(diff * 100) / 100,
        priceDiffPercent: Math.round(pct * 10) / 10,
      });
    }
  }

  return ok(c, {
    storeA: {
      url: urlA,
      products: productsA.length,
      avgPrice: Math.round(avgA * 100) / 100,
    },
    storeB: {
      url: urlB,
      products: productsB.length,
      avgPrice: Math.round(avgB * 100) / 100,
    },
    overlappingProducts: overlapping.length,
    priceComparison: overlapping.sort(
      (a, b) => Math.abs(b.priceDiffPercent) - Math.abs(a.priceDiffPercent),
    ),
  });
});

store.post("/search", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const storeUrl = requireStoreUrl(body.url, "url");
  const query = requireString(body.query, "query", 200).toLowerCase();
  const limit = optionalInt(body.limit, "limit", 1, 100, 25);

  const result = await fetchStoreProducts(storeUrl);
  if (!result.isShopify) {
    return fail(c, "NOT_SHOPIFY", "URL does not appear to be a Shopify store", 422);
  }

  const matches = result.products
    .filter((p) => {
      const tagsStr = Array.isArray(p.tags) ? p.tags.join(" ") : (p.tags || "");
      const text = `${p.title} ${p.vendor} ${p.product_type} ${tagsStr}`.toLowerCase();
      return text.includes(query);
    })
    .slice(0, limit)
    .map((p) => summarizeProduct(p, storeUrl));

  return ok(c, {
    store: storeUrl,
    query,
    total: matches.length,
    products: matches,
  });
});

store.get("/detect", async (c) => {
  const url = requireStoreUrl(c.req.query("url"), "url");
  const result = await detectShopify(url);
  return ok(c, result);
});

store.get("/", (c) =>
  ok(c, {
    description: "Shopify Store Intelligence",
    endpoints: [
      "POST /store/analyze - Full store analysis",
      "POST /store/products - List all products",
      "POST /store/compare - Compare two stores",
      "POST /store/search - Search products",
      "GET /store/detect?url= - Detect Shopify",
    ],
  }),
);

function sortedEntries(map: Map<string, number>, limit: number): Array<{ name: string; count: number }> {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function sortProducts(products: ProductSummary[], sortBy: string, order: string): ProductSummary[] {
  const dir = order === "desc" ? -1 : 1;
  return products.sort((a, b) => {
    switch (sortBy) {
      case "price":
        return (a.price.min - b.price.min) * dir;
      case "created":
        return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
      case "updated":
        return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir;
      default:
        return a.title.localeCompare(b.title) * dir;
    }
  });
}

export default store;
