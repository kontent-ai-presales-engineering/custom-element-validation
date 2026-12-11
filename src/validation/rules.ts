/**
 * Pure validation rules. No Kontent.ai or browser dependencies, so they can be unit tested.
 */

export type ItemRef = Readonly<{
  codename: string;
  name: string;
  type: string;
}>;

export type Issue =
  | Readonly<{ kind: "childHasDisallowedTerms"; child: ItemRef; terms: ReadonlyArray<string> }>
  | Readonly<{ kind: "termNotAllowedByParent"; parent: ItemRef; terms: ReadonlyArray<string> }>
  | Readonly<{ kind: "termNotAllowedByAnyParent"; terms: ReadonlyArray<string> }>
  | Readonly<{ kind: "unlistedParentType"; parent: ItemRef }>
  | Readonly<{ kind: "notUsedAnywhere" }>;

export type ValidationResult = Readonly<{
  isValid: boolean;
  issues: ReadonlyArray<Issue>;
  /**
   * Terms an editor may select in the current context.
   * `null` means "no restriction applies" (for example a child item that is not used in any listed parent type).
   */
  allowedTerms: ReadonlyArray<string> | null;
}>;

/* ---------------------------------------------------------------- parent mode */

export type ChildToValidate = ItemRef & Readonly<{
  /** Selected term codenames, or `null` when the child's type has no such taxonomy element. */
  terms: ReadonlyArray<string> | null;
}>;

export type ParentModeInput = Readonly<{
  children: ReadonlyArray<ChildToValidate>;
  allowedTerms: ReadonlySet<string>;
  /** When set, only children of these content types are checked. */
  childContentTypes: ReadonlyArray<string> | null;
}>;

export const validateParent = (input: ParentModeInput): ValidationResult => {
  const issues: Issue[] = input.children
    .filter(child => input.childContentTypes === null || input.childContentTypes.includes(child.type))
    .flatMap(child => {
      const disallowed = (child.terms ?? []).filter(term => !input.allowedTerms.has(term));
      return disallowed.length
        ? [{ kind: "childHasDisallowedTerms" as const, child: toRef(child), terms: disallowed }]
        : [];
    });

  return {
    isValid: issues.length === 0,
    issues,
    allowedTerms: [...input.allowedTerms],
  };
};

/* ----------------------------------------------------------------- child mode */

export type MultipleParentsPolicy = "all" | "any";
export type UnlistedParentTypePolicy = "ignore" | "invalid";
export type NotUsedPolicy = "valid" | "invalid";

export type ChildModeInput = Readonly<{
  selectedTerms: ReadonlyArray<string>;
  parents: ReadonlyArray<ItemRef>;
  allowedTermsByParentType: ReadonlyMap<string, ReadonlySet<string>>;
  multipleParents: MultipleParentsPolicy;
  unlistedParentTypes: UnlistedParentTypePolicy;
  whenNotUsed: NotUsedPolicy;
}>;

export const validateChild = (input: ChildModeInput): ValidationResult => {
  const parents = uniqueBy(input.parents, p => p.codename);
  const listedParents = parents.filter(p => input.allowedTermsByParentType.has(p.type));
  const unlistedParents = parents.filter(p => !input.allowedTermsByParentType.has(p.type));

  const issues: Issue[] = [];

  if (parents.length === 0 && input.whenNotUsed === "invalid") {
    issues.push({ kind: "notUsedAnywhere" });
  }

  if (input.unlistedParentTypes === "invalid") {
    issues.push(...unlistedParents.map(parent => ({ kind: "unlistedParentType" as const, parent })));
  }

  if (listedParents.length === 0) {
    return { isValid: issues.length === 0, issues, allowedTerms: null };
  }

  const allowedPerParent = listedParents.map(parent => ({
    parent,
    allowed: input.allowedTermsByParentType.get(parent.type) ?? new Set<string>(),
  }));

  if (input.multipleParents === "all") {
    for (const { parent, allowed } of allowedPerParent) {
      const disallowed = input.selectedTerms.filter(term => !allowed.has(term));
      if (disallowed.length) {
        issues.push({ kind: "termNotAllowedByParent", parent, terms: disallowed });
      }
    }

    return {
      isValid: issues.length === 0,
      issues,
      allowedTerms: intersection(allowedPerParent.map(p => p.allowed)),
    };
  }

  const union = new Set(allowedPerParent.flatMap(p => [...p.allowed]));
  const disallowed = input.selectedTerms.filter(term => !union.has(term));
  if (disallowed.length) {
    issues.push({ kind: "termNotAllowedByAnyParent", terms: disallowed });
  }

  return { isValid: issues.length === 0, issues, allowedTerms: [...union] };
};

/* -------------------------------------------------------------------- helpers */

const toRef = (item: ItemRef): ItemRef => ({ codename: item.codename, name: item.name, type: item.type });

const intersection = (sets: ReadonlyArray<ReadonlySet<string>>): ReadonlyArray<string> => {
  const [first, ...rest] = sets;
  if (!first) {
    return [];
  }
  return [...first].filter(term => rest.every(set => set.has(term)));
};

const uniqueBy = <T>(items: ReadonlyArray<T>, key: (item: T) => string): ReadonlyArray<T> => {
  const seen = new Set<string>();
  return items.filter(item => {
    const k = key(item);
    if (seen.has(k)) {
      return false;
    }
    seen.add(k);
    return true;
  });
};
