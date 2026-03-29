import { describe, it, expect, vi, beforeEach } from "vitest";
import app from "../src/index";

function req(path: string, init?: RequestInit): Request {
  return new Request(`http://localhost${path}`, init);
}

function jsonPost(path: string, body: Record<string, unknown>): Request {
  return req(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const MOCK_PRODUCTS = [
  {
    id: 1,
    title: "Test Widget",
    handle: "test-widget",
    body_html: "<p>A widget</p>",
    vendor: "TestVendor",
    product_type: "Gadgets",
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-06-01T00:00:00Z",
    published_at: "2025-01-01T00:00:00Z",
    tags: "cool, gadget",
    variants: [
      {
        id: 100,
        title: "Default",
        price: "29.99",
        compare_at_price: "39.99",
        sku: "TW-001",
        available: true,
        option1: null,
        option2: null,
        option3: null,
      },
    ],
    images: [{ id: 200, src: "https://cdn.shopify.com/img.jpg", width: 800, height: 800 }],
  },
  {
    id: 2,
    title: "Premium Widget",
    handle: "premium-widget",
    body_html: null,
    vendor: "TestVendor",
    product_type: "Gadgets",
    created_at: "2025-02-01T00:00:00Z",
    updated_at: "2025-07-01T00:00:00Z",
    published_at: "2025-02-01T00:00:00Z",
    tags: "premium, gadget",
    variants: [
      {
        id: 101,
        title: "Small",
        price: "49.99",
        compare_at_price: null,
        sku: "PW-S",
        available: true,
        option1: "Small",
        option2: null,
        option3: null,
      },
      {
        id: 102,
        title: "Large",
        price: "79.99",
        compare_at_price: "99.99",
        sku: "PW-L",
        available: false,
        option1: "Large",
        option2: null,
        option3: null,
      },
    ],
    images: [],
  },
];

function makeFetchMock(storeProducts = MOCK_PRODUCTS): typeof globalThis.fetch {
  return vi.fn(async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes("/products.json")) {
      return new Response(JSON.stringify({ products: storeProducts }), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ShopId": "12345" },
      });
    }

    return new Response("Not found", { status: 404 });
  }) as unknown as typeof globalThis.fetch;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("Root endpoints", () => {
  it("GET / returns API info", async () => {
    const res = await app.request(req("/"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.name).toBe("ShopIntel API");
    expect(data.endpoints).toBeDefined();
  });

  it("GET /health returns ok", async () => {
    const res = await app.request(req("/health"));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { status: string };
    expect(data.status).toBe("ok");
  });

  it("GET /nonexistent returns 404", async () => {
    const res = await app.request(req("/nonexistent"));
    expect(res.status).toBe(404);
    const data = (await res.json()) as { success: boolean };
    expect(data.success).toBe(false);
  });
});

describe("POST /store/analyze", () => {
  it("returns store analysis", async () => {
    vi.stubGlobal("fetch", makeFetchMock());
    const res = await app.request(jsonPost("/store/analyze", { url: "https://example.myshopify.com" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(body.success).toBe(true);
    expect(body.data).toHaveProperty("summary");
    expect(body.data).toHaveProperty("vendors");
    expect(body.data).toHaveProperty("productTypes");
    const summary = body.data.summary as Record<string, unknown>;
    expect(summary.totalProducts).toBe(2);
    vi.unstubAllGlobals();
  });

  it("rejects missing url", async () => {
    const res = await app.request(jsonPost("/store/analyze", {}));
    expect(res.status).toBe(422);
  });

  it("returns 422 for non-Shopify store", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Not found", { status: 404 })) as unknown as typeof globalThis.fetch,
    );
    const res = await app.request(jsonPost("/store/analyze", { url: "https://notashop.example.com" }));
    expect(res.status).toBe(422);
    vi.unstubAllGlobals();
  });
});

describe("POST /store/products", () => {
  it("returns products list sorted by title", async () => {
    vi.stubGlobal("fetch", makeFetchMock());
    const res = await app.request(jsonPost("/store/products", { url: "https://example.myshopify.com" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { products: Array<{ title: string }> } };
    expect(body.data.products.length).toBe(2);
    expect(body.data.products[0]!.title).toBe("Premium Widget");
    vi.unstubAllGlobals();
  });

  it("respects limit parameter", async () => {
    vi.stubGlobal("fetch", makeFetchMock());
    const res = await app.request(
      jsonPost("/store/products", { url: "https://example.myshopify.com", limit: 1 }),
    );
    expect(res.status).toBe(200);
    vi.unstubAllGlobals();
  });
});

describe("POST /store/compare", () => {
  it("compares two stores", async () => {
    vi.stubGlobal("fetch", makeFetchMock());
    const res = await app.request(
      jsonPost("/store/compare", {
        store_a: "https://store-a.myshopify.com",
        store_b: "https://store-b.myshopify.com",
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { storeA: unknown; storeB: unknown; overlappingProducts: number } };
    expect(body.data).toHaveProperty("storeA");
    expect(body.data).toHaveProperty("storeB");
    expect(body.data).toHaveProperty("overlappingProducts");
    expect(body.data.overlappingProducts).toBe(2);
    vi.unstubAllGlobals();
  });

  it("rejects missing store_b", async () => {
    const res = await app.request(
      jsonPost("/store/compare", { store_a: "https://store-a.myshopify.com" }),
    );
    expect(res.status).toBe(422);
  });
});

describe("POST /store/search", () => {
  it("searches products by keyword", async () => {
    vi.stubGlobal("fetch", makeFetchMock());
    const res = await app.request(
      jsonPost("/store/search", { url: "https://example.myshopify.com", query: "premium" }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { products: Array<{ title: string }> } };
    expect(body.data.products.length).toBe(1);
    expect(body.data.products[0]!.title).toBe("Premium Widget");
    vi.unstubAllGlobals();
  });

  it("returns empty for no matches", async () => {
    vi.stubGlobal("fetch", makeFetchMock());
    const res = await app.request(
      jsonPost("/store/search", { url: "https://example.myshopify.com", query: "zzzznonexistent" }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { total: number } };
    expect(body.data.total).toBe(0);
    vi.unstubAllGlobals();
  });
});

describe("GET /store/detect", () => {
  it("detects Shopify store", async () => {
    vi.stubGlobal("fetch", makeFetchMock());
    const res = await app.request(req("/store/detect?url=https://example.myshopify.com"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { isShopify: boolean; evidence: string[] } };
    expect(body.data.isShopify).toBe(true);
    expect(body.data.evidence.length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("rejects missing url param", async () => {
    const res = await app.request(req("/store/detect"));
    expect(res.status).toBe(422);
  });
});

describe("POST /price/changes", () => {
  it("detects price changes between snapshots", async () => {
    const before = [
      { title: "Widget A", handle: "widget-a", price: 29.99 },
      { title: "Widget B", handle: "widget-b", price: 49.99 },
      { title: "Widget C", handle: "widget-c", price: 19.99 },
    ];
    const after = [
      { title: "Widget A", handle: "widget-a", price: 34.99 },
      { title: "Widget B", handle: "widget-b", price: 49.99 },
      { title: "Widget D", handle: "widget-d", price: 9.99 },
    ];

    const res = await app.request(
      jsonPost("/price/changes", {
        before: JSON.stringify(before),
        after: JSON.stringify(after),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        priceChanges: number;
        newProducts: number;
        removedProducts: number;
        changes: Array<{ title: string; direction: string }>;
      };
    };
    expect(body.data.priceChanges).toBe(1);
    expect(body.data.newProducts).toBe(1);
    expect(body.data.removedProducts).toBe(1);
    expect(body.data.changes[0]!.direction).toBe("increase");
  });
});

describe("POST /price/alerts", () => {
  it("flags products exceeding max price", async () => {
    const products = [
      { title: "Cheap Thing", price: 5 },
      { title: "Expensive Thing", price: 500 },
    ];

    const res = await app.request(
      jsonPost("/price/alerts", {
        products: JSON.stringify(products),
        max_price: 100,
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { alertsTriggered: number; alerts: Array<{ rule: string }> };
    };
    expect(body.data.alertsTriggered).toBe(1);
    expect(body.data.alerts[0]!.rule).toBe("max_price");
  });

  it("flags heavily discounted products", async () => {
    const products = [{ title: "Sale Item", price: 10, compare_at_price: 50 }];

    const res = await app.request(
      jsonPost("/price/alerts", {
        products: JSON.stringify(products),
        change_threshold_percent: 50,
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { alertsTriggered: number; alerts: Array<{ rule: string }> };
    };
    expect(body.data.alertsTriggered).toBe(1);
    expect(body.data.alerts[0]!.rule).toBe("discount_threshold");
  });
});
