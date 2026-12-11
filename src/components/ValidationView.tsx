import type { CheckOutcome } from "../validation/checks";
import type { Issue, ItemRef } from "../validation/rules";
import type { ValidationState } from "../validation/useValidation";

type Props = Readonly<{
  mode: "parent" | "child";
  state: ValidationState;
  isDisabled: boolean;
  onRefresh: () => void;
}>;

export const ValidationView = ({ mode, state, isDisabled, onRefresh }: Props) => {
  const outcome = state.status === "done" ? state.outcome : state.previous;

  return (
    <div className="tcv-panel" aria-live="polite">
      <StatusLine state={state} outcome={outcome} />

      {state.status === "error" && (
        <p className="tcv-error">{state.message}</p>
      )}

      {outcome && (
        <>
          {outcome.result.issues.length > 0 && (
            <ul className="tcv-issues">
              {outcome.result.issues.map((issue, i) => (
                <li key={i}>{describeIssue(issue, outcome.termNames)}</li>
              ))}
            </ul>
          )}
          {mode === "parent" ? <ParentDetails outcome={outcome} /> : <ChildDetails outcome={outcome} />}
          {outcome.warnings.length > 0 && (
            <ul className="tcv-warnings">
              {outcome.warnings.map(warning => <li key={warning}>{warning}</li>)}
            </ul>
          )}
        </>
      )}

      <div className="tcv-footer">
        <span className="tcv-muted">
          {state.status === "done" && `Checked at ${state.checkedAt.toLocaleTimeString()}`}
          {state.status === "checking" && "Checking…"}
          {isDisabled && " · Read-only, the result isn't saved."}
        </span>
        <button
          type="button"
          className="tcv-button"
          onClick={onRefresh}
          disabled={state.status === "checking"}
        >
          Check again
        </button>
      </div>
    </div>
  );
};

const StatusLine = ({ state, outcome }: Readonly<{ state: ValidationState; outcome: CheckOutcome | null }>) => {
  if (!outcome) {
    return state.status === "error"
      ? <p className="tcv-status tcv-status--unknown">Could not validate</p>
      : <p className="tcv-status tcv-status--unknown">Checking…</p>;
  }
  if (outcome.hasSetupProblem) {
    return <p className="tcv-status tcv-status--unknown">Could not validate</p>;
  }
  return outcome.result.isValid
    ? <p className="tcv-status tcv-status--valid"><span aria-hidden>✓</span> Valid combination</p>
    : <p className="tcv-status tcv-status--invalid"><span aria-hidden>✕</span> Invalid combination</p>;
};

const ParentDetails = ({ outcome }: Readonly<{ outcome: CheckOutcome }>) => {
  const children = outcome.children ?? [];
  return (
    <dl className="tcv-details">
      <dt>Allowed in linked items</dt>
      <dd>{formatTerms(outcome.result.allowedTerms ?? [], outcome.termNames) || "No terms"}</dd>
      <dt>Checked items</dt>
      <dd>
        {children.length
          ? children.map(child => `${child.name} (${formatTerms(child.terms ?? [], outcome.termNames) || "no terms"})`).join(", ")
          : "No linked items yet"}
      </dd>
    </dl>
  );
};

const ChildDetails = ({ outcome }: Readonly<{ outcome: CheckOutcome }>) => {
  const parents = outcome.parents ?? [];
  const allowed = outcome.result.allowedTerms;
  return (
    <dl className="tcv-details">
      <dt>Used in</dt>
      <dd>{parents.length ? parents.map(formatItem).join(", ") : "Not used in any item yet"}</dd>
      <dt>Allowed here</dt>
      <dd>
        {allowed === null
          ? "Any term (no rule applies)"
          : formatTerms(allowed, outcome.termNames) || "No term fits every item this item is used in"}
      </dd>
    </dl>
  );
};

const describeIssue = (issue: Issue, names: ReadonlyMap<string, string>): string => {
  switch (issue.kind) {
    case "childHasDisallowedTerms":
      return `"${issue.child.name}" uses ${formatTerms(issue.terms, names)}, which ${verb(issue.terms)} not allowed here.`;
    case "termNotAllowedByParent":
      return `${formatTerms(issue.terms, names)} ${verb(issue.terms)} not allowed in ${formatItem(issue.parent)}.`;
    case "termNotAllowedByAnyParent":
      return `${formatTerms(issue.terms, names)} ${verb(issue.terms)} not allowed by any item this item is used in.`;
    case "unlistedParentType":
      return `${formatItem(issue.parent)} has no rule for its content type, and items without a rule aren't allowed.`;
    case "notUsedAnywhere":
      return "This item must be used in at least one other item.";
  }
};

const formatTerms = (codenames: ReadonlyArray<string>, names: ReadonlyMap<string, string>): string =>
  codenames.map(codename => names.get(codename) ?? codename).join(", ");

const formatItem = (item: ItemRef): string => `"${item.name}" (${item.type})`;

const verb = (terms: ReadonlyArray<string>) => terms.length === 1 ? "is" : "are";
