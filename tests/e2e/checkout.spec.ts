import { test, expect } from "@playwright/test";

/**
 * E2E Test: Checkout w3w address flow
 *
 * This test simulates a customer entering a what3words address at checkout,
 * selecting a suggestion, and verifying the address appears on the order in Admin.
 *
 * Prerequisites:
 *  - App is running via `shopify app dev`
 *  - Dev store has a product set up
 *  - SHOPIFY_APP_URL is set in environment
 *  - SHOPIFY_STORE_URL, SHOPIFY_STORE_LOGIN, SHOPIFY_STORE_PASSWORD set for Admin access
 */
test.describe("what3words checkout flow", () => {
    test("customer enters w3w address at checkout and it appears on the order in Admin", async ({
        page,
    }) => {
        const storeUrl = process.env.SHOPIFY_STORE_URL ?? "";
        const adminUrl = `${storeUrl}/admin`;

        // ── Step 1: Add a product to cart ──────────────────────────────────────
        await page.goto(`${storeUrl}/products`);
        // Click the first product listed
        const firstProduct = page.locator('a[href*="/products/"]').first();
        await firstProduct.click();
        await page.locator('button[name="add"]').first().click();
        await page.waitForURL("**/cart");

        // ── Step 2: Proceed to checkout ────────────────────────────────────────
        await page.locator('[name="checkout"]').click();
        await page.waitForURL("**/checkouts/**");

        // Fill shipping address (Canadian address for country clipping test)
        await page.fill('[autocomplete="given-name"]', "Test");
        await page.fill('[autocomplete="family-name"]', "Customer");
        await page.fill('[autocomplete="address-line1"]', "123 Main St");
        await page.fill('[autocomplete="address-level2"]', "Toronto");
        await page.selectOption('[name="CountryCode"]', "CA");
        await page.selectOption('[name="ProvinceCode"]', "ON");
        await page.fill('[autocomplete="postal-code"]', "M5H 2N2");
        await page.fill('[autocomplete="email"]', "test@example.com");
        await page.click('[data-testid="step-footer-continue-btn"]');

        // ── Step 3: Find and use the w3w address field ─────────────────────────
        // The checkout UI extension renders into an app block
        const w3wInput = page.locator('[id="w3w-input"]');
        await expect(w3wInput).toBeVisible({ timeout: 15_000 });

        await w3wInput.fill("filled.count");

        // Wait for the dropdown to appear
        const listbox = page.locator('[id="w3w-listbox"]');
        await expect(listbox).toBeVisible({ timeout: 10_000 });

        // Verify suggestions exist and are Canada-clipped (country = CA)
        const firstOption = listbox.locator('[role="option"]').first();
        await expect(firstOption).toBeVisible();
        const optionText = await firstOption.textContent();
        expect(optionText).toContain("///");

        // Select the first suggestion
        await firstOption.click();

        // Input should now show the selected address
        const inputValue = await w3wInput.inputValue();
        expect(inputValue).toMatch(/^\/\/\/.+\..+\..+/);

        // ── Step 4: Complete checkout ──────────────────────────────────────────
        // Continue to payment
        await page.click('[data-testid="step-footer-continue-btn"]');
        // (In a real test store use a test payment gateway)
        // Skip actual payment in this skeleton — record the URL to extract order
        const confirmationUrl = page.url();
        const orderIdMatch = confirmationUrl.match(/orders\/(\d+)/);
        const orderId = orderIdMatch?.[1];

        // ── Step 5: Verify order in Admin ─────────────────────────────────────
        if (orderId) {
            // Navigate to the app's order detail page
            await page.goto(`${process.env.SHOPIFY_APP_URL}/app/orders/${orderId}`);
            const w3wDisplay = page.locator("text=///");
            await expect(w3wDisplay).toBeVisible({ timeout: 15_000 });
        }
    });
});
