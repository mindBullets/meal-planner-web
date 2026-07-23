import { describe, expect, it } from "vitest";
import { platedDefault } from "./plated";

describe("platedDefault", () => {
  it("plates protein/starch components", () => {
    expect(platedDefault("chicken breast", 500)).toBe(true);
    expect(platedDefault("white rice", 300)).toBe(true);
    expect(platedDefault("ground turkey", 680)).toBe(true);
  });

  it("batches obvious mixed-ins by name", () => {
    expect(platedDefault("tomato sauce", 400)).toBe(false);
    expect(platedDefault("water", 500)).toBe(false);
    expect(platedDefault("olive oil", 45)).toBe(false);
    expect(platedDefault("ground cumin", 40)).toBe(false);
    expect(platedDefault("garlic powder", 30)).toBe(false);
    expect(platedDefault("soy sauce", 60)).toBe(false);
  });

  it("batches tiny quantities regardless of name", () => {
    expect(platedDefault("salt", 5)).toBe(false);
    expect(platedDefault("some obscure thing", 12)).toBe(false);
  });

  it("defaults unknown, sizeable ingredients to plated", () => {
    expect(platedDefault("lentils", 200)).toBe(true);
    expect(platedDefault("sweet potato", 250)).toBe(true);
  });
});
