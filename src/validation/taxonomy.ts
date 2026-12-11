export type TaxonomyTerm = Readonly<{
  codename: string;
  name: string;
  terms: ReadonlyArray<TaxonomyTerm>;
}>;

export type TaxonomyGroup = Readonly<{
  codename: string;
  name: string;
  terms: ReadonlyArray<TaxonomyTerm>;
}>;

const flatten = (terms: ReadonlyArray<TaxonomyTerm>): ReadonlyArray<TaxonomyTerm> =>
  terms.flatMap(term => [term, ...flatten(term.terms)]);

const findTerm = (terms: ReadonlyArray<TaxonomyTerm>, codename: string): TaxonomyTerm | null =>
  flatten(terms).find(term => term.codename === codename) ?? null;

/** Map of term codename to display name for every term in the group. */
export const getTermNames = (group: TaxonomyGroup | null): ReadonlyMap<string, string> =>
  new Map(group ? flatten(group.terms).map(term => [term.codename, term.name]) : []);

/**
 * Returns the given term codenames, optionally extended with all their descendant terms.
 * Without a taxonomy group (not loaded yet) the codenames are returned unchanged.
 */
export const expandTerms = (
  codenames: ReadonlyArray<string>,
  group: TaxonomyGroup | null,
  includeChildTerms: boolean,
): ReadonlySet<string> => {
  if (!includeChildTerms || !group) {
    return new Set(codenames);
  }

  return new Set(codenames.flatMap(codename => {
    const term = findTerm(group.terms, codename);
    return term ? flatten([term]).map(t => t.codename) : [codename];
  }));
};

/** Term codenames from a config that do not exist in the taxonomy group (likely typos). */
export const findUnknownTerms = (codenames: ReadonlyArray<string>, group: TaxonomyGroup | null): ReadonlyArray<string> => {
  if (!group) {
    return [];
  }
  const known = getTermNames(group);
  return codenames.filter(codename => !known.has(codename));
};
