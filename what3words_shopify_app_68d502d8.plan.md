---
name: what3words Shopify App
overview: Build a Shopify app that adds an optional what3words address field to Checkout (with country-clipped autosuggest), stores the API key in Admin, and displays captured addresses in order details. Uses Preact + Polaris in checkout, React Router + App Bridge in Admin, and the what3words JavaScript API wrapper via a secure backend proxy.
todos: []
isProject: false
---

# what3words Shopify App – Implementation Plan

## Architecture Overview

```mermaid
flowchart LR
  subgraph checkout [Checkout]
    Ext[Checkout UI Extension]
    Ext -->|session token + input + country| Backend
    Backend -->|suggestions JSON| Ext
    Ext -->|applyMetafieldsChange| Cart[Cart Metafields]
  end
  subgraph backend [App Backend]
    Backend[API routes]
    Backend --> W3W[what3words API]
    Webhook[Order webhook]
    Webhook --> Backend
  end
  subgraph admin [Admin]
    Settings[Settings: API key]
    OrderView[Order: show w3w]
    Settings --> Backend
    OrderView --> AdminAPI[Admin API / metafields]
  end
  Cart -->|order created| Webhook
```



- **Checkout**: UI extension (Preact + Polaris) renders the w3w input, calls app backend for autosuggest (session-token auth), clips by shipping country, and saves selected address to **cart metafields** (recommended over deprecated attributes). Metafields flow to the order when checkout completes.
- **Backend**: Stores API key per shop, exposes an **autosuggest proxy** (so the key never hits the client), and optionally syncs/copies w3w from order to app storage if needed for Admin display.
- **Admin**: Settings page to add/update what3words API key; order detail view (embed or Order metafield) to show the captured what3words address.

---

## 1. Project Setup and Stack

