import type { MultipleParentsPolicy, NotUsedPolicy, UnlistedParentTypePolicy } from "../validation/rules";

type CommonConfig = Readonly<{
  /** Delivery Preview API key. Optional when VITE_KONTENT_PREVIEW_API_KEY is set at build time. */
  previewApiKey: string;
  /** Base URL of the Delivery Preview API. */
  previewApiUrl: string;
  /** When true, allowing a term also allows all of its child terms. */
  includeChildTerms: boolean;
  /** Re-check periodically. 0 disables polling. */
  pollIntervalSeconds: number;
  /** Optional taxonomy group codename, used to show term names when it can't be detected from content. */
  taxonomyGroup: string | null;
}>;

export type ParentModeConfig = CommonConfig & Readonly<{
  mode: "parent";
  /** Linked items or rich text element in this item that holds the child items. */
  linkedItemsElement: string;
  /** Taxonomy element in the child items. */
  taxonomyElement: string;
  /** Terms the child items may use when they are linked from this content type. */
  allowedTerms: ReadonlyArray<string>;
  /** Optional: only check children of these content types. */
  childContentTypes: ReadonlyArray<string> | null;
}>;

export type ChildModeConfig = CommonConfig & Readonly<{
  mode: "child";
  /** Taxonomy element in this item. */
  taxonomyElement: string;
  /** Allowed terms per parent content type codename. */
  allowedTermsByParentType: Readonly<Record<string, ReadonlyArray<string>>>;
  multipleParents: MultipleParentsPolicy;
  unlistedParentTypes: UnlistedParentTypePolicy;
  whenNotUsed: NotUsedPolicy;
}>;

export type Config = ParentModeConfig | ChildModeConfig;

export type ConfigParseResult =
  | Readonly<{ ok: true; config: Config }>
  | Readonly<{ ok: false; errors: ReadonlyArray<string> }>;

const DEFAULT_PREVIEW_API_URL = "https://preview-deliver.kontent.ai";

export const parseConfig = (raw: Readonly<Record<string, unknown>> | null): ConfigParseResult => {
  if (raw === null || typeof raw !== "object") {
    return { ok: false, errors: ["The element has no JSON parameters. Add them in the content type, see the README."] };
  }

  const errors: string[] = [];
  const str = (key: string, required: boolean): string => {
    const value = raw[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
    if (required || value !== undefined) {
      errors.push(`"${key}" must be a non-empty string.`);
    }
    return "";
  };
  const strArray = (key: string, required: boolean): ReadonlyArray<string> | null => {
    const value = raw[key];
    if (value === undefined && !required) {
      return null;
    }
    if (Array.isArray(value) && value.every(v => typeof v === "string")) {
      return value as ReadonlyArray<string>;
    }
    errors.push(`"${key}" must be an array of strings (term or content type codenames).`);
    return [];
  };
  const oneOf = <T extends string>(key: string, options: ReadonlyArray<T>, fallback: T): T => {
    const value = raw[key];
    if (value === undefined) {
      return fallback;
    }
    if (typeof value === "string" && (options as ReadonlyArray<string>).includes(value)) {
      return value as T;
    }
    errors.push(`"${key}" must be one of: ${options.map(o => `"${o}"`).join(", ")}.`);
    return fallback;
  };

  const buildTimeKey = (import.meta.env.VITE_KONTENT_PREVIEW_API_KEY as string | undefined) ?? "";
  const previewApiKey = typeof raw.previewApiKey === "string" && raw.previewApiKey.trim()
    ? raw.previewApiKey.trim()
    : buildTimeKey.trim();
  if (!previewApiKey) {
    errors.push(`"previewApiKey" is missing. Add a Delivery Preview API key to the JSON parameters or set VITE_KONTENT_PREVIEW_API_KEY when building.`);
  }

  const pollIntervalSeconds = raw.pollIntervalSeconds === undefined ? 0 : Number(raw.pollIntervalSeconds);
  if (!Number.isFinite(pollIntervalSeconds) || pollIntervalSeconds < 0) {
    errors.push(`"pollIntervalSeconds" must be 0 or a positive number.`);
  }
  if (raw.includeChildTerms !== undefined && typeof raw.includeChildTerms !== "boolean") {
    errors.push(`"includeChildTerms" must be true or false.`);
  }

  const common: CommonConfig = {
    previewApiKey,
    previewApiUrl: (str("previewApiUrl", false) || DEFAULT_PREVIEW_API_URL).replace(/\/+$/, ""),
    includeChildTerms: raw.includeChildTerms === true,
    pollIntervalSeconds: Number.isFinite(pollIntervalSeconds) && pollIntervalSeconds > 0 ? Math.max(pollIntervalSeconds, 5) : 0,
    taxonomyGroup: str("taxonomyGroup", false) || null,
  };

  const mode = raw.mode;
  if (mode === "parent") {
    const config: ParentModeConfig = {
      ...common,
      mode,
      linkedItemsElement: str("linkedItemsElement", true),
      taxonomyElement: str("taxonomyElement", true),
      allowedTerms: strArray("allowedTerms", true) ?? [],
      childContentTypes: strArray("childContentTypes", false),
    };
    return errors.length ? { ok: false, errors } : { ok: true, config };
  }

  if (mode === "child") {
    const rules = raw.allowedTermsByParentType;
    const isRules = typeof rules === "object" && rules !== null && !Array.isArray(rules)
      && Object.values(rules).every(v => Array.isArray(v) && v.every(t => typeof t === "string"));
    if (!isRules) {
      errors.push(`"allowedTermsByParentType" must be an object that maps parent content type codenames to arrays of term codenames.`);
    }
    const config: ChildModeConfig = {
      ...common,
      mode,
      taxonomyElement: str("taxonomyElement", true),
      allowedTermsByParentType: isRules ? rules as Record<string, ReadonlyArray<string>> : {},
      multipleParents: oneOf("multipleParents", ["all", "any"] as const, "all"),
      unlistedParentTypes: oneOf("unlistedParentTypes", ["ignore", "invalid"] as const, "ignore"),
      whenNotUsed: oneOf("whenNotUsed", ["valid", "invalid"] as const, "valid"),
    };
    return errors.length ? { ok: false, errors } : { ok: true, config };
  }

  return { ok: false, errors: [`"mode" must be "parent" or "child".`, ...errors] };
};
