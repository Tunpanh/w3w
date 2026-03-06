# what3words Address Field – Shopify App

A Shopify app that adds an optional **what3words address** field to checkout, allowing customers to pinpoint their exact delivery location using a precise three-word address (e.g. `///filled.count.soap`). Captured addresses are stored against each order and visible in the Shopify Admin.

---

## Features

- **Checkout UI Extension** – Preact + Polaris web components, full ARIA combobox/listbox accessibility (keyboard nav, focus management, screen reader announcements)
- **Country-clipped autosuggest** – Suggestions filtered to the customer's shipping country via the what3words AutoSuggest API
- **Secure backend proxy** – API key never sent to the browser; checkout session token used for authentication
- **Cart metafield persistence** – Selected address saved to `$app / what3words_address` on the cart, which flows to the order automatically
- **Admin Settings page** – Merchants enter and validate their what3words API key
- **Admin Order view** – Captured address displayed per order with a link to the what3words map
- **Webhook handler** – `orders/create` stores the address with idempotent upsert

---

## Prerequisites

- Node.js 20 or 22 LTS
- [Shopify CLI](https://shopify.dev/docs/apps/tools/cli/installation) (`npm install -g @shopify/cli`)
- A [Shopify Partner account](https://partners.shopify.com) with a dev store
- A [what3words API key](https://accounts.what3words.com/select-plan) (free plan is sufficient)

---

## Setup

### 1. Clone and install dependencies

```bash
git clone <your-repo-url>
cd what3words-address-field
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in:

```env
SHOPIFY_API_KEY=<your_shopify_client_id>
SHOPIFY_API_SECRET=<your_shopify_client_secret>
W3W_API_KEY=<your_what3words_api_key>
```

> Get Shopify credentials from the [Partner Dashboard](https://partners.shopify.com) → Apps → your app → Settings.  
> Get your what3words key from [accounts.what3words.com/overview](https://accounts.what3words.com/overview).

### 3. Initialise the database

```bash
npm run setup
```

This runs `prisma generate` and `prisma migrate deploy`.

---

## Running Locally

```bash
npm run dev
```

Shopify CLI will:
1. Ask you to select your dev store and app (first run only)
2. Create a Cloudflare tunnel and update your app URL automatically
3. Start the React Router server

Then:
- Open the app in your dev store Admin to configure your what3words API key
- Add the **what3words Address Field** block to your checkout via **Online Store → Checkout → Customize**

---

## Running Tests

### Unit tests

```bash
npm test
```

Runs Vitest on `tests/unit/` — covers the autosuggest proxy endpoint and the webhook handler.

### E2E test

```bash
npm run test:e2e
```

Runs Playwright against your dev store. Set the following environment variables before running:

```env
SHOPIFY_APP_URL=https://your-tunnel.trycloudflare.com
SHOPIFY_STORE_URL=https://your-dev-store.myshopify.com
```

> **Note**: The E2E test requires a running dev server (`npm run dev`) and a product in the dev store catalogue.

---

## Project Structure

```
.
├── app/
│   ├── lib/
│   │   └── w3w.server.js          # what3words API client factory (server-only)
│   ├── routes/
│   │   ├── app._index.jsx          # Admin home page
│   │   ├── app.settings.jsx        # Admin Settings (API key)
│   │   ├── app.orders.$id.jsx      # Admin Order detail (w3w address display)
│   │   ├── api.w3w.autosuggest.jsx # Autosuggest proxy (checkout → backend)
│   │   ├── api.settings.jsx        # Settings API (GET/POST)
│   │   └── webhooks.orders.create.jsx  # orders/create webhook handler
│   └── shopify.server.js
├── extensions/
│   └── checkout-w3w/
│       ├── shopify.extension.toml
│       └── src/Extension.tsx       # Checkout UI extension (Preact)
├── prisma/
│   └── schema.prisma               # Session, ShopSettings, W3wOrderAddress
├── tests/
│   ├── unit/
│   │   ├── autosuggest.test.ts
│   │   └── webhook.test.ts
│   └── e2e/
│       └── checkout.spec.ts
├── .env.example
├── AI_LOG.md
└── README.md
```

---

## Assumptions and Trade-offs

| Topic | Decision |
|---|---|
| **Checkout block target** | `purchase.checkout.block.render` — requires **Shopify Plus** or a store with checkout customization. Documented here as a hard requirement. |
| **Cart metafields vs attributes** | Using cart metafields (`$app/what3words_address`). Checkout attributes are deprecated and limited to 140 chars. |
| **No prebuilt w3w component** | Custom combobox implemented from first principles per the brief, instead of the prebuilt `<what3words-autosuggest>` web component. |
| **API key storage** | Stored per-shop in SQLite via Prisma. In production, migrate to PostgreSQL and consider encrypting the key at rest. |
| **Country clipping** | Reads `shippingAddress.countryCode` from the checkout API. If no shipping address is set yet, `clip_to_country` is omitted and global suggestions are shown. |
| **Session token auth** | Every autosuggest request is authenticated via a Shopify checkout session token. |
| **Webhook idempotency** | Uses `upsert` on `(shop, orderId)` unique constraint — safe to replay without duplicate rows. |

### Future improvements

- Encrypt the what3words API key at rest
- Add coordinate lookup (`convert-to-coordinates`) when the merchant has a paid plan
- Multi-language support for the checkout field label
- Admin order list view showing all orders with w3w addresses at a glance
- Rate-limit the autosuggest proxy to prevent abuse

---

## Links

- [what3words developer docs](https://developer.what3words.com)
- [Shopify Checkout UI Extensions](https://shopify.dev/docs/api/checkout-ui-extensions)
- [Shopify App Bridge](https://shopify.dev/docs/api/app-bridge)
- [Polaris web components](https://shopify.dev/docs/api/app-home/using-polaris-components)
