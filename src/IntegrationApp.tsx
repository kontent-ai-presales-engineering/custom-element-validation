import { useEffect } from "react";
import {
  useConfig,
  useEnvironmentId,
  useIsDisabled,
  useItemInfo,
  useValue,
  useVariantInfo,
} from "./customElement/CustomElementContext";
import { VALID_VALUE } from "./customElement/value";
import { ValidationView } from "./components/ValidationView";
import { useValidation } from "./validation/useValidation";

export const IntegrationApp = () => {
  const config = useConfig();
  const environmentId = useEnvironmentId();
  const item = useItemInfo();
  const variant = useVariantInfo();
  const isDisabled = useIsDisabled();
  const [value, setValue] = useValue();

  const { state, refresh } = useValidation({
    config,
    environmentId,
    itemCodename: item.codename,
    language: variant.codename,
  });

  // Store the outcome: a value when valid, empty (null) when not. A required element then blocks publishing.
  useEffect(() => {
    if (state.status !== "done" || isDisabled) {
      return;
    }
    const isValid = state.outcome.result.isValid && !state.outcome.hasSetupProblem;
    const desired = isValid ? VALID_VALUE : null;
    if (JSON.stringify(desired) !== JSON.stringify(value)) {
      setValue(desired);
    }
  }, [state, isDisabled, value, setValue]);

  return (
    <ValidationView
      mode={config.mode}
      state={state}
      isDisabled={isDisabled}
      onRefresh={refresh}
    />
  );
};

IntegrationApp.displayName = "IntegrationApp";
