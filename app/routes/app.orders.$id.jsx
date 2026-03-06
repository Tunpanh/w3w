import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";

/**
 * /app/orders/:id
 *
 * Shows the what3words address for a specific order, reading the metafield
 * from the Shopify Admin API.
 */
export const loader = async ({ request, params }) => {
    const { admin } = await authenticate.admin(request);
    const orderId = `gid://shopify/Order/${params.id}`;

    const response = await admin.graphql(
        `#graphql
    query getOrderW3W($id: ID!) {
      order(id: $id) {
        id
        name
        createdAt
        metafield(namespace: "$app", key: "what3words_address") {
          value
        }
      }
    }`,
        { variables: { id: orderId } }
    );

    const { data } = await response.json();
    const order = data?.order;

    if (!order) {
        throw new Response("Order not found", { status: 404 });
    }

    return {
        orderName: order.name,
        orderId: params.id,
        w3wAddress: order.metafield?.value ?? null,
        createdAt: order.createdAt,
    };
};

export default function OrderW3W() {
    const { orderName, orderId, w3wAddress, createdAt } = useLoaderData();

    const mapUrl = w3wAddress
        ? `https://what3words.com/${w3wAddress.replace(/^\/\/\//, "")}`
        : null;

    return (
        <s-page
            heading={`Order ${orderName}`}
            back-action='{"url":"/app","label":"Home"}'
        >
            <s-section heading="what3words Address">
                {w3wAddress ? (
                    <s-stack direction="block" gap="base">
                        <s-stack direction="inline" gap="tight">
                            <s-text emphasis="bold">{w3wAddress}</s-text>
                            <s-link href={mapUrl} target="_blank">
                                View on map →
                            </s-link>
                        </s-stack>
                        <s-paragraph>
                            <s-text>Order placed: </s-text>
                            <s-text>{new Date(createdAt).toLocaleString()}</s-text>
                        </s-paragraph>
                    </s-stack>
                ) : (
                    <s-paragraph>
                        No what3words address was captured for this order.
                    </s-paragraph>
                )}
            </s-section>
        </s-page>
    );
}

export const headers = (headersArgs) => boundary.headers(headersArgs);
