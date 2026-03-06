import { useState } from "react";
import { useLoaderData, useFetcher } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";

export const loader = async ({ request }) => {
    const { session } = await authenticate.admin(request);
    const shop = session.shop;
    const settings = await prisma.shopSettings.findUnique({ where: { shop } });
    return {
        configured: !!settings?.w3wApiKey,
        maskedKey: settings?.w3wApiKey
            ? `••••••••${settings.w3wApiKey.slice(-4)}`
            : null,
    };
};

export const action = async ({ request }) => {
    const { session } = await authenticate.admin(request);
    const shop = session.shop;

    const formData = await request.formData();
    const apiKey = (formData.get("apiKey") ?? "").toString().trim();

    if (!apiKey) {
        return { error: "API key is required." };
    }

    // Forward to the API route handler (reuse its validation + save logic)
    const { getW3WClient } = await import("../lib/w3w.server.js");
    try {
        const w3w = getW3WClient(apiKey);
        await w3w.autosuggest({ input: "filled.count.so" });
    } catch {
        return { error: "Invalid API key — please double-check it and try again." };
    }

    await prisma.shopSettings.upsert({
        where: { shop },
        create: { shop, w3wApiKey: apiKey },
        update: { w3wApiKey: apiKey },
    });

    return { success: true };
};

export default function Settings() {
    const loaderData = useLoaderData();
    const fetcher = useFetcher();
    const shopify = useAppBridge();
    const [apiKey, setApiKey] = useState("");
    const [showKey, setShowKey] = useState(false);

    const isSubmitting =
        ["loading", "submitting"].includes(fetcher.state) &&
        fetcher.formMethod === "POST";

    // Show toast after save
    if (fetcher.data?.success) {
        shopify.toast.show("API key saved successfully!");
    }

    return (
        <s-page heading="what3words Settings" back-action='{"url":"/app","label":"Home"}'>
            <s-section heading="what3words API Key">
                <s-paragraph>
                    Enter your what3words API key. Get one free at{" "}
                    <s-link href="https://accounts.what3words.com/select-plan" target="_blank">
                        accounts.what3words.com
                    </s-link>
                    . The key is stored securely on the server and never sent to the browser.
                </s-paragraph>

                {loaderData.configured && (
                    <s-banner status="success">
                        API key configured: <s-text emphasis="bold">{loaderData.maskedKey}</s-text>
                    </s-banner>
                )}

                {fetcher.data?.error && (
                    <s-banner status="critical">{fetcher.data.error}</s-banner>
                )}

                <fetcher.Form method="post">
                    <s-stack direction="block" gap="base">
                        <s-text-field
                            id="apiKey"
                            name="apiKey"
                            label="what3words API Key"
                            type={showKey ? "text" : "password"}
                            placeholder="Enter your what3words API key"
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                            help-text="You can find your key at accounts.what3words.com/overview"
                        />
                        <s-stack direction="inline" gap="base">
                            <s-button
                                type="submit"
                                variant="primary"
                                {...(isSubmitting ? { loading: true } : {})}
                            >
                                {loaderData.configured ? "Update API Key" : "Save API Key"}
                            </s-button>
                            <s-button
                                variant="tertiary"
                                onClick={() => setShowKey((v) => !v)}
                                type="button"
                            >
                                {showKey ? "Hide" : "Show"} key
                            </s-button>
                        </s-stack>
                    </s-stack>
                </fetcher.Form>
            </s-section>
        </s-page>
    );
}

export const headers = (headersArgs) => boundary.headers(headersArgs);
