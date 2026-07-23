import { beforeEach, describe, expect, it, vi } from "vitest";

// Mutable invoke stub the mocked supabase client delegates to (vi.hoisted so the
// vi.mock factory below — which is hoisted above imports — can close over it).
const inv = vi.hoisted(() => ({
  fn: (..._a: unknown[]) => ({ data: null, error: null }) as unknown,
}));

vi.mock("./supabase", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => Promise.resolve(inv.fn(...a)) },
  },
}));
// captureError is a spy so we can assert the "report only 0/5xx" filter.
vi.mock("./monitoring", () => ({
  captureError: vi.fn(),
  initMonitoring: vi.fn(),
}));

import { importRecipe } from "./functions";
import { captureError } from "./monitoring";

/** Shape supabase-js gives a failed Edge call: a FunctionsHttpError with the raw
 *  Response on `.context` (json() carries {error, messages}); network errors have
 *  no context. */
function invokeError(
  status: number | null,
  body: unknown,
  name = "FunctionsHttpError",
  message = "http error",
) {
  const context = status == null
    ? undefined
    : { status, json: async () => body };
  return { data: null, error: { name, message, context } };
}

beforeEach(() => {
  vi.clearAllMocks();
  inv.fn = () => ({ data: null, error: null });
});

describe("callFn (via importRecipe) — error normalization + monitoring filter", () => {
  it("passes a successful result straight through", async () => {
    inv.fn = () => ({ data: { op: "importRecipe", draft: {}, warnings: [] }, error: null });
    const { data, error } = await importRecipe("https://example.com/r");
    expect(error).toBeNull();
    expect(data).toMatchObject({ op: "importRecipe" });
    expect(captureError).not.toHaveBeenCalled();
  });

  it("normalizes a 4xx into FnError and does NOT report it (expected client error)", async () => {
    inv.fn = () => invokeError(400, { error: "bad_url", messages: ["Not on the allowlist."] });
    const { data, error } = await importRecipe("https://example.com/r");
    expect(data).toBeNull();
    expect(error).toMatchObject({
      status: 400,
      error: "bad_url",
      messages: ["Not on the allowlist."],
    });
    expect(captureError).not.toHaveBeenCalled();
  });

  it("reports a 5xx server error to monitoring", async () => {
    inv.fn = () => invokeError(500, { error: "internal", messages: ["Server error"] });
    const { error } = await importRecipe("https://example.com/r");
    expect(error?.status).toBe(500);
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it("treats a context-less network error as status 0 and reports it", async () => {
    inv.fn = () => invokeError(null, null, "FunctionsFetchError", "Failed to fetch");
    const { error } = await importRecipe("https://example.com/r");
    expect(error?.status).toBe(0);
    expect(error?.messages).toEqual(["Failed to fetch"]);
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it("falls back gracefully when the error body isn't JSON", async () => {
    inv.fn = () => ({
      data: null,
      error: {
        name: "FunctionsHttpError",
        message: "Bad Gateway",
        context: { status: 502, json: async () => { throw new Error("not json"); } },
      },
    });
    const { error } = await importRecipe("https://example.com/r");
    expect(error?.status).toBe(502);
    expect(error?.error).toBe("FunctionsHttpError"); // error.name fallback
    expect(error?.messages).toEqual(["Bad Gateway"]); // error.message fallback
    expect(captureError).toHaveBeenCalledTimes(1); // 502 ≥ 500 → reported
  });
});
