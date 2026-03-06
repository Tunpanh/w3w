import {
    reactExtension,
    useShippingAddress,
    useApplyMetafieldsChange,
    useSessionToken,
    useExtensionApi,
} from "@shopify/checkout-ui-extensions-react";
import { useState, useCallback, useRef, useEffect } from "preact/hooks";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Suggestion {
    words: string;
    nearestPlace: string;
    country: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DEBOUNCE_MS = 300;
const MIN_INPUT_LENGTH = 3; // Must have at least 3 chars before autocompleting

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Normalize input — strip leading /// so we always send clean words to API */
function normalizeInput(raw: string): string {
    return raw.replace(/^\/\/\//, "").trim();
}

/** Format the what3words address for display/storage */
function formatW3W(words: string): string {
    return words.startsWith("///") ? words : `///${words}`;
}

// ─── Main Extension ───────────────────────────────────────────────────────────

const W3WCheckoutBlock = () => {
    const { extension } = useExtensionApi<"purchase.checkout.block.render">();
    const shopUrl = (extension as any)?.metafield?.appUrl ?? "";
    const shippingAddress = useShippingAddress();
    const getSessionToken = useSessionToken();
    const applyMetafieldsChange = useApplyMetafieldsChange();

    const [inputValue, setInputValue] = useState("");
    const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
    const [isOpen, setIsOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [error, setError] = useState<string | null>(null);
    const [selectedWords, setSelectedWords] = useState<string | null>(null);

    const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const abortController = useRef<AbortController | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const countryCode = shippingAddress?.countryCode ?? null;

    // ─── Fetch Suggestions ──────────────────────────────────────────────────────

    const fetchSuggestions = useCallback(
        async (input: string) => {
            const normalized = normalizeInput(input);
            if (normalized.length < MIN_INPUT_LENGTH) {
                setSuggestions([]);
                setIsOpen(false);
                return;
            }

            // Cancel previous in-flight request
            abortController.current?.abort();
            abortController.current = new AbortController();

            setIsLoading(true);
            setError(null);

            try {
                const token = await getSessionToken();
                const body: Record<string, string> = { input: normalized };
                if (countryCode) body.clip_to_country = countryCode;

                const res = await fetch(
                    `/api/w3w/autosuggest`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify(body),
                        signal: abortController.current.signal,
                    }
                );

                if (!res.ok) {
                    setError("Could not load suggestions.");
                    setSuggestions([]);
                    setIsOpen(false);
                    return;
                }

                const data = await res.json();
                setSuggestions(data.suggestions ?? []);
                setIsOpen((data.suggestions ?? []).length > 0);
                setActiveIndex(-1);
            } catch (err: unknown) {
                if ((err as Error)?.name !== "AbortError") {
                    setError("Network error. Please try again.");
                }
            } finally {
                setIsLoading(false);
            }
        },
        [countryCode, getSessionToken]
    );

    // ─── Debounced Input Handler ────────────────────────────────────────────────

    const handleInput = useCallback(
        (value: string) => {
            setInputValue(value);
            setSelectedWords(null); // Clear persisted selection on new input

            if (debounceTimer.current) clearTimeout(debounceTimer.current);
            debounceTimer.current = setTimeout(() => {
                fetchSuggestions(value);
            }, DEBOUNCE_MS);
        },
        [fetchSuggestions]
    );

    // ─── Select a Suggestion ────────────────────────────────────────────────────

    const handleSelect = useCallback(
        async (words: string) => {
            const formatted = formatW3W(words);
            setInputValue(formatted);
            setSelectedWords(formatted);
            setSuggestions([]);
            setIsOpen(false);
            setActiveIndex(-1);

            // Persist to cart metafield
            await applyMetafieldsChange({
                type: "updateCartMetafield",
                namespace: "$app",
                key: "what3words_address",
                valueType: "string",
                value: formatted,
            });

            // Return focus to input
            inputRef.current?.focus();
        },
        [applyMetafieldsChange]
    );

    // ─── Keyboard Navigation ────────────────────────────────────────────────────

    const handleKeyDown = useCallback(
        (event: KeyboardEvent) => {
            if (!isOpen) return;

            switch (event.key) {
                case "ArrowDown":
                    event.preventDefault();
                    setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
                    break;
                case "ArrowUp":
                    event.preventDefault();
                    setActiveIndex((i) => Math.max(i - 1, -1));
                    break;
                case "Enter":
                    event.preventDefault();
                    if (activeIndex >= 0 && suggestions[activeIndex]) {
                        handleSelect(suggestions[activeIndex].words);
                    }
                    break;
                case "Escape":
                    event.preventDefault();
                    setSuggestions([]);
                    setIsOpen(false);
                    setActiveIndex(-1);
                    inputRef.current?.focus();
                    break;
                default:
                    break;
            }
        },
        [isOpen, suggestions, activeIndex, handleSelect]
    );

    // ─── Clear ──────────────────────────────────────────────────────────────────

    const handleClear = useCallback(async () => {
        setInputValue("");
        setSelectedWords(null);
        setSuggestions([]);
        setIsOpen(false);
        setActiveIndex(-1);
        // Remove the metafield
        await applyMetafieldsChange({
            type: "updateCartMetafield",
            namespace: "$app",
            key: "what3words_address",
            valueType: "string",
            value: "",
        });
        inputRef.current?.focus();
    }, [applyMetafieldsChange]);

    // Cleanup debounce on unmount
    useEffect(() => {
        return () => {
            if (debounceTimer.current) clearTimeout(debounceTimer.current);
            abortController.current?.abort();
        };
    }, []);

    const listboxId = "w3w-listbox";
    const inputId = "w3w-input";

    // ─── Render ─────────────────────────────────────────────────────────────────

    return (
        <view>
            {/* Field label */}
            <text emphasis="bold">what3words address (optional)</text>
            <text appearance="subdued" size="small">
                Enter a what3words address (e.g. ///filled.count.soap)
                {!countryCode && " — enter shipping address first to clip suggestions to your country"}
            </text>

            {/* Combobox input */}
            <view
                role="combobox"
                aria-expanded={isOpen}
                aria-haspopup="listbox"
                aria-owns={listboxId}
                aria-controls={listboxId}
            >
                <textInput
                    id={inputId}
                    label="what3words address"
                    accessibilityLabel="Enter your what3words address"
                    placeholder="e.g. ///filled.count.soap"
                    value={inputValue}
                    onChange={handleInput}
                    onKeyDown={handleKeyDown}
                    autocomplete="off"
                    spellcheck={false}
                    aria-autocomplete="list"
                    aria-activedescendant={
                        activeIndex >= 0 ? `w3w-option-${activeIndex}` : undefined
                    }
                    aria-controls={listboxId}
                    ref={inputRef}
                    suffix={
                        inputValue ? (
                            <pressable
                                aria-label="Clear what3words address"
                                onPress={handleClear}
                                padding="none"
                            >
                                <icon source="cancel" />
                            </pressable>
                        ) : undefined
                    }
                />
            </view>

            {/* Loading indicator */}
            {isLoading && (
                <text appearance="subdued" size="small">Loading suggestions…</text>
            )}

            {/* Error message */}
            {error && (
                <text role="alert" appearance="critical" size="small">
                    {error}
                </text>
            )}

            {/* Listbox dropdown */}
            {isOpen && suggestions.length > 0 && (
                <view
                    id={listboxId}
                    role="listbox"
                    aria-label="what3words suggestions"
                    border="base"
                    cornerRadius="base"
                    background="base"
                >
                    {suggestions.map((s, i) => (
                        <pressable
                            key={s.words}
                            id={`w3w-option-${i}`}
                            role="option"
                            aria-selected={i === activeIndex}
                            onPress={() => handleSelect(s.words)}
                            padding="base"
                            background={i === activeIndex ? "subdued" : undefined}
                        >
                            <blockStack spacing="extraTight">
                                <text emphasis="bold">/// {s.words}</text>
                                <text appearance="subdued" size="small">
                                    {s.nearestPlace}, {s.country}
                                </text>
                            </blockStack>
                        </pressable>
                    ))}
                </view>
            )}

            {/* Confirmation of selected address */}
            {selectedWords && (
                <text appearance="success" size="small">
                    ✓ Address saved: {selectedWords}
                </text>
            )}
        </view>
    );
};

export default reactExtension(
    "purchase.checkout.block.render",
    () => <W3WCheckoutBlock />
);
