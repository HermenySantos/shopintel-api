# ShopIntel API

**Shopify Competitor Intelligence API** — Analyze any Shopify store's products, prices, and inventory. Compare competitors, track price changes, and get alerts.

## Live API

**Base URL:** `https://shopintel-api.hermenyjunior7.workers.dev`

**RapidAPI:** [Subscribe here](https://rapidapi.com/hermenyjunior7-default/api/shopintel-api)

## Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/store/analyze` | Full store analysis (products, prices, categories, vendors) |
| POST | `/store/products` | List all products with pricing and variants |
| POST | `/store/compare` | Compare two Shopify stores side-by-side |
| POST | `/store/search` | Search products by keyword in any store |
| GET | `/store/detect?url=` | Detect if a URL is a Shopify store |
| POST | `/price/changes` | Diff two product snapshots for price changes |
| POST | `/price/alerts` | Flag products breaching price thresholds |

## Quick Examples

### Analyze a store

```bash
curl -X POST https://shopintel-api.hermenyjunior7.workers.dev/store/analyze \
  -H "Content-Type: application/json" \
  -d '{"url": "https://allbirds.com"}'
```

### Search products

```bash
curl -X POST https://shopintel-api.hermenyjunior7.workers.dev/store/search \
  -H "Content-Type: application/json" \
  -d '{"url": "https://allbirds.com", "query": "wool", "limit": 10}'
```

### Compare two stores

```bash
curl -X POST https://shopintel-api.hermenyjunior7.workers.dev/store/compare \
  -H "Content-Type: application/json" \
  -d '{"store_a": "https://allbirds.com", "store_b": "https://kotn.com"}'
```

### Detect if a site is Shopify

```bash
curl "https://shopintel-api.hermenyjunior7.workers.dev/store/detect?url=https://allbirds.com"
```

## How It Works

ShopIntel leverages Shopify's public `/products.json` endpoint — a documented, intentionally-exposed API available on every Shopify store. No API keys or authentication needed for target stores.

- **No proxies required** — Shopify doesn't block these requests
- **Structured JSON** — No HTML scraping needed
- **Stable** — This endpoint has worked the same way for years
- **Fast** — Powered by Cloudflare Workers at the edge

## Tech Stack

- **Runtime:** Cloudflare Workers (serverless, globally distributed)
- **Framework:** Hono (ultrafast web framework)
- **Language:** TypeScript (strict mode)
- **Testing:** Vitest (17 tests, 100% endpoint coverage)

## Development

```bash
npm install
npm run dev          # local dev server on port 8787
npm test             # run test suite
npm run typecheck    # TypeScript check
npm run deploy       # deploy to Cloudflare Workers
```

## Pricing (via RapidAPI)

| Plan | Price | Requests/day |
|------|-------|-------------|
| Free | $0 | 25 |
| Basic | $9/mo | 200 |
| Pro | $29/mo | 2,000 |
| Enterprise | $79/mo | 10,000 |

## License

MIT
