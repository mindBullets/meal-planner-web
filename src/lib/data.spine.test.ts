import { beforeEach, describe, expect, it, vi } from "vitest";

// A minimal chainable PostgREST-builder mock. Every builder is thenable, so
// `await supabase.from(t).insert(x).select("id").single()` resolves via a
// per-test handler that inspects the recorded (table, method-chain). Every
// builder creation is logged so tests can assert call ORDER — the whole point of
// the no-transaction save/edit spine (BUILD_SPEC §8 "well-reasoned save spines").
interface Call {
  table: string;
  chain: { m: string; args: unknown[] }[];
}
const mock = vi.hoisted(() => {
  const calls: Call[] = [];
  let handler: (c: Call) => unknown = () => ({ data: null, error: null });
  return {
    calls,
    setHandler: (h: (c: Call) => unknown) => { handler = h; },
    getHandler: () => handler,
    reset: () => {
      calls.length = 0;
      handler = () => ({ data: null, error: null });
    },
  };
});

vi.mock("./supabase", () => {
  const METHODS = [
    "select", "insert", "update", "delete", "eq", "order", "single",
    "maybeSingle", "upsert",
  ];
  function from(table: string) {
    const chain: Call["chain"] = [];
    const rec: Call = { table, chain };
    mock.calls.push(rec);
    const b: Record<string, unknown> = {};
    for (const m of METHODS) {
      b[m] = (...args: unknown[]) => {
        chain.push({ m, args });
        return b;
      };
    }
    b.then = (onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) =>
      Promise.resolve(mock.getHandler()(rec)).then(onF, onR);
    return b;
  }
  return { supabase: { from } };
});

import { insertRecipe, updateRecipe } from "./data";
import type { NewRecipeInput } from "./data";

function sampleInput(): NewRecipeInput {
  return {
    kitchenId: "k1",
    title: "Test",
    servings: 4,
    kind: "separable",
    eligibleSlots: ["dinner"],
    statedMacros: null,
    sourceUrl: null,
    ingredients: [{
      ingredientId: null,
      name: "chicken",
      qtyCanonical: 500,
      unit: "g",
      role: "structural",
      displayAmount: null,
      displayUnit: null,
      plated: true,
    }],
    steps: ["Cook it."],
  };
}
const oldIngRow = {
  ingredient_id: null,
  name: "old",
  qty_canonical: 50,
  unit: "g",
  role: "structural",
  display_amount: null,
  display_unit: null,
  plated: true,
};

const has = (c: Call, m: string) => c.chain.some((x) => x.m === m);
/** Ordered list of "table.primaryOp" for every builder, in invocation order. */
function opSequence(): string[] {
  return mock.calls.map((c) => {
    const primary = c.chain.find((x) =>
      ["insert", "delete", "update", "select"].includes(x.m)
    )?.m;
    return `${c.table}.${primary}`;
  });
}

beforeEach(() => mock.reset());

describe("insertRecipe (client save spine)", () => {
  it("inserts recipe → children and returns the new id, no compensating delete", async () => {
    mock.setHandler((c) => {
      if (c.table === "recipe" && has(c, "insert")) {
        return { data: { id: "r1" }, error: null };
      }
      return { data: null, error: null };
    });
    const id = await insertRecipe(sampleInput());
    expect(id).toBe("r1");
    // recipe → ingredients → steps all inserted, in that order.
    expect(opSequence()).toEqual([
      "recipe.insert",
      "recipe_ingredient.insert",
      "recipe_step.insert",
    ]);
    // The recipe row carries the scalars (servings is the grocery divisor).
    const recInsert = mock.calls.find((c) => c.table === "recipe" && has(c, "insert"));
    expect(recInsert!.chain.find((x) => x.m === "insert")?.args[0]).toMatchObject({
      kitchen_id: "k1",
      title: "Test",
      servings: 4,
      kind: "separable",
      eligible_slots: ["dinner"],
    });
    // No rollback delete on success.
    expect(
      mock.calls.some((c) => c.table === "recipe" && has(c, "delete")),
    ).toBe(false);
  });

  it("compensating-deletes the recipe when a child insert fails", async () => {
    mock.setHandler((c) => {
      if (c.table === "recipe" && has(c, "insert")) {
        return { data: { id: "r1" }, error: null };
      }
      if (c.table === "recipe_ingredient" && has(c, "insert")) {
        return { data: null, error: { message: "ingredient boom" } };
      }
      return { data: null, error: null };
    });
    await expect(insertRecipe(sampleInput())).rejects.toMatchObject({
      message: "ingredient boom",
    });
    // The freshly-created recipe row is deleted (cascade cleans the children).
    const del = mock.calls.find((c) => c.table === "recipe" && has(c, "delete"));
    expect(del).toBeTruthy();
    expect(del!.chain.find((x) => x.m === "eq")?.args).toEqual(["id", "r1"]);
  });
});

