import { describe, expect, it } from "vitest";
import { EMPTY_STORE, addInstance, setDefaultInstance } from "../instances";
import { getTarget } from "../registry";
import { computeRedirectStep } from "../redirect-step";

const target = getTarget("admin_extension")!;
const oldServer = { origin: "https://old.example.org", basePath: "", display: "old.example.org" };
const newServer = { origin: "https://new.example.org", basePath: "", display: "new.example.org" };

describe("computeRedirectStep", () => {
  it("opens the server picker when clicking 'Use another server' on a too-old default instance", () => {
    const a = addInstance(EMPTY_STORE, oldServer, {
      version: "1.11.0",
      targets: ["app"],
      verified: true,
    });
    const b = addInstance(a.store, newServer, {
      version: "1.12.0",
      targets: ["app", "admin_extension"],
      verified: true,
    });
    const store = setDefaultInstance(b.store, a.instance.id);
    const search = new URLSearchParams({ slug: "jitsi-meet" });

    // Default instance is too old.
    const before = computeRedirectStep({
      ready: true,
      store,
      target,
      search,
      chosen: null,
      pickingAnother: false,
      overrideAge: false,
    });
    expect(before).toMatchObject({ kind: "too-old", instance: a.instance });

    // Clicking "Use another server" enters the picker instead of staying stuck on too-old.
    const picking = computeRedirectStep({
      ready: true,
      store,
      target,
      search,
      chosen: null,
      pickingAnother: true,
      overrideAge: false,
    });
    expect(picking).toEqual({ kind: "choose" });

    // Picking the newer server proceeds to open it.
    const picked = computeRedirectStep({
      ready: true,
      store,
      target,
      search,
      chosen: b.instance,
      pickingAnother: false,
      overrideAge: false,
    });
    expect(picked).toEqual({
      kind: "opening",
      instance: b.instance,
      url: "https://new.example.org/connector/admin_extension?slug=jitsi-meet",
    });
  });
});
