import { authenticate } from "../shopify.server";
import { getW3WClient } from "../lib/w3w.server";
import prisma from "../db.server";

/**
 * POST /api/w3w/autosuggest
 *
 * Validates the Shopify checkout session token, then proxies an autosuggest
 * request to the what3words API.  The API key never leaves the server.
 */
export const action = async ({ request }) => {
    // ── 1. Authenticate checkout session token ──────────────────────────────
    let shop;
    try {
        const { session } = await authenticate.public.checkout(request);
        shop = session.shop;
    } catch {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ── 2. Parse request body ───────────────────────────────────────────────
    let input;
    let clip_to_country;
    try {
        const body = await request.json();
        input = body.input;
        clip_to_country = body.clip_to_country;
    } catch {
        return Response.json({ error: "Invalid request body" }, { status: 400 });
    }

    if (!input || typeof input !== "string" || input.trim().length === 0) {
        return Response.json({ error: "input is required" }, { status: 400 });
    }

    // ── 3. Resolve API key (shop setting → env fallback) ────────────────────
    const settings = await prisma.shopSettings.findUnique({ where: { shop } });
    const apiKey = settings?.w3wApiKey || process.env.W3W_API_KEY;

    if (!apiKey) {
        return Response.json(
            { error: "what3words API key not configured" },
            { status: 503 }
        );
    }

    // ── 4. Call what3words API ──────────────────────────────────────────────
    try {
        const w3w = getW3WClient(apiKey);
        const params = { input: input.trim() };
        if (clip_to_country) params.clipToCountry = [clip_to_country];

        const result = await w3w.autosuggest(params);

        const suggestions = (result.suggestions ?? []).map(
            (s) => ({
                words: s.words,
                nearestPlace: s.nearestPlace,
                country: s.country,
            })
        );

        return Response.json({ suggestions });
    } catch (err) {
        console.error("[w3w autosuggest error]", err);
        return Response.json(
            { error: "what3words service error" },
            { status: 502 }
        );
    }
};

// Only POST is supported
export const loader = () =>
    Response.json({ error: "Method not allowed" }, { status: 405 });
