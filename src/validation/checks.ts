import type { ChildModeConfig, Config, ParentModeConfig } from "../customElement/config";
import { type DeliveryItem, type PreviewClient, readReferencedItems, readTaxonomyValue } from "./previewClient";
import { type ItemRef, type ValidationResult, validateChild, validateParent } from "./rules";
import { type TaxonomyGroup, expandTerms, findUnknownTerms, getTermNames } from "./taxonomy";

export type CheckContext = Readonly<{
  client: PreviewClient;
  itemCodename: string;
  language: string;
  /** Returns a (cached) taxonomy group. */
  loadTaxonomyGroup: (codename: string) => Promise<TaxonomyGroup | null>;
}>;

export type CheckOutcome = Readonly<{
  result: ValidationResult;
  termNames: ReadonlyMap<string, string>;
  /** Problems with the setup (typos in codenames and the like), shown to the editor but not blocking. */
  warnings: ReadonlyArray<string>;
  /** True when the setup is broken in a way that makes the result unreliable (e.g. a missing element). */
  hasSetupProblem: boolean;
  /** Parent mode: the checked child items. */
  children: ReadonlyArray<ItemRef & Readonly<{ terms: ReadonlyArray<string> | null }>> | null;
  /** Child mode: the items this item is used in, and its own selected terms. */
  parents: ReadonlyArray<ItemRef> | null;
  selectedTerms: ReadonlyArray<string> | null;
}>;

export const runCheck = (config: Config, ctx: CheckContext): Promise<CheckOutcome> =>
  config.mode === "parent" ? runParentCheck(config, ctx) : runChildCheck(config, ctx);

const runParentCheck = async (config: ParentModeConfig, ctx: CheckContext): Promise<CheckOutcome> => {
  const warnings: string[] = [];
  const response = await ctx.client.getItem(
    ctx.itemCodename,
    ctx.language,
    [config.linkedItemsElement, config.taxonomyElement],
    1,
  );

  const referenced = response ? readReferencedItems(response.item, config.linkedItemsElement) : [];
  const hasSetupProblem = response !== null && referenced === null;
  if (hasSetupProblem) {
    warnings.push(`This content type has no linked items or rich text element "${config.linkedItemsElement}". Check "linkedItemsElement".`);
  }

  const children = (referenced ?? [])
    .map(codename => response?.modular_content[codename])
    .filter((child): child is DeliveryItem => child !== undefined)
    .map(child => ({
      codename: child.system.codename,
      name: child.system.name,
      type: child.system.type,
      terms: readTaxonomyValue(child, config.taxonomyElement),
    }));

  const groupCodename = config.taxonomyGroup ?? findTaxonomyGroup(Object.values(response?.modular_content ?? {}), config.taxonomyElement);
  const group = groupCodename ? await ctx.loadTaxonomyGroup(groupCodename) : null;

  warnings.push(...unknownTermWarnings(config.allowedTerms, group));

  const result = validateParent({
    children,
    allowedTerms: expandTerms(config.allowedTerms, group, config.includeChildTerms),
    childContentTypes: config.childContentTypes,
  });

  return { result, termNames: getTermNames(group), warnings, hasSetupProblem, children, parents: null, selectedTerms: null };
};

const runChildCheck = async (config: ChildModeConfig, ctx: CheckContext): Promise<CheckOutcome> => {
  const warnings: string[] = [];

  const [response, usedIn] = await Promise.all([
    ctx.client.getItem(ctx.itemCodename, ctx.language, [config.taxonomyElement], 0),
    ctx.client.getUsedIn(ctx.itemCodename, ctx.language),
  ]);

  const selectedTerms = response ? readTaxonomyValue(response.item, config.taxonomyElement) : [];
  const hasSetupProblem = selectedTerms === null;
  if (hasSetupProblem) {
    warnings.push(`This content type has no taxonomy element "${config.taxonomyElement}". Check "taxonomyElement".`);
  }

  const parents: ReadonlyArray<ItemRef> = usedIn
    .filter(parent => parent.codename !== ctx.itemCodename)
    .map(parent => ({ codename: parent.codename, name: parent.name, type: parent.type }));

  const groupCodename = config.taxonomyGroup ?? (response ? findTaxonomyGroup([response.item], config.taxonomyElement) : null);
  const group = groupCodename ? await ctx.loadTaxonomyGroup(groupCodename) : null;

  const configuredTerms = Object.values(config.allowedTermsByParentType).flat();
  warnings.push(...unknownTermWarnings(configuredTerms, group));

  const allowedTermsByParentType = new Map(
    Object.entries(config.allowedTermsByParentType)
      .map(([type, terms]) => [type, expandTerms(terms, group, config.includeChildTerms)] as const),
  );

  const result = validateChild({
    selectedTerms: selectedTerms ?? [],
    parents,
    allowedTermsByParentType,
    multipleParents: config.multipleParents,
    unlistedParentTypes: config.unlistedParentTypes,
    whenNotUsed: config.whenNotUsed,
  });

  return { result, termNames: getTermNames(group), warnings, hasSetupProblem, children: null, parents, selectedTerms: selectedTerms ?? [] };
};

const findTaxonomyGroup = (items: ReadonlyArray<DeliveryItem | undefined>, elementCodename: string): string | null =>
  items
    .map(item => item?.elements[elementCodename])
    .find(element => element?.type === "taxonomy" && element.taxonomy_group)
    ?.taxonomy_group ?? null;

const unknownTermWarnings = (codenames: ReadonlyArray<string>, group: TaxonomyGroup | null): ReadonlyArray<string> => {
  const unknown = [...new Set(findUnknownTerms(codenames, group))];
  return unknown.length && group
    ? [`The configuration mentions terms that don't exist in taxonomy group "${group.name}": ${unknown.join(", ")}.`]
    : [];
};
