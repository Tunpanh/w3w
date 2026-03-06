import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getW3WClient } from "../lib/w3w.server";

/**
 * GET  /api/settings  — Returns whether an API key is configured (masked)
 * POST /api/settings  — Saves a new API key for the shop
 */

export const loader = async ({ request }) => {
    const { session } = await authenticate.admin(request);
    const shop = session.shop;

    const settings = await prisma.shopSettings.findUnique({ where: { shop } });
    return Response.json({
        configured: !!settings?.w3wApiKey,
        // Return partial masked key so the user knows one is set
        maskedKey: settings?.w3wApiKey
            ? `••••••••${settings.w3wApiKey.slice(-4)}`
            : null,
    });
};

export const action = async ({ request }) => {
    const { session } = await authenticate.admin(request);
    const shop = session.shop;

    const body = await request.json();
    const apiKey = (body.apiKey ?? "").trim();

    if (!apiKey) {
        return Response.json({ error: "apiKey is required" }, { status: 400 });
    }

    // Validate the key by making a test autosuggest call
    try {
        const w3w = getW3WClient(apiKey);
        await w3w.autosuggest({ input: "filled.count.so" });
    } catch {
        return Response.json(
            { error: "Invalid what3words API key — please check and try again." },
            { status: 422 }
        );
    }

    // Upsert key for this shop
    await prisma.shopSettings.upsert({
        where: { shop },
        create: { shop, w3wApiKey: apiKey },
        update: { w3wApiKey: apiKey },
    });

    return Response.json({ success: true });
};
