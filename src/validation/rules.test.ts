import { describe, expect, it } from "vitest";
import { validateChild, validateParent } from "./rules";
import { expandTerms, type TaxonomyGroup } from "./taxonomy";

const item = (codename: string, type: string) => ({ codename, name: codename.toUpperCase(), type });

// The example from the requirement: X can be linked from A, B and C.
const rules = new Map([
  ["a", new Set(["t1", "t2"])],
  ["b", new Set(["t2", "t3"])],
  ["c", new Set(["t4", "t5"])],
]);

const child = (selectedTerms: string[], parents: ReturnType<typeof item>[], overrides: Partial<Parameters<typeof validateChild>[0]> = {}) =>
  validateChild({
    selectedTerms,
    parents,
    allowedTermsByParentType: rules,
    multipleParents: "all",
    unlistedParentTypes: "ignore",
    whenNotUsed: "valid",
    ...overrides,
  });

describe("validateChild", () => {
  it("accepts allowed terms for a single parent", () => {
    expect(child(["t1"], [item("home", "a")]).isValid).toBe(true);
  });

  it("rejects terms the parent type doesn't allow", () => {
    const result = child(["t3"], [item("home", "a")]);
    expect(result.isValid).toBe(false);
    expect(result.issues).toEqual([{ kind: "termNotAllowedByParent", parent: item("home", "a"), terms: ["t3"] }]);
  });

  it("with multipleParents=all only allows the overlap of all parents", () => {
    const parents = [item("home", "a"), item("blog", "b")];
    expect(child(["t2"], parents).isValid).toBe(true);
    expect(child(["t1"], parents).isValid).toBe(false);
    expect(child([], parents).allowedTerms).toEqual(["t2"]);
  });

  it("with multipleParents=any allows terms that any parent allows", () => {
    const parents = [item("home", "a"), item("blog", "b")];
    const result = child(["t1", "t3"], parents, { multipleParents: "any" });
    expect(result.isValid).toBe(true);
    expect(child(["t4"], parents, { multipleParents: "any" }).issues).toEqual([{ kind: "termNotAllowedByAnyParent", terms: ["t4"] }]);
  });

  it("ignores parents without a rule by default", () => {
    const result = child(["t5"], [item("other", "z")]);
    expect(result.isValid).toBe(true);
    expect(result.allowedTerms).toBeNull();
  });

  it("can reject parents without a rule", () => {
    const result = child(["t1"], [item("other", "z"), item("home", "a")], { unlistedParentTypes: "invalid" });
    expect(result.isValid).toBe(false);
    expect(result.issues).toEqual([{ kind: "unlistedParentType", parent: item("other", "z") }]);
  });

  it("handles items that aren't used anywhere", () => {
    expect(child(["t1"], []).isValid).toBe(true);
    expect(child(["t1"], [], { whenNotUsed: "invalid" }).issues).toEqual([{ kind: "notUsedAnywhere" }]);
  });

  it("counts a parent only once when it references the item twice", () => {
    expect(child(["t3"], [item("home", "a"), item("home", "a")]).issues).toHaveLength(1);
  });
});

describe("validateParent", () => {
  const children = [
    { ...item("cta1", "x"), terms: ["t1"] },
    { ...item("cta2", "x"), terms: ["t2", "t3"] },
    { ...item("other", "y"), terms: null },
  ];

  it("reports every child with terms that aren't allowed", () => {
    const result = validateParent({ children, allowedTerms: new Set(["t1", "t2"]), childContentTypes: null });
    expect(result.isValid).toBe(false);
    expect(result.issues).toEqual([{ kind: "childHasDisallowedTerms", child: item("cta2", "x"), terms: ["t3"] }]);
  });

  it("accepts children with allowed terms and ignores children without the taxonomy element", () => {
    expect(validateParent({ children, allowedTerms: new Set(["t1", "t2", "t3"]), childContentTypes: null }).isValid).toBe(true);
  });

  it("only checks the configured child content types", () => {
    expect(validateParent({ children, allowedTerms: new Set(["t1"]), childContentTypes: ["y"] }).isValid).toBe(true);
  });

  it("is valid without children", () => {
    expect(validateParent({ children: [], allowedTerms: new Set(), childContentTypes: null }).isValid).toBe(true);
  });
});

describe("expandTerms", () => {
  const group: TaxonomyGroup = {
    codename: "g",
    name: "G",
    terms: [
      { codename: "p", name: "P", terms: [{ codename: "p1", name: "P1", terms: [{ codename: "p1a", name: "P1a", terms: [] }] }] },
      { codename: "q", name: "Q", terms: [] },
    ],
  };

  it("keeps terms as they are by default", () => {
    expect([...expandTerms(["p"], group, false)]).toEqual(["p"]);
  });

  it("adds all descendants when includeChildTerms is on", () => {
    expect([...expandTerms(["p", "q"], group, true)]).toEqual(["p", "p1", "p1a", "q"]);
  });
});
