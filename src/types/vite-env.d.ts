/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional Delivery Preview API key, used when the element's JSON parameters don't contain "previewApiKey". */
  readonly VITE_KONTENT_PREVIEW_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
