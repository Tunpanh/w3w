import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock Prisma ─────────────────────────────────────────────────────────────
const mockUpsert = vi.fn();
vi.mock("../../app/db.server", () => ({
    default: {
        w3wOrderAddress: {
            upsert: mockUpsert,
        },
    },
}));

// ─── Mock authenticate ───────────────────────────────────────────────────────
const mockAuthenticateWebhook = vi.fn();
vi.mock("../../app/shopify.server", () => ({
    authenticate: {
        webhook: mockAuthenticateWebhook,
    },
}));

// Helper: build a mock webhook Request
function makeWebhookRequest(payload: object): Request {
    return new Request("https://example.com/webhooks/orders/create", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Shopify-Topic": "orders/create",
            "X-Shopify-Shop-Domain": "test.myshopify.com",
            "X-Shopify-Hmac-Sha256": "dummy",
        },
        body: JSON.stringify(payload),
    });
}

async function getAction() {
    const mod = await import("../../app/routes/webhooks.orders.create");
    return mod.action;
}

describe("Webhook: orders/create", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUpsert.mockResolvedValue({});
    });

    it("stores the w3w address from the order metafield payload", async () => {
        mockAuthenticateWebhook.mockResolvedValue({
            topic: "ORDERS_CREATE",
            shop: "test.myshopify.com",
            payload: {
                id: 12345,
                metafields: [
                    {
                        namespace: "$app",
                        key: "what3words_address",
                        value: "///filled.count.soap",
                    },
                ],
            },
            admin: null,
        });

        const action = await getAction();
        const req = makeWebhookRequest({ id: 12345, metafields: [] });
        const res = await action({ request: req });

        expect(res.status).toBe(200);
        expect(mockUpsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({
                    shop: "test.myshopify.com",
                    orderId: "12345",
                    address: "///filled.count.soap",
                }),
            })
        );
    });

    it("does not upsert when no w3w metafield is present", async () => {
        mockAuthenticateWebhook.mockResolvedValue({
            topic: "ORDERS_CREATE",
            shop: "test.myshopify.com",
            payload: {
                id: 99999,
                metafields: [],
            },
            admin: null,
        });

        const action = await getAction();
        const req = makeWebhookRequest({ id: 99999, metafields: [] });
        const res = await action({ request: req });

        expect(res.status).toBe(200);
        expect(mockUpsert).not.toHaveBeenCalled();
    });

    it("is idempotent — upserting the same orderId twice does not duplicate", async () => {
        mockAuthenticateWebhook.mockResolvedValue({
            topic: "ORDERS_CREATE",
            shop: "test.myshopify.com",
            payload: {
                id: 11111,
                metafields: [
                    { namespace: "$app", key: "what3words_address", value: "///index.home.raft" },
                ],
            },
            admin: null,
        });

        const action = await getAction();
        const req1 = makeWebhookRequest({ id: 11111 });
        const req2 = makeWebhookRequest({ id: 11111 });
        await action({ request: req1 });
        await action({ request: req2 });

        // Both calls use upsert — Prisma handles deduplication at DB level
        expect(mockUpsert).toHaveBeenCalledTimes(2);
        expect(mockUpsert).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { shop_orderId: { shop: "test.myshopify.com", orderId: "11111" } },
            })
        );
    });
});