- **Scaffold**: Use [Shopify CLI](https://shopify.dev/docs/api/shopify-cli/app/app-generate-extension) (`shopify app init` then `shopify app generate extension`) to create an app with a **Checkout UI extension** and an **Admin** app (e.g. Remix or React Router template with App Bridge + Polaris).
- **Language**: TypeScript where possible (extension + backend + admin).
- **Checkout extension**: Preact + Polaris web components per [Checkout UI extensions](https://shopify.dev/docs/api/checkout-ui-extensions/latest) and [Polaris web components](https://shopify.dev/docs/api/app-home/using-polaris-components). Target `**purchase.checkout.block.render`** so merchants can add the block in the Checkout editor. Use **api_version = "2026-01"**; APIs are accessed via the global `**shopify`** object (not callback parameters). Bundle size limit: **64 KB**.
- **what3words**: Use the [JavaScript API wrapper](https://developer.what3words.com/tutorial/javascript#usage-on-browser-based-environment) **only on the backend**. Do **not** use the prebuilt AutoSuggest web component; the extension will implement its own input + dropdown and call the app’s autosuggest endpoint.

**Using Shopify Dev MCP (recommended during implementation):** Add the [Shopify Dev MCP server](https://shopify.dev/docs/apps/build/devmcp) in Cursor so the AI can search Shopify docs, introspect GraphQL, and validate component code. In Cursor: Settings → MCP → add server. Config: `"command": "npx", "args": ["-y", "@shopify/dev-mcp@latest"]`. On Windows, if you see connection errors, use `"command": "cmd", "args": ["/k", "npx", "-y", "@shopify/dev-mcp@latest"]`. Use `learn_shopify_api` for Checkout UI Extensions and Polaris, then `search_docs_chunks` / `fetch_full_docs` for session token, metafields, and targets; use `validate_component_codeblocks` for the extension UI.

---

## 2. Checkout UI Extension

**Location**: Extension entry (e.g. `extensions/checkout-w3w/`) with `shopify.extension.toml` targeting `**purchase.checkout.block.render`**.

**Config**: Set `api_version = "2026-01"`. Declare the cart metafield in toml so the extension can write it: use app-owned format `namespace = "$app"` and `key = "what3words_address"` (or a custom namespace if your template uses one). Cart metafields are applied to the order after checkout; Admin will read the same namespace/key from the order.

**Capabilities**: Enable `**network_access`** for `fetch()` to the app backend.

**Behaviour and UX (match [reference app](https://apps.shopify.com/what3words-address-field) and screenshot):**

- Single optional field: label “what3words address”, placeholder e.g. `e.g. ///filled.count.soap`, support `///` prefix in display/value.
- **Country clipping**: Read shipping country from checkout API (e.g. `shopify.shippingAddress.value?.countryCode` or equivalent in your API version). When calling autosuggest, pass this as `clip_to_country` (e.g. `CA` for Canada) so only suggestions for that country are shown. If no shipping country is available yet (e.g. address step not completed), either hide the w3w field, show a short hint, or omit `clip_to_country` and show global suggestions—document the choice in README.
- **Autosuggest**: On input (debounced, e.g. 300 ms), call app backend **autosuggest** endpoint with:
  - Session token in `Authorization: Bearer <sessionToken>` (get via session token API before each request).
  - Body or query: `input` (current field value, normalized to 3 words), `clip_to_country` (from shipping address).
- **Dropdown**: Show suggestions in a listbox below the input. Each row: “/// words, City, Province/Territory” (words in darker text, place in lighter). On selection, set field value to the chosen 3wa and close the list; optionally show a clear (X) control.
- **Persistence**: On “select” (and optionally on blur if validated), call **applyMetafieldsChange** (or the Preact hook equivalent) to set the cart metafield declared in toml (e.g. `$app` / `what3words_address`, value = selected `///a.b.c`). This will be available on the order after checkout.

**Implementation details:**

- Use Polaris `**s-text-field`** (or closest checkout text input) for the main input; implement the dropdown with `**s-stack`** / `**s-box`** and list items that act as options (see Accessibility below).
- **Accessibility (WCAG 2.1 AA)**: Implement a **combobox/listbox** pattern: proper `role="combobox"` on the input, `role="listbox"` on the container, `role="option"` on each suggestion, `aria-expanded`, `aria-activedescendant`, `aria-label` on the field, keyboard (Arrow Up/Down, Enter to select, Escape to close), and focus management (trap in list when open, restore to input on close). Announce selection/errors for screen readers.
- **Performance**: Debounce autosuggest requests; avoid re-renders by keeping suggestion list in local state and only updating when API returns or input/country changes; consider aborting previous request when input changes.

**Session token**: Use the checkout session token API (e.g. `getSessionToken()` or equivalent) and send the token to the backend so the backend can validate the JWT and then call what3words.

---

## 3. Backend

**Framework**: Same as chosen app template (e.g. Remix or Express with React Router for Admin).

**Storage for API key**: Store per shop (e.g. in app DB or Shopify Admin API–managed config). Do not ship the key to the extension.

**Autosuggest proxy (e.g. `POST /api/w3w/autosuggest` or under your app’s route convention):**

- **Auth**: Validate checkout session token (e.g. `authenticate.public.checkout(request)` in Remix) and extract shop/session. Reject if invalid.
- **Input**: Read `input` (string) and `clip_to_country` (e.g. ISO 2-letter code) from JSON body or query.
- **Call what3words**: Use `@what3words/api` (JavaScript API wrapper) on the server: `autosuggest({ input, clipToCountry: [clip_to_country] })` (or equivalent wrapper method). Map response to a simple list of `{ words, nearestPlace, country }` (or similar) for the extension.
- **Response**: Return JSON array of suggestions; handle errors (e.g. invalid key, rate limit) with appropriate status codes and messages.

**Order data**: Cart metafields set in checkout become order metafields. If the Admin order view reads order metafields, no extra backend write is strictly required. Optionally, **order webhook** (see below) can copy the w3w value into app DB for easier querying or backup.

---

## 4. Webhooks and Event Handling (2–3 implementation points)

- **Subscribe**: Register **orders/create** (and optionally **orders/updated**) via Shopify Admin API when the app is installed or when saving settings.
- **Handler**: On order creation, read the order’s metafields (or attributes if you used attributes as fallback) to get the what3words address; store in app DB keyed by `order_id`/shop if needed for Admin; optionally validate/store coordinates via what3words convert-to-coordinates.
- **Retry**: Use **exponential backoff** and a small max retry count for webhook delivery; respect `X-Shopify-Shop-Domain` and verify HMAC. Idempotency: use order ID so duplicate events do not duplicate side effects.

---

## 5. Admin App

**Settings (e.g. `/app/settings` or embedded in app nav):**

- Form with a **password-style** or masked input for “what3words API key”.
- On submit: validate key (e.g. one autosuggest or convert call) then save to app storage (DB or Shopify metafield/config). Use App Bridge for navigation and Polaris components for layout and buttons.

**Order view:**

- In the order detail flow (e.g. Order resource page or embedded section), query the order’s **metafields** using the same namespace/key as the extension (e.g. `$app` / `what3words_address`) or app-stored value from webhook. Display the what3words address as read-only text (e.g. “///word1.word2.word3”) with optional link to what3words map.

---

## 6. Testing

- **Unit**: 
  - Backend autosuggest proxy: mock what3words client; assert correct `clip_to_country`, input forwarding, and response shape; assert 401 when session token missing/invalid.
  - Webhook handler: given a payload with order + metafields, assert correct extraction and storage.
- **Integration/E2E (≥1)**: One flow covering: open checkout → fill shipping (e.g. Canadian address) → focus w3w field → type partial 3wa → see dropdown with Canadian suggestions only → select one → complete checkout (or up to order creation in test env) → in Admin, open that order and confirm the what3words address is shown. Prefer Shopify’s recommended E2E approach (e.g. Playwright with test store) or documented checkout testing.

---

## 7. Deliverables Checklist


| Deliverable      | Action                                                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **README**       | Install/run steps (`npm install`, `npm run dev`), how to run tests, assumptions (e.g. Shopify Plus for checkout block if required), deviations, links to Shopify/what3words docs. |
| **Unit tests**   | Backend proxy + webhook handler (and any critical extension logic if testable in isolation).                                                                                      |
| **≥1 E2E**       | Checkout flow: enter address → w3w suggestions (country-clipped) → select → order shows w3w in Admin.                                                                             |
| **AI_LOG.md**    | Log of key prompts/responses used; redact secrets.                                                                                                                                |
| **Code quality** | TypeScript, small functions, error handling, minimal bundle size for extension (stay under 64 KB).                                                                                |


---

## 8. Assumptions and Deviations

- **Assumptions**: Merchant has a what3words API key (free tier is fine for testing); store has checkout that collects shipping address so `countryCode` is available; block is placed in a visible spot (e.g. after delivery address) so customers see the field. Checkout block targets for information/shipping/payment may require **Shopify Plus**—note this in README and for testing.
- **Deviations**: Using **cart metafields** (and thus order metafields) instead of deprecated checkout attributes for persistence; implementing custom combobox in the extension instead of the prebuilt what3words component, per brief.
- **Security**: API key only on server; checkout calls backend with session token only; no API key in extension bundle or client.

---

## 9. File / Module Outline (high level)

- **App root**: `package.json`, `shopify.app.toml`, README, AI_LOG.md.
- **Extension**: `extensions/checkout-w3w/` — `shopify.extension.toml`, entry (e.g. `Extension.jsx` or `Extension.tsx`), components for w3w input + listbox, session-token fetch helper, debounced autosuggest caller.
- **Backend**: Auth (session token validation), route for `POST /api/w3w/autosuggest`, what3words wrapper usage, webhook subscription + handler (orders/create), API key storage read/write.
- **Admin**: Settings page (API key form), order detail integration (metafield or app-stored value display).
- **Tests**: `*.test.ts` (or similar) for proxy and webhook; E2E in `e2e/` or `tests/` (one flow as above).

This plan satisfies: Checkout-only optional w3w field, country-clipped autosuggest, selection and persistence to order, Admin settings (API key) and order view, Preact + Polaris + what3words JS API wrapper (backend only), plus TypeScript, webhooks with retry, and accessibility (combobox/listbox, keyboard, focus, ARIA).