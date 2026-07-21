import { describe, expect, it } from "vitest";
import { hostOf, isSupportedUrl } from "./allowlist";

describe("hostOf", () => {
  it("strips www and lowercases", () => {
    expect(hostOf("https://WWW.RecipeTinEats.com/x")).toBe("recipetineats.com");
  });
  it("returns null for garbage", () => {
    expect(hostOf("not a url")).toBeNull();
  });
});

describe("isSupportedUrl", () => {
  it("accepts an allowlisted host", () => {
    expect(isSupportedUrl("https://downshiftology.com/recipes/egg-muffins/"))
      .toEqual({ host: "downshiftology.com", supported: true });
  });

  it("accepts the www form of an allowlisted host", () => {
    expect(isSupportedUrl("https://www.recipetineats.com/x").supported).toBe(true);
  });

  it("rejects an off-allowlist host", () => {
    expect(isSupportedUrl("https://allrecipes.com/x").supported).toBe(false);
  });

  it("rejects a look-alike subdomain", () => {
    const r = isSupportedUrl("https://recipetineats.com.evil.com/x");
    expect(r.host).toBe("recipetineats.com.evil.com");
    expect(r.supported).toBe(false);
  });

  it("returns null host / unsupported for garbage", () => {
    expect(isSupportedUrl("not a url")).toEqual({ host: null, supported: false });
  });

  it("a doubled paste still parses to the supported host", () => {
    // The second scheme is legal path text, so new URL() keeps the right host —
    // the server rejects the bogus path with a 404 (the original import bug).
    const one = "https://downshiftology.com/recipes/egg-muffins/";
    expect(isSupportedUrl(one + one)).toEqual({
      host: "downshiftology.com",
      supported: true,
    });
  });
});
