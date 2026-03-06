import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";

export const loader = async ({ request }) => {
  await authenticate.admin(request);
  return null;
};

export default function Index() {
  const shopify = useAppBridge();

  return (
    <s-page heading="what3words Address Field">
      <s-section heading="About this app">
        <s-paragraph>
          This app adds an optional <s-text emphasis="bold">what3words address</s-text> field
          to your checkout, allowing customers to specify their delivery location
          using a precise 3-word address. Captured addresses are stored against
          each order for fulfilment teams.
        </s-paragraph>
      </s-section>

      <s-section heading="Quick setup">
        <s-unordered-list>
          <s-list-item>
            <s-link href="/app/settings">Configure your what3words API key</s-link>
          </s-list-item>
          <s-list-item>
            In Shopify Admin → Online Store → Checkout → Customize, add the
            <s-text emphasis="bold"> what3words Address Field</s-text> block to your checkout.
          </s-list-item>
          <s-list-item>
            View captured what3words addresses on each order's detail page.
          </s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Resources">
        <s-paragraph>
          <s-link href="/app/settings">⚙️ Settings</s-link>
        </s-paragraph>
        <s-paragraph>
          <s-link href="https://what3words.com" target="_blank">what3words website</s-link>
        </s-paragraph>
        <s-paragraph>
          <s-link href="https://developer.what3words.com" target="_blank">what3words developer docs</s-link>
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
