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

  const state = useValidation({
    config,
    environmentId,
    itemCodename: item.codename,
    language: variant.codename,
  });

  // Store a value only when the combination is confirmed valid; store nothing (null) when it is invalid
  // or can't be checked. A required element then blocks publishing until the check passes.
  useEffect(() => {
    if (state.status === "checking" || isDisabled) {
      return;
    }
    const isValid = state.status === "done" && state.outcome.result.isValid && !state.outcome.hasSetupProblem;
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
    />
  );
};

IntegrationApp.displayName = "IntegrationApp";
