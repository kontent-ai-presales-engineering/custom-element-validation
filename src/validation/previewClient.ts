import type { TaxonomyGroup, TaxonomyTerm } from "./taxonomy";

/**
 * Minimal Delivery Preview API client (fetch based, no SDK) for the few calls this element needs.
 * Docs: https://kontent.ai/learn/docs/apis/delivery-api
 */

export type PreviewClientOptions = Readonly<{
  environmentId: string;
  apiKey: string;
  baseUrl: string;
}>;

type SystemJson = Readonly<{
  codename: string;
  name: string;
  type: string;
  language?: string;
}>;

type ElementJson = Readonly<{
  type: string;
  name?: string;
  value?: unknown;
  taxonomy_group?: string;
  modular_content?: ReadonlyArray<string>;
}>;

export type DeliveryItem = Readonly<{
  system: SystemJson;
  elements: Readonly<Record<string, ElementJson | undefined>>;
}>;

type ItemResponse = Readonly<{
  item: DeliveryItem;
  modular_content: Readonly<Record<string, DeliveryItem | undefined>>;
}>;

type UsedInResponse = Readonly<{
  items: ReadonlyArray<Readonly<{ system: SystemJson }>>;
}>;

type TaxonomyJson = Readonly<{
  system: Readonly<{ codename: string; name: string }>;
  terms: ReadonlyArray<TaxonomyTermJson>;
}>;

type TaxonomyTermJson = Readonly<{
  codename: string;
  name: string;
  terms: ReadonlyArray<TaxonomyTermJson>;
}>;

export class PreviewApiError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message);
    this.name = "PreviewApiError";
  }
}

export const createPreviewClient = (options: PreviewClientOptions) => {
  const root = `${options.baseUrl}/${encodeURIComponent(options.environmentId)}`;

  const request = async (path: string, extraHeaders: Readonly<Record<string, string>> = {}): Promise<Response> => {
    let response: Response;
    try {
      response = await fetch(`${root}${path}`, {
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          // Ask the API for the latest content instead of a possibly stale cached response.
          "X-KC-Wait-For-Loading-New-Content": "true",
          ...extraHeaders,
        },
        cache: "no-store",
      });
    }
    catch (e) {
      throw new PreviewApiError(`Could not reach the Delivery Preview API (${e instanceof Error ? e.message : String(e)}).`, null);
    }

    if (response.status === 401 || response.status === 403) {
      throw new PreviewApiError("The Delivery Preview API key was rejected. Check \"previewApiKey\" and that it belongs to this environment.", response.status);
    }
    return response;
  };

  const readJson = async <T>(response: Response, what: string): Promise<T> => {
    if (!response.ok) {
      throw new PreviewApiError(`Loading ${what} failed with HTTP ${response.status}.`, response.status);
    }
    return await response.json() as T;
  };

  return {
    /** Gets an item (and its linked items up to `depth`) in the latest version. Returns null when it doesn't exist (yet). */
    getItem: async (
      codename: string,
      language: string,
      elements: ReadonlyArray<string>,
      depth: number,
    ): Promise<ItemResponse | null> => {
      const query = new URLSearchParams({ language, depth: String(depth) });
      if (elements.length) {
        query.set("elements", elements.join(","));
      }
      const response = await request(`/items/${encodeURIComponent(codename)}?${query.toString()}`);
      if (response.status === 404) {
        return null;
      }
      return readJson<ItemResponse>(response, `item "${codename}"`);
    },

    /** Lists items that reference the given item (linked items, rich text components and links), all pages. */
    getUsedIn: async (codename: string, language: string): Promise<ReadonlyArray<SystemJson>> => {
      const query = new URLSearchParams({ "system.language": language });
      const result: SystemJson[] = [];
      let continuation: string | null = null;
      let pages = 0;

      do {
        const response: Response = await request(
          `/items/${encodeURIComponent(codename)}/used-in?${query.toString()}`,
          continuation ? { "X-Continuation": continuation } : {},
        );
        if (response.status === 404) {
          return result;
        }
        const body = await readJson<UsedInResponse>(response, `usage of "${codename}"`);
        result.push(...body.items.map(i => i.system));
        continuation = response.headers.get("X-Continuation");
        pages++;
      } while (continuation && pages < 50);

      return result;
    },

    getTaxonomyGroup: async (codename: string): Promise<TaxonomyGroup | null> => {
      const response = await request(`/taxonomies/${encodeURIComponent(codename)}`);
      if (response.status === 404) {
        return null;
      }
      const body = await readJson<TaxonomyJson>(response, `taxonomy group "${codename}"`);
      return { codename: body.system.codename, name: body.system.name, terms: body.terms.map(mapTerm) };
    },
  };
};

export type PreviewClient = ReturnType<typeof createPreviewClient>;

const mapTerm = (term: TaxonomyTermJson): TaxonomyTerm => ({
  codename: term.codename,
  name: term.name,
  terms: term.terms.map(mapTerm),
});

/** Selected term codenames of a taxonomy element, or null when the element is missing or isn't a taxonomy element. */
export const readTaxonomyValue = (item: DeliveryItem, elementCodename: string): ReadonlyArray<string> | null => {
  const element = item.elements[elementCodename];
  if (!element || element.type !== "taxonomy" || !Array.isArray(element.value)) {
    return null;
  }
  return (element.value as ReadonlyArray<Readonly<{ codename: string }>>).map(term => term.codename);
};

/** Codenames of items referenced by a linked items element or (components and items in) a rich text element. */
export const readReferencedItems = (item: DeliveryItem, elementCodename: string): ReadonlyArray<string> | null => {
  const element = item.elements[elementCodename];
  if (!element) {
    return null;
  }
  if (element.type === "modular_content" && Array.isArray(element.value)) {
    return element.value as ReadonlyArray<string>;
  }
  if (element.type === "rich_text") {
    return element.modular_content ?? [];
  }
  return null;
};
