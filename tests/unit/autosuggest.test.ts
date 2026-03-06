import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock the what3words API client ─────────────────────────────────────────
const mockAutosuggest = vi.fn();
vi.mock("@what3words/api", () => {
    return {
        default: () => ({ autosuggest: mockAutosuggest }),
        ApiVersion: { Version3: "v3" },
    };
});

// ─── Mock Prisma ─────────────────────────────────────────────────────────────
vi.mock("../../app/db.server", () => ({
    default: {
        shopSettings: {
            findUnique: vi.fn(),
        },
    },
}));

// ─── Mock authenticate ───────────────────────────────────────────────────────
import { vi as viImport } from "vitest";
const mockAuthenticatePublicCheckout = vi.fn();
vi.mock("../../app/shopify.server", () => ({
    authenticate: {
        public: {
            checkout: mockAuthenticatePublicCheckout,
        },
    },
}));

import prisma from "../../app/db.server";

// Helper: build a mock Request
function makeRequest(
    body: object,
    token: string | null = "valid-token"
): Request {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
    };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return new Request("https://example.com/api/w3w/autosuggest", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
    });
}

// Dynamically import the action after mocks are set
async function getAction() {
    const mod = await import("../../app/routes/api.w3w.autosuggest");
    return mod.action;
}

describe("POST /api/w3w/autosuggest", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (prisma.shopSettings.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
            shop: "test.myshopify.com",
            w3wApiKey: "test-api-key",
        });
        mockAutosuggest.mockResolvedValue({
            suggestions: [
                { words: "filled.count.soap", nearestPlace: "Bayswater, London", country: "GB" },
                { words: "filled.count.sale", nearestPlace: "London", country: "GB" },
            ],
        });
    });

    it("returns suggestions for a valid session token, input, and country", async () => {
        mockAuthenticatePublicCheckout.mockResolvedValue({
            session: { shop: "test.myshopify.com" },
        });

        const action = await getAction();
        const req = makeRequest({ input: "filled.count", clip_to_country: "GB" });
        const res = await action({ request: req });
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body.suggestions).toHaveLength(2);
        expect(body.suggestions[0].words).toBe("filled.count.soap");
        expect(mockAutosuggest).toHaveBeenCalledWith(
            expect.objectContaining({ input: "filled.count", clipToCountry: ["GB"] })
        );
    });

    it("returns 401 when the session token is invalid / missing", async () => {
        mockAuthenticatePublicCheckout.mockRejectedValue(new Error("Unauthorized"));

        const action = await getAction();
        const req = makeRequest({ input: "filled.count" }, null);
        const res = await action({ request: req });

        expect(res.status).toBe(401);
        const body = await res.json();
        expect(body.error).toBe("Unauthorized");
    });

    it("returns 400 when input is missing", async () => {
        mockAuthenticatePublicCheckout.mockResolvedValue({
            session: { shop: "test.myshopify.com" },
        });

        const action = await getAction();
        const req = makeRequest({});
        const res = await action({ request: req });

        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.error).toMatch(/input/i);
    });

    it("does not include clip_to_country when not provided", async () => {
        mockAuthenticatePublicCheckout.mockResolvedValue({
            session: { shop: "test.myshopify.com" },
        });

        const action = await getAction();
        const req = makeRequest({ input: "filled.count" });
        await action({ request: req });

        expect(mockAutosuggest).toHaveBeenCalledWith(
            expect.not.objectContaining({ clipToCountry: expect.anything() })
        );
    });
});
