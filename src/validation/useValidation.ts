import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Config } from "../customElement/config";
import { type CheckOutcome, runCheck } from "./checks";
import { createPreviewClient } from "./previewClient";
import type { TaxonomyGroup } from "./taxonomy";

export type ValidationState =
  | Readonly<{ status: "checking"; previous: CheckOutcome | null }>
  | Readonly<{ status: "done"; outcome: CheckOutcome; checkedAt: Date }>
  | Readonly<{ status: "error"; message: string; previous: CheckOutcome | null }>;

type Params = Readonly<{
  config: Config;
  environmentId: string;
  itemCodename: string;
  language: string;
}>;

/**
 * Re-check schedule after an edit. Kontent.ai autosaves the item first and the Delivery Preview API
 * then needs a moment to serve the new version, so a single immediate check would often see old data.
 */
const RECHECK_DELAYS_MS: ReadonlyArray<number> = [1500, 4000, 10000];

export const useValidation = ({ config, environmentId, itemCodename, language }: Params) => {
  const [state, setState] = useState<ValidationState>({ status: "checking", previous: null });

  const client = useMemo(
    () => createPreviewClient({ environmentId, apiKey: config.previewApiKey, baseUrl: config.previewApiUrl }),
    [environmentId, config.previewApiKey, config.previewApiUrl],
  );

  const taxonomyCache = useRef(new Map<string, Promise<TaxonomyGroup | null>>());
  const loadTaxonomyGroup = useCallback((codename: string) => {
    const cached = taxonomyCache.current.get(codename);
    if (cached) {
      return cached;
    }
    const promise = client.getTaxonomyGroup(codename).catch(() => {
      taxonomyCache.current.delete(codename);
      return null;
    });
    taxonomyCache.current.set(codename, promise);
    return promise;
  }, [client]);

  const latestRun = useRef(0);
  const check = useCallback(async () => {
    const runId = ++latestRun.current;
    setState(prev => ({ status: "checking", previous: previousOutcome(prev) }));
    try {
      const outcome = await runCheck(config, { client, itemCodename, language, loadTaxonomyGroup });
      if (runId === latestRun.current) {
        setState({ status: "done", outcome, checkedAt: new Date() });
      }
    }
    catch (e) {
      if (runId === latestRun.current) {
        setState(prev => ({
          status: "error",
          message: e instanceof Error ? e.message : String(e),
          previous: previousOutcome(prev),
        }));
      }
    }
  }, [config, client, itemCodename, language, loadTaxonomyGroup]);

  // Keep a stable reference for the callbacks registered with the Custom Elements API (they can't be unregistered).
  const checkRef = useRef(check);
  checkRef.current = check;

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scheduleRechecks = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = RECHECK_DELAYS_MS.map(delay => setTimeout(() => void checkRef.current(), delay));
  }, []);

  // Initial check, and again whenever the inputs change (e.g. the item's codename was edited).
  useEffect(() => {
    void check();
  }, [check]);

  // Re-check after the watched element changes. Observing isn't limited to readable elements, so this also works for taxonomy and linked items elements.
  const watchedElement = config.mode === "parent" ? config.linkedItemsElement : config.taxonomyElement;
  useEffect(() => {
    CustomElement.observeElementChanges([watchedElement], () => scheduleRechecks());
  }, [watchedElement, scheduleRechecks]);

  // Re-check when the editor comes back to the tab (e.g. after editing a linked item in another tab).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void checkRef.current();
      }
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Optional polling.
  useEffect(() => {
    if (!config.pollIntervalSeconds) {
      return;
    }
    const interval = setInterval(() => void checkRef.current(), config.pollIntervalSeconds * 1000);
    return () => clearInterval(interval);
  }, [config.pollIntervalSeconds]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const refresh = useCallback(() => {
    taxonomyCache.current.clear();
    void check();
  }, [check]);

  return { state, refresh };
};

const previousOutcome = (state: ValidationState): CheckOutcome | null =>
  state.status === "done" ? state.outcome : state.previous;