describe("updateRecipe (delete-then-insert with rollback)", () => {
  const input = (() => {
    const { kitchenId: _k, ...rest } = sampleInput();
    return rest;
  })();

  it("swaps steps before ingredients and flips the scalars LAST", async () => {
    mock.setHandler((c) => {
      if (has(c, "select")) return { data: [], error: null }; // empty snapshots
      return { data: null, error: null };
    });
    await updateRecipe("r1", input);
    expect(opSequence()).toEqual([
      "recipe_ingredient.select", // snapshot (Promise.all, built first)
      "recipe_step.select", // snapshot
      "recipe_step.delete",
      "recipe_step.insert",
      "recipe_ingredient.delete",
      "recipe_ingredient.insert",
      "recipe.update", // scalars last
    ]);
    // …and the scalar update carries every field (esp. servings, the divisor).
    const upd = mock.calls.find((c) => c.table === "recipe" && has(c, "update"));
    expect(upd!.chain.find((x) => x.m === "update")?.args[0]).toMatchObject({
      title: input.title,
      servings: input.servings,
      kind: input.kind,
      eligible_slots: input.eligibleSlots,
      stated_macros: input.statedMacros,
      source_url: input.sourceUrl,
    });
  });

  it("rolls back to the snapshot and does NOT flip scalars when the ingredient insert fails", async () => {
    let ingInserts = 0;
    mock.setHandler((c) => {
      if (has(c, "select")) return { data: [oldIngRow], error: null };
      if (c.table === "recipe_ingredient" && has(c, "insert")) {
        ingInserts++;
        // First insert (new rows) fails; second insert (rollback) succeeds.
        return ingInserts === 1
          ? { data: null, error: { message: "ing insert boom" } }
          : { data: null, error: null };
      }
      return { data: null, error: null };
    });
    await expect(updateRecipe("r1", input)).rejects.toMatchObject({
      message: "ing insert boom",
    });
    expect(ingInserts).toBe(2); // rollback re-insert fired
    // …and it restored the OLD snapshot rows, not the failed new ones (the whole
    // point of the rollback — a content-blind count check would miss data loss).
    const ingInsertCalls = mock.calls.filter(
      (c) => c.table === "recipe_ingredient" && has(c, "insert"),
    );
    expect(ingInsertCalls[1].chain.find((x) => x.m === "insert")?.args[0]).toEqual([
      { recipe_id: "r1", ...oldIngRow },
    ]);
    // Scalars never updated → old servings/children stay consistent.
    expect(
      mock.calls.some((c) => c.table === "recipe" && has(c, "update")),
    ).toBe(false);
  });

  it("rolls back the steps when the step insert fails (ingredients untouched)", async () => {
    let stepInserts = 0;
    mock.setHandler((c) => {
      if (has(c, "select")) return { data: [{ step_order: 1, text: "old" }], error: null };
      if (c.table === "recipe_step" && has(c, "insert")) {
        stepInserts++;
        return stepInserts === 1
          ? { data: null, error: { message: "step insert boom" } }
          : { data: null, error: null };
      }
      return { data: null, error: null };
    });
    await expect(updateRecipe("r1", input)).rejects.toMatchObject({
      message: "step insert boom",
    });
    expect(stepInserts).toBe(2); // step rollback fired
    // …restoring the OLD steps snapshot, not the failed new steps.
    const stepInsertCalls = mock.calls.filter(
      (c) => c.table === "recipe_step" && has(c, "insert"),
    );
    expect(stepInsertCalls[1].chain.find((x) => x.m === "insert")?.args[0]).toEqual([
      { recipe_id: "r1", step_order: 1, text: "old" },
    ]);
    // Failing at the steps stage → ingredients never touched, scalars never flipped.
    expect(
      mock.calls.some((c) => c.table === "recipe_ingredient" && has(c, "delete")),
    ).toBe(false);
    expect(
      mock.calls.some((c) => c.table === "recipe" && has(c, "update")),
    ).toBe(false);
  });
});
