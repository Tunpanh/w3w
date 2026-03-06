import what3words, { ApiVersion } from "@what3words/api";

/**
 * Returns a configured what3words API client.
 * Called server-side only — never bundle to extension.
 */
export function getW3WClient(apiKey) {
    return what3words(apiKey, { apiVersion: ApiVersion.Version3 });
}
