import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: "./tests/e2e",
    timeout: 60_000,
    use: {
        baseURL: process.env.SHOPIFY_APP_URL ?? "https://localhost:3000",
        headless: true,
        screenshot: "only-on-failure",
        video: "retain-on-failure",
    },
});
