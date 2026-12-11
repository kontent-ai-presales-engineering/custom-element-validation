import { describe, expect, it } from "vitest";
import { parseConfig } from "./config";

describe("parseConfig", () => {
  it("parses a parent mode config with defaults", () => {
    const result = parseConfig({
      mode: "parent",
      previewApiKey: "key",
      linkedItemsElement: "items",
      taxonomyElement: "category",
      allowedTerms: ["a"],
    });
    expect(result).toEqual({
      ok: true,
      config: {
        mode: "parent",
        previewApiKey: "key",
        previewApiUrl: "https://preview-deliver.kontent.ai",
        includeChildTerms: false,
        pollIntervalSeconds: 0,
        taxonomyGroup: null,
        linkedItemsElement: "items",
        taxonomyElement: "category",
        allowedTerms: ["a"],
        childContentTypes: null,
      },
    });
  });

  it("parses a child mode config", () => {
    const result = parseConfig({
      mode: "child",
      previewApiKey: "key",
      taxonomyElement: "category",
      allowedTermsByParentType: { page: ["a", "b"] },
      multipleParents: "any",
    });
    expect(result.ok && result.config.mode === "child" && result.config.multipleParents).toBe("any");
  });

  it("explains what is wrong", () => {
    const result = parseConfig({ mode: "child", taxonomyElement: "", allowedTermsByParentType: [], multipleParents: "some" });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.length).toBe(4);
  });

  it("rejects a missing mode and missing parameters", () => {
    expect(parseConfig(null).ok).toBe(false);
    expect(parseConfig({ previewApiKey: "key" }).ok).toBe(false);
  });
});
