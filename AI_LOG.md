# AI_LOG.md — what3words Shopify App

A log of key AI-assisted decisions and generated artefacts during development.  
Secrets are **never** included in this log.

---

## Session 1 — Architecture Planning
**Date**: 2026-03-04  
**Tool**: Antigravity (Claude 3.5 Sonnet via Cursor)

**Prompt (paraphrased):**  
> "Review the assignment PDF and create a detailed implementation plan for a Shopify app that integrates what3words. Must use Preact + Polaris in checkout, React Router + App Bridge in Admin, and the what3words JS API wrapper. TypeScript where possible."

**Key AI decisions / output:**
- Suggested **cart metafields** over checkout attributes (deprecated, 140-char limit)
- Recommended implementing a **custom combobox** instead of the prebuilt `<what3words-autosuggest>` component, per the brief
- Chose `purchase.checkout.block.render` target (merchant placeable, requires Plus)
- Recommended session-token auth (`authenticate.public.checkout`) on the backend to secure the autosuggest proxy without exposing the API key
- Proposed idempotent webhook handler using Prisma `upsert` on `(shop, orderId)` unique constraint

---

## Session 2 — Plan Review vs. Assignment
**Date**: 2026-03-04  
**Tool**: Antigravity

**Prompt (paraphrased):**  
> "Verify the plan covers all 5 assignment requirements: TypeScript, Webhooks with retry/backoff, Shopify CLI, Accessibility (WCAG 2.1 AA), Performance."

**Output:**  
- Confirmed all 5 are addressed in the plan; added explicit key-setup guide for the developer
- Noted Webhook retry relies on Shopify's native webhook retry (exponential back-off up to 19 retries) — no custom retry implementation needed

---

## Session 3 — Full Implementation
**Date**: 2026-03-06  
**Tool**: Antigravity

### 3.1 Prisma Schema
**Prompt (paraphrased):**  
> "Add ShopSettings and W3wOrderAddress models to the Prisma schema."

**Output:** Added two models; `W3wOrderAddress` has `@@unique([shop, orderId])` for idempotency.

---

### 3.2 shopify.app.toml
**Prompt (paraphrased):**  
> "Update toml to add read_orders/write_orders scopes and orders/create webhook."

**Output:** Replaced template metaobject/metafield boilerplate with correct scopes and webhook subscription.

---

### 3.3 Checkout UI Extension (`Extension.tsx`)
**Prompt (paraphrased):**  
> "Create a Preact checkout UI extension with a debounced what3words combobox field, country clipping from shipping address, full ARIA accessibility, and applyMetafieldsChange on selection."

**Key AI decisions:**
- Used Preact `hooks` (`useState`, `useCallback`, `useRef`) for state and side effects
- `useSessionToken()` hook to get an ephemeral JWT before each fetch call
- Debounce via `setTimeout` ref (300ms), aborted via `AbortController` on new keystrokes
- ARIA pattern: `role="combobox"` → `aria-expanded`, `aria-controls`, `aria-activedescendant`; `role="listbox"` on dropdown; `role="option"` on each suggestion; keyboard handling for ArrowUp/Down/Enter/Escape

---

### 3.4 Autosuggest Proxy (`api.w3w.autosuggest.jsx`)
**Prompt (paraphrased):**  
> "Create a backend route that validates the checkout session token and proxies the what3words autosuggest call with optional country clipping."

**Key AI decisions:**
- Auth: `authenticate.public.checkout(request)` — rejects non-checkout callers
- Resolves API key: DB `ShopSettings` first, then `process.env.W3W_API_KEY` as dev fallback
- Returns 401/400/502/503 with meaningful messages; logs errors server-side

---

### 3.5 Admin Settings (`app.settings.jsx`)
**Prompt (paraphrased):**  
> "Create an Admin settings page to enter and validate the what3words API key."

**Key AI decisions:**
- Validates key before saving by calling `autosuggest` with a known good input
- Shows a masked version of the current key (last 4 chars) on load
- Toggle to show/hide full key input

---

### 3.6 Webhook Handler (`webhooks.orders.create.jsx`)
**Prompt (paraphrased):**  
> "Handle orders/create webhook: extract w3w address from metafields, store idempotently."

**Key AI decisions:**
- Prefers metafield from webhook payload (if included by Shopify)
- Falls back to Admin GraphQL query if not in payload
- Uses Prisma `upsert` with `@@unique([shop, orderId])` — safe to replay

---

### 3.7 Unit Tests (Vitest)
**Prompt (paraphrased):**  
> "Write unit tests for the autosuggest proxy (4 tests) and webhook handler (3 tests)."

**Output:** Used `vi.mock` for `@what3words/api`, Prisma client, and Shopify `authenticate`. No real HTTP calls in tests.

---

### 3.8 E2E Test (Playwright)
**Prompt (paraphrased):**  
> "Write a Playwright E2E test covering checkout → w3w field → suggestion → select → Admin order view."

**Output:** Single test covering the full customer + admin flow. Uses environment variables for store URL.

---

## Notes
- No API keys, client secrets, or store credentials appear anywhere in this log or in the codebase
- All AI-generated code was reviewed before commit
