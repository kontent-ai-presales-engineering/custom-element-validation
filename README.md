# Taxonomy context validator

A [Kontent.ai custom element](https://kontent.ai/learn/docs/custom-elements) that validates the taxonomy terms of a content item **based on where the item is used**.

Typical scenario: a reusable content type (for example *Call to action*) has a taxonomy element. Which terms are valid depends on the content type of the item that links to it:

| Parent content type | Allowed terms in the linked item |
|---|---|
| Landing page | Primary, Secondary |
| Article | Secondary, Tertiary |
| Newsletter | Link, Banner |

Kontent.ai can't limit a taxonomy element's terms per context, and a custom element can't read taxonomy or linked items values through the Custom Elements API. This element solves that by reading the latest content through the Delivery Preview API and showing the result to the editor. Optionally it blocks publishing of invalid combinations.

![Demo of the element in Kontent.ai: a child item shows which values are allowed where it is used, and the parent item reports a linked item with a value that isn't allowed](docs/demo.gif)

*Demo: content type X has a taxonomy with the values 1 to 5 and is linked from content type A, which allows only 1 and 2. Selecting 4 in the X item makes both the child mode element (in X) and the parent mode element (in A) report an invalid combination.*

The element supports two modes. Pick the one that fits your content model; you can also use both.

| | `parent` mode | `child` mode |
|---|---|---|
| Element is placed in | the parent type (Landing page, Article, …) | the reusable child type (Call to action) |
| Rule is stored | in each parent type's element config: "children linked here may use these terms" | in the child type's element config: a map of parent type to allowed terms |
| Checks | every linked child's terms against the allowed terms | the item's own terms against every item it is used in |
| Blocks publishing of | the parent | the child |
| Detects a new invalid combination | immediately, in the parent where it is created | only when the child is opened or re-checked |
| Fits reuse of child items | yes, every parent applies its own rule | partly, see [Multiple parents](#multiple-parents) |

**Recommendation:** prefer `parent` mode. The rule lives where the combination is made (linking an item into a parent), child items stay reusable, and the editor sees the problem at the moment they create it. Use `child` mode when the editor of the child item must be guided while choosing terms, and child items are rarely or never reused across parent types.

## How it works

```
 parent mode                                         child mode
 ───────────                                         ──────────
 Landing page "Home"                                 Call to action "Sign up"
 ├─ CTAs (linked items) ──┐                          ├─ Style (taxonomy): Tertiary
 └─ [validator] ◄─────────┤                          └─ [validator]
      │   Preview API:    │                               │  Preview API:
      │   GET item, depth=1                               │  GET item            → own terms
      │   → children + their terms                        │  GET item/used-in    → parent items
      ▼                                                    ▼
  allowedTerms from config                            allowedTermsByParentType from config
```

1. The element observes the linked items element (`parent` mode) or the taxonomy element (`child` mode) with `CustomElement.observeElementChanges`. Observing works for every element type, reading values doesn't, so the element then loads the current values from the [Delivery Preview API](https://kontent.ai/learn/docs/apis/delivery-api).
2. Because Kontent.ai autosaves first and the Preview API serves the new version shortly after, the element re-checks a few times (after about 1.5, 4 and 10 seconds). It also re-checks when the item is opened, when the editor returns to the browser tab, and optionally on a fixed interval (`pollIntervalSeconds`).
3. `child` mode finds the parent items with the [List items that reference an item](https://kontent.ai/learn/docs/apis/delivery-api/content-items#list-items-that-reference-an-item) (`used-in`) endpoint.
4. The element stores a value only when the combination is valid: `{"valid":true}`. When the combination is invalid, or can't be checked (for example a wrong parameter or a failed Preview API request), it stores nothing (`null`). No timestamp or other details are stored. **Mark the element as required** to block publishing of invalid items: Kontent.ai treats the empty value as a missing required value. If the element isn't required, it only informs the editor.

## Setup

### 1. Run or host the element

Requirements: Node.js 18 or later.

```bash
npm ci
npm run dev       # https://localhost:5173, self-signed certificate
```

Open <https://localhost:5173> once in your browser and accept the certificate, otherwise Kontent.ai can't load the element.

For shared use, build and host the static files on any HTTPS host (Netlify, Vercel, Azure Static Web Apps, GitHub Pages, …):

```bash
npm run build     # output in dist/
```

### 2. Get a Delivery Preview API key

In Kontent.ai go to *Project settings > API keys* and create (or copy) a **Delivery Preview API** key with access to the environment. See [Security](#security) before deciding where to put it.

### 3. Add the custom element to a content type

In the content type, add a **Custom element**:

- **Hosted code URL:** `https://localhost:5173` (or your hosted URL)
- **Parameters:** JSON, see below
- **Required:** on, if invalid combinations must block publishing

You don't need to allow the element to read other elements: it doesn't use `getElementValue`.

#### Parent mode parameters

Add to each parent content type (Landing page, Article, …) with its own `allowedTerms`:

```json
{
  "mode": "parent",
  "previewApiKey": "<Delivery Preview API key>",
  "linkedItemsElement": "calls_to_action",
  "taxonomyElement": "style",
  "allowedTerms": ["primary", "secondary"]
}
```

#### Child mode parameters

Add once to the child content type (Call to action):

```json
{
  "mode": "child",
  "previewApiKey": "<Delivery Preview API key>",
  "taxonomyElement": "style",
  "allowedTermsByParentType": {
    "landing_page": ["primary", "secondary"],
    "article": ["secondary", "tertiary"],
    "newsletter": ["link", "banner"]
  },
  "multipleParents": "all"
}
```

### Parameter reference

All codenames are Kontent.ai codenames (content types, elements, taxonomy terms).

| Parameter | Mode | Required | Default | Description |
|---|---|---|---|---|
| `mode` | both | yes | | `"parent"` or `"child"`. |
| `previewApiKey` | both | yes* | | Delivery Preview API key. *Can be left out when the app is built with `VITE_KONTENT_PREVIEW_API_KEY`. |
| `previewApiUrl` | both | no | `https://preview-deliver.kontent.ai` | Base URL of the Preview API. |
| `includeChildTerms` | both | no | `false` | When `true`, allowing a term also allows all its descendant terms. |
| `taxonomyGroup` | both | no | detected | Taxonomy group codename. Only used to show term names when it can't be detected (for example a parent without linked items). |
| `pollIntervalSeconds` | both | no | `0` | Re-check every N seconds (minimum 5). `0` disables polling. |
| `linkedItemsElement` | parent | yes | | Linked items element, or rich text element with components or linked items, that holds the children. |
| `taxonomyElement` | both | yes | | Parent mode: taxonomy element in the **child** items. Child mode: taxonomy element in **this** item. |
| `allowedTerms` | parent | yes | | Terms the children may use when linked from this content type. An empty array allows none. |
| `childContentTypes` | parent | no | all | Only check children of these content types. Children without the taxonomy element are always skipped. |
| `allowedTermsByParentType` | child | yes | | Object of parent content type codename to allowed term codenames. |
| `multipleParents` | child | no | `"all"` | Item used in several parents: `"all"` = every term must be allowed by **every** parent; `"any"` = by **at least one** parent. |
| `unlistedParentTypes` | child | no | `"ignore"` | Parents whose type isn't in `allowedTermsByParentType`: `"ignore"` them, or treat them as `"invalid"`. |
| `whenNotUsed` | child | no | `"valid"` | Item not used anywhere: `"valid"`, or `"invalid"` to force it to be used before publishing. |

An empty taxonomy selection is always valid. Use the taxonomy element's own *required* or term count limit for that.

If a parameter is missing or wrong, the element shows what to fix. Term codenames that don't exist in the taxonomy group are reported as a warning.

## Behaviour and limitations

### Multiple parents

In `child` mode a reusable item can be used in parents with different rules. With `"multipleParents": "all"` only the overlap is allowed: an item used in a Landing page (Primary, Secondary) and an Article (Secondary, Tertiary) may only use *Secondary*. If there is no overlap, the item can't be valid in all places at once. This is a content modelling decision, not a technical one; `parent` mode avoids it, because each parent judges its own children.

### When is the result updated?

The stored result is only updated while someone has the item open in the editor. Changes elsewhere aren't pushed to it:

- `parent` mode: if someone later changes the terms of a linked child, the parent keeps its last result until the parent is opened again.
- `child` mode: if someone links the child into another parent, the child keeps its last result until the child is opened again.

If you need a guarantee for all content, add a server-side check, for example a webhook on publish that runs the same rules (the logic in `src/validation/rules.ts` has no browser dependencies and can be reused).

### Other notes

- **Preview delay.** Right after an edit the Preview API can briefly return the previous version. The element re-checks automatically; to force a check, switch to another tab and back, or reload the item.
- **What counts as "used in".** The `used-in` endpoint includes items that link the item in a linked items element, insert it in rich text, or hyperlink it in rich text.
- **Languages.** Checks run per language variant, using the variant open in the editor. Language fallbacks aren't applied to `used-in`.
- **Components.** In `parent` mode, components in a rich text `linkedItemsElement` are checked too. The element can't be placed *inside* a component (the Custom Elements API gives a component the context of its parent item).
- **Read-only.** When the item is published or the user can't edit it, the element still shows the result but doesn't change the stored value.
- **Paging.** `used-in` results are paged; the element follows up to 50 pages.

## Security

The Delivery Preview API key gives **read access to all content in the environment, including unpublished content**. Wherever you put it, the browser of every editor who opens an item with this element can read it:

- In the element parameters: also visible to everyone who can edit the content type.
- In the build (`VITE_KONTENT_PREVIEW_API_KEY` in a `.env` file at build time): embedded in the JavaScript, readable by anyone who can open the hosted URL.

Mitigations: use a dedicated key that you can revoke, keep the hosting URL non-public (for example behind your SSO or IP allowlist), and limit who can edit content types. For stricter requirements, put a small proxy (serverless function) in front of the Preview API that holds the key and only answers the three calls this element makes.

## Development

```bash
npm run dev        # dev server with HTTPS
npm test           # unit tests (vitest) for the rules and the config parser
npm run lint
npm run build      # type check + production build in dist/
```

| Path | Purpose |
|---|---|
| `src/customElement/config.ts` | Parameter parsing, defaults and error messages |
| `src/customElement/CustomElementContext.tsx` | Custom Elements API wrapper (from the starter), dynamic height |
| `src/validation/rules.ts` | Pure validation rules for both modes |
| `src/validation/checks.ts` | Loads data and runs the rules |
| `src/validation/previewClient.ts` | Minimal Delivery Preview API client (no SDK) |
| `src/validation/useValidation.ts` | When to re-check (changes, focus, polling) |
| `src/components/ValidationView.tsx` | The UI shown to editors |

Based on [kontent-ai/custom-element-starter-react](https://github.com/kontent-ai/custom-element-starter-react). Custom Elements API reference: <https://kontent.ai/learn/docs/apis/custom-elements-js-api>.

## License

MIT, see [LICENSE.md](LICENSE.md).
