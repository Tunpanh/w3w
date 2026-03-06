import { authenticate } from "../shopify.server";
import prisma from "../db.server";

/**
 * Webhook handler for orders/create.
 *
 * Reads the what3words address from the order's metafield ($app / what3words_address)
 * and stores it in the W3wOrderAddress table.  Uses upsert on (shop, orderId) for
 * idempotency — safe to replay.
 */
export const action = async ({ request }) => {
    const { topic, shop, payload } = await authenticate.webhook(request);

    if (topic !== "ORDERS_CREATE") {
        console.warn(`[orders/create webhook] unexpected topic: ${topic}`);
        return new Response(null, { status: 204 });
    }

    const orderId = String(payload.id);

    // Extract the what3words address from the order metafields
    // Metafields arrive on webhook payload as an array (if the app requested them)
    // or we need to fetch via Admin API.  Prefer the array first.
    let w3wAddress = null;

    const metafields = payload.metafields ?? [];

    const metafield = metafields.find(
        (mf) =>
            (mf.namespace === "$app" || mf.namespace === "app") &&
            mf.key === "what3words_address"
    );

    w3wAddress = metafield?.value ?? null;

    // If not in payload, fetch via Admin GraphQL
    if (!w3wAddress) {
        try {
            const { admin } = await authenticate.webhook(request);
            if (admin) {
                const gql = await admin.graphql(
                    `#graphql
          query getOrderW3W($id: ID!) {
            order(id: $id) {
              metafield(namespace: "$app", key: "what3words_address") {
                value
              }
            }
          }`,
                    { variables: { id: `gid://shopify/Order/${orderId}` } }
                );
                const data = await gql.json();
                w3wAddress = data?.data?.order?.metafield?.value ?? null;
            }
        } catch (err) {
            console.error("[orders/create] Failed to fetch metafield via Admin API:", err);
        }
    }

    if (!w3wAddress) {
        // No w3w address on this order — nothing to store
        return new Response(null, { status: 200 });
    }

    try {
        await prisma.w3wOrderAddress.upsert({
            where: { shop_orderId: { shop, orderId } },
            create: { shop, orderId, address: w3wAddress },
            update: { address: w3wAddress },
        });
        console.log(`[orders/create] Stored w3w address for order ${orderId} (${shop}): ${w3wAddress}`);
    } catch (err) {
        console.error("[orders/create] DB upsert failed:", err);
        return new Response(null, { status: 500 });
    }

    return new Response(null, { status: 200 });
};
