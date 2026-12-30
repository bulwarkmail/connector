/**
 * Pure state-machine step computation for the redirect page.
 *
 * Kept separate from the React shell so every flow (first run, picker,
 * "too old" -> "Use another server", "Try anyway", "Not this server?") can
 * be exercised directly in unit tests.
 */

import { buildInstanceUrl, validateParams, type Target } from "./registry";
import { supportsTarget } from "./probe";
import { resolveInstance, type Instance, type Store } from "./instances";

export type RedirectStep =
  | { readonly kind: "loading" }
  | { readonly kind: "bad-params"; readonly param: string; readonly reason: string }
  | { readonly kind: "no-instances" }
  | { readonly kind: "choose" }
  | { readonly kind: "too-old"; readonly instance: Instance }
  | { readonly kind: "opening"; readonly instance: Instance; readonly url: string };

export interface RedirectInput {
  readonly ready: boolean;
  readonly store: Store;
  readonly target: Target;
  readonly search: URLSearchParams | Readonly<Record<string, string>>;
  readonly chosen: Instance | null;
  readonly pickingAnother: boolean;
  readonly overrideAge: boolean;
}

export function computeRedirectStep({
  ready,
  store,
  target,
  search,
  chosen,
  pickingAnother,
  overrideAge,
}: RedirectInput): RedirectStep {
  if (!ready) return { kind: "loading" };
  const validation = validateParams(target, search);
  if (!validation.ok) return { kind: "bad-params", param: validation.param, reason: validation.reason };
  if (store.instances.length === 0) return { kind: "no-instances" };

  const instance = chosen ?? (!pickingAnother ? resolveInstance(store) : null);
  if (!instance) return { kind: "choose" };

  if (!overrideAge && supportsTarget(instance.targets, target.name) === "no") {
    return { kind: "too-old", instance };
  }
  return {
    kind: "opening",
    instance,
    url: buildInstanceUrl(instance.origin, instance.basePath, target.name, validation.params),
  };
}
