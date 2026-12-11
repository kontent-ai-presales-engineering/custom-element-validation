import React, { useContext, useEffect, useMemo, useRef } from "react";
import { ReactNode, useState } from "react";
import { Config, parseConfig } from "./config";
import { Value, parseValue } from "./value";

// hooks are only ever used in the react tree so this is fine
/* eslint-disable react-refresh/only-export-components */
export const useConfig = () => useContext(Context).config;

export const useValue = () => [useContext(Context).value, useContext(Context).setValue] as const;

export const useIsDisabled = () => useContext(Context).isDisabled;

export const useEnvironmentId = () => useContext(Context).environmentId;

export const useItemInfo = () => useContext(Context).item;

export const useVariantInfo = () => useContext(Context).variant;
/* eslint-enable react-refresh/only-export-components */

type CustomElementContext = Readonly<{
  config: Config;
  value: Value | null;
  setValue: (newValue: Value | null) => void;
  isDisabled: boolean;
  environmentId: string;
  item: ItemInfo;
  variant: Readonly<{
    id: string;
    codename: string;
  }>;
}>;

type ItemInfo = Readonly<{
  id: string;
}> & ItemChangedDetails;

type CustomElementContextProps = Readonly<{
  children: ReactNode;
}>;

export const CustomElementContext = (props: CustomElementContextProps) => {
  const [isDisabled, setIsDisabled] = useState(false);
  const [value, setValue] = useState<Value | null | typeof specialMissingValue>(specialMissingValue);
  const [config, setConfig] = useState<Config | typeof specialMissingValue>(specialMissingValue);
  const [configErrors, setConfigErrors] = useState<ReadonlyArray<string> | null>(null);
  const [environmentId, setEnvironmentId] = useState<string | null>(null);
  const [item, setItem] = useState<ItemInfo | null>(null);
  const [variant, setVariant] = useState<Readonly<{ id: string; codename: string }> | null>(null);

  const context = useMemo(() => {
    if (config === specialMissingValue || value === specialMissingValue || !environmentId || !item || !variant) {
      return null;
    }
    return {
      config,
      value,
      setValue: (newValue: Value | null) => {
        const serializedValue = newValue === null ? null : JSON.stringify(newValue);
        CustomElement.setValue(serializedValue);
        setValue(newValue);
      },
      isDisabled,
      environmentId,
      item,
      variant,
    };
  }, [config, value, isDisabled, environmentId, item, variant]);

  useEffect(() => {
    CustomElement.init((element, context) => {
      const parsedConfig = parseConfig(element.config);
      if (!parsedConfig.ok) {
        setConfigErrors(parsedConfig.errors);
        return;
      }
      const parsedValue = parseValue(element.value);
      if (parsedValue === "invalidValue") {
        console.warn(`Custom element received invalid value "${element.value}". Treating it as a missing value.`);
      }

      setValue(parsedValue === "invalidValue" ? null : parsedValue);
      setConfig(parsedConfig.config);
      setIsDisabled(element.disabled);
      setEnvironmentId(context.projectId);
      setItem(context.item);
      setVariant(context.variant);
    });
  }, []);

  useEffect(() => {
    CustomElement.observeItemChanges(i => setItem(prev => prev && ({ ...prev, ...i })));
  }, []);

  useEffect(() => {
    CustomElement.onDisabledChanged(setIsDisabled);
  }, []);

  const rootRef = useRef<HTMLDivElement>(null);
  useDynamicHeight(rootRef);

  return (
    <div ref={rootRef} className="tcv-root">
      {configErrors
        ? <ConfigErrors errors={configErrors} />
        : context
          ? <Context.Provider value={context}>{props.children}</Context.Provider>
          : <p className="tcv-muted">Loading…</p>}
    </div>
  );
};

const ConfigErrors = ({ errors }: Readonly<{ errors: ReadonlyArray<string> }>) => (
  <div className="tcv-panel tcv-panel--warning" role="alert">
    <strong>This element is not configured correctly.</strong>
    <ul>
      {errors.map(error => <li key={error}>{error}</li>)}
    </ul>
    <p className="tcv-muted">Fix the JSON parameters of this custom element in the content type.</p>
  </div>
);

const Context = React.createContext<CustomElementContext>({
  value: null,
  variant: { id: "", codename: "" },
  item: {
    id: "",
    codename: "",
    name: "",
    collection: { id: "" },
  },
  environmentId: "",
  config: {} as Config,
  isDisabled: true,
  setValue: () => { },
});

/** Keeps the iframe height in sync with the rendered content. */
const useDynamicHeight = (ref: React.RefObject<HTMLElement>) => {
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    let lastHeight = 0;
    const update = () => {
      const height = Math.max(Math.ceil(element.getBoundingClientRect().height), 40);
      if (height !== lastHeight) {
        lastHeight = height;
        CustomElement.setHeight(height);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
};

const specialMissingValue = "This value is special and indicates that a value is missing. This allows having undefined and null as valid values." as const;
