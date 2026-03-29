/**
 * Shopify public /products.json client.
 * Fetches product data from any Shopify store via their public endpoint.
 */

export interface ShopifyProduct {
  id: number;
  title: string;
  handle: string;
  body_html: string | null;
  vendor: string;
  product_type: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  tags: string | string[];
  variants: ShopifyVariant[];
  images: ShopifyImage[];
}

export interface ShopifyVariant {
  id: number;
  title: string;
  price: string;
  compare_at_price: string | null;
  sku: string | null;
  available: boolean;
  option1: string | null;
  option2: string | null;
  option3: string | null;
}

export interface ShopifyImage {
  id: number;
  src: string;
  width: number;
  height: number;
}

export interface FetchResult {
  products: ShopifyProduct[];
  storeUrl: string;
  totalFetched: number;
  pagesFetched: number;
  isShopify: boolean;
}

export class ShopifyClientError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "ShopifyClientError";
    this.statusCode = statusCode;
  }
}

const MAX_PAGES = 20;
const PER_PAGE = 250;
const FETCH_TIMEOUT_MS = 8000;

export async function fetchStoreProducts(
  storeUrl: string,
  maxProducts = 5000,
): Promise<FetchResult> {
  const products: ShopifyProduct[] = [];
  const maxPages = Math.min(MAX_PAGES, Math.ceil(maxProducts / PER_PAGE));

  for (let page = 1; page <= maxPages; page++) {
    const url = `${storeUrl}/products.json?limit=${PER_PAGE}&page=${page}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let resp: Response;
    try {
      resp = await fetch(url, {
        headers: {
          "User-Agent": "ShopIntel/1.0 (+https://shopintel.dev)",
          Accept: "application/json",
        },
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new ShopifyClientError("Store request timed out", 504);
      }
      throw new ShopifyClientError(`Failed to reach store: ${(err as Error).message}`, 502);
    } finally {
      clearTimeout(timer);
    }

    if (resp.status === 404 || resp.status === 403) {
      if (page === 1) {
        return { products: [], storeUrl, totalFetched: 0, pagesFetched: 0, isShopify: false };
      }
      break;
    }

    if (!resp.ok) {
      throw new ShopifyClientError(`Store returned HTTP ${resp.status}`, resp.status);
    }

    let data: { products?: ShopifyProduct[] };
    try {
      data = (await resp.json()) as { products?: ShopifyProduct[] };
    } catch {
      if (page === 1) {
        return { products: [], storeUrl, totalFetched: 0, pagesFetched: 0, isShopify: false };
      }
      break;
    }

    if (!Array.isArray(data.products)) {
      if (page === 1) {
        return { products: [], storeUrl, totalFetched: 0, pagesFetched: 0, isShopify: false };
      }
      break;
    }

    products.push(...data.products);

    if (data.products.length < PER_PAGE) break;
    if (products.length >= maxProducts) break;
  }

  return {
    products: products.slice(0, maxProducts),
    storeUrl,
    totalFetched: products.length,
    pagesFetched: Math.ceil(products.length / PER_PAGE) || 1,
    isShopify: true,
  };
}

export async function detectShopify(url: string): Promise<{
  isShopify: boolean;
  evidence: string[];
  storeUrl: string;
}> {
  const evidence: string[] = [];
  const storeUrl = url.replace(/\/+$/, "");

  try {
    const resp = await fetch(`${storeUrl}/products.json?limit=1`, {
      headers: { "User-Agent": "ShopIntel/1.0", Accept: "application/json" },
      redirect: "follow",
    });

    if (resp.ok) {
      const data = (await resp.json()) as { products?: unknown[] };
      if (Array.isArray(data.products)) {
        evidence.push("/products.json endpoint exists and returns valid product array");
      }
    }

    const shopId = resp.headers.get("x-shopid") || resp.headers.get("x-shop-id");
    if (shopId) {
      evidence.push(`X-ShopId header present: ${shopId}`);
    }
  } catch {
    // endpoint not reachable
  }

  if (evidence.length === 0) {
    try {
      const htmlResp = await fetch(storeUrl, {
        headers: { "User-Agent": "ShopIntel/1.0", Accept: "text/html" },
        redirect: "follow",
      });
      const html = await htmlResp.text();

      if (html.includes("cdn.shopify.com")) {
        evidence.push("References cdn.shopify.com in HTML");
      }
      if (html.includes("Shopify.theme")) {
        evidence.push("Contains Shopify.theme JavaScript object");
      }
      if (html.includes("myshopify.com")) {
        evidence.push("References myshopify.com domain");
      }
    } catch {
      // site not reachable
    }
  }

  return { isShopify: evidence.length > 0, evidence, storeUrl };
}

/** Compact product representation for API responses */
export interface ProductSummary {
  id: number;
  title: string;
  handle: string;
  vendor: string;
  type: string;
  tags: string[];
  url: string;
  price: { min: number; max: number; currency: string };
  compareAtPrice: { min: number | null; max: number | null } | null;
  variants: number;
  availableVariants: number;
  images: number;
  createdAt: string;
  updatedAt: string;
}

export function summarizeProduct(p: ShopifyProduct, storeUrl: string): ProductSummary {
  const prices = p.variants.map((v) => parseFloat(v.price)).filter((n) => !isNaN(n));
  const comparePrices = p.variants
    .map((v) => (v.compare_at_price ? parseFloat(v.compare_at_price) : null))
    .filter((n): n is number => n !== null && !isNaN(n));

  return {
    id: p.id,
    title: p.title,
    handle: p.handle,
    vendor: p.vendor,
    type: p.product_type,
    tags: Array.isArray(p.tags) ? p.tags : typeof p.tags === "string" ? p.tags.split(", ").filter(Boolean) : [],
    url: `${storeUrl}/products/${p.handle}`,
    price: {
      min: prices.length > 0 ? Math.min(...prices) : 0,
      max: prices.length > 0 ? Math.max(...prices) : 0,
      currency: "USD",
    },
    compareAtPrice:
      comparePrices.length > 0
        ? { min: Math.min(...comparePrices), max: Math.max(...comparePrices) }
        : null,
    variants: p.variants.length,
    availableVariants: p.variants.filter((v) => v.available).length,
    images: p.images.length,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}
