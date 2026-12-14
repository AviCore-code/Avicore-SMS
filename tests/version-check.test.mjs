import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// isNewerBuild is pure; import it without the browser-only parts of the module.
const source = readFileSync(new URL("../src/pwa/versionCheck.js", import.meta.url), "utf8");
const fn = source.match(/export function isNewerBuild\(server, running = APP_INFO\) \{([\s\S]*?)\n\}/)[1];
const isNewerBuild = new Function("server", "running", fn);

test("a different build on the server means an update is available", () => {
  const running = { version: "7.5.0", build: "20261214.7500" };
  assert.equal(isNewerBuild({ version: "7.5.1", build: "20261214.7510" }, running), true);
  assert.equal(isNewerBuild({ version: "7.5.0", build: "20261214.7500" }, running), false);
  assert.equal(isNewerBuild(null, running), false);
  assert.equal(isNewerBuild({ version: "7.5.1" }, running), false);
});
