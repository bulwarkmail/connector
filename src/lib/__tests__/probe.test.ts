import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { probeInstance, probePatch, supportsTarget } from "../probe";
import { EMPTY_STORE, addInstance, updateInstance } from "../instances";

let server: http.Server;
let origin = "";
let mode: "api" | "lite" | "non-bulwark" | "drop" | "slow" = "api";
let hits: string[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    hits.push(req.url ?? "");
    if (mode === "drop") {
      req.socket.destroy();
      return;
    }
    if (mode === "slow") {
      // Never responds until aborted.
      return;
    }
    if (mode === "non-bulwark") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (mode === "lite" && req.url === "/api/connector/capabilities") {
      res.writeHead(404);
      res.end();
      return;
    }
    if (req.url === "/api/connector/capabilities" || req.url === "/connector.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        product: "bulwark-webmail",
        appName: "  My Mail  ",
        version: "1.12.0",
        targets: ["app", "settings"],
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };
  origin = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("probeInstance and probePatch", () => {
  it("falls back to /connector.json when /api/connector/capabilities is 404", async () => {
    hits = [];
    mode = "lite";
    const res = await probeInstance({ origin, basePath: "", display: origin });
    expect(res).toEqual({
      ok: true,
      capabilities: { appName: "My Mail", version: "1.12.0", targets: ["app", "settings"] },
    });
    expect(hits).toEqual(["/api/connector/capabilities", "/connector.json"]);
  });

  it("stops immediately without hitting the second URL when the caller aborts", async () => {
    hits = [];
    mode = "slow";
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 50);
    const res = await probeInstance({ origin, basePath: "", display: origin }, { signal: ac.signal, timeoutMs: 2000 });
    expect(res.ok).toBe(false);
    expect(hits).toEqual(["/api/connector/capabilities"]);
  });

  it("clears stale targets and capabilities when a recheck fails after a network cut", async () => {
    hits = [];
    mode = "drop";
    const initial = addInstance(
      EMPTY_STORE,
      { origin, basePath: "", display: origin },
      { appName: "Old Mail", version: "1.10.0", targets: ["app"], verified: true },
    );
    expect(supportsTarget(initial.instance.targets, "admin_extension")).toBe("no");

    const failed = await probeInstance({ origin, basePath: "", display: origin });
    expect(failed.ok).toBe(false);

    const updated = updateInstance(initial.store, initial.instance.id, probePatch(failed));
    expect(updated.instances[0]).toMatchObject({
      verifiedAt: null,
      targets: null,
      version: null,
      appName: null,
    });
    expect(supportsTarget(updated.instances[0].targets, "admin_extension")).toBe("unknown");
  });
});
