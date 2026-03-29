import { Hono } from "hono";
import { ok } from "../utils/response";
import { requireString, optionalInt } from "../utils/validation";

const price = new Hono();

/**
 * Compare two product snapshots and return changes.
 * Clients send two JSON arrays of products (before/after) and get a diff.
 */
price.post("/changes", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const beforeRaw = requireString(body.before, "before");
  const afterRaw = requireString(body.after, "after");

  let before: SnapshotItem[];
  let after: SnapshotItem[];
  try {
    before = JSON.parse(beforeRaw) as SnapshotItem[];
    after = JSON.parse(afterRaw) as SnapshotItem[];
  } catch {
    return ok(c, { error: "before and after must be valid JSON arrays" });
  }

  if (!Array.isArray(before) || !Array.isArray(after)) {
    return ok(c, { error: "before and after must be arrays" });
  }

  const beforeMap = new Map(before.map((p) => [normalizeKey(p), p]));
  const afterMap = new Map(after.map((p) => [normalizeKey(p), p]));

  const priceChanges: PriceChange[] = [];
  const newProducts: SnapshotItem[] = [];
  const removedProducts: SnapshotItem[] = [];

  for (const [key, aProd] of afterMap) {
    const bProd = beforeMap.get(key);
    if (!bProd) {
      newProducts.push(aProd);
    } else {
      const oldPrice = parseFloat(String(bProd.price)) || 0;
      const newPrice = parseFloat(String(aProd.price)) || 0;
      if (oldPrice !== newPrice) {
        priceChanges.push({
          title: aProd.title || key,
          oldPrice,
          newPrice,
          diff: Math.round((newPrice - oldPrice) * 100) / 100,
          diffPercent:
            oldPrice > 0
              ? Math.round(((newPrice - oldPrice) / oldPrice) * 1000) / 10
              : 0,
          direction: newPrice > oldPrice ? "increase" : "decrease",
        });
      }
    }
  }

  for (const [key, bProd] of beforeMap) {
    if (!afterMap.has(key)) {
      removedProducts.push(bProd);
    }
  }

  priceChanges.sort((a, b) => Math.abs(b.diffPercent) - Math.abs(a.diffPercent));

  return ok(c, {
    totalBefore: before.length,
    totalAfter: after.length,
    priceChanges: priceChanges.length,
    newProducts: newProducts.length,
    removedProducts: removedProducts.length,
    changes: priceChanges,
    added: newProducts.map((p) => ({ title: p.title, price: p.price })),
    removed: removedProducts.map((p) => ({ title: p.title, price: p.price })),
  });
});

/**
 * Flag products that breach price thresholds.
 * Clients send product data + threshold rules, get alerts.
 */
price.post("/alerts", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const productsRaw = requireString(body.products, "products");
  const maxPrice = optionalInt(body.max_price, "max_price", 0, 1_000_000, 0);
  const minPrice = optionalInt(body.min_price, "min_price", 0, 1_000_000, 0);
  const changeThreshold = optionalInt(body.change_threshold_percent, "change_threshold_percent", 1, 100, 10);

  let products: SnapshotItem[];
  try {
    products = JSON.parse(productsRaw) as SnapshotItem[];
  } catch {
    return ok(c, { error: "products must be a valid JSON array" });
  }

  const alerts: Alert[] = [];

  for (const p of products) {
    const priceVal = parseFloat(String(p.price)) || 0;

    if (maxPrice > 0 && priceVal > maxPrice) {
      alerts.push({
        title: p.title || "Unknown",
        price: priceVal,
        rule: "max_price",
        message: `Price $${priceVal} exceeds maximum threshold $${maxPrice}`,
      });
    }

    if (minPrice > 0 && priceVal < minPrice && priceVal > 0) {
      alerts.push({
        title: p.title || "Unknown",
        price: priceVal,
        rule: "min_price",
        message: `Price $${priceVal} is below minimum threshold $${minPrice}`,
      });
    }

    if (p.compare_at_price) {
      const comparePrice = parseFloat(String(p.compare_at_price)) || 0;
      if (comparePrice > 0) {
        const dropPercent = ((comparePrice - priceVal) / comparePrice) * 100;
        if (dropPercent >= changeThreshold) {
          alerts.push({
            title: p.title || "Unknown",
            price: priceVal,
            rule: "discount_threshold",
            message: `${Math.round(dropPercent)}% discount (was $${comparePrice}, now $${priceVal})`,
          });
        }
      }
    }
  }

  return ok(c, {
    productsAnalyzed: products.length,
    alertsTriggered: alerts.length,
    alerts,
    rules: { maxPrice, minPrice, changeThreshold },
  });
});

price.get("/", (c) =>
  ok(c, {
    description: "Price Intelligence",
    endpoints: [
      "POST /price/changes - Diff two product snapshots",
      "POST /price/alerts - Flag price threshold breaches",
    ],
  }),
);

interface SnapshotItem {
  title?: string;
  handle?: string;
  id?: number;
  price?: number | string;
  compare_at_price?: number | string;
}

interface PriceChange {
  title: string;
  oldPrice: number;
  newPrice: number;
  diff: number;
  diffPercent: number;
  direction: "increase" | "decrease";
}

interface Alert {
  title: string;
  price: number;
  rule: string;
  message: string;
}

function normalizeKey(p: SnapshotItem): string {
  return (p.handle || p.title || String(p.id || Math.random())).toLowerCase().trim();
}

export default price;
