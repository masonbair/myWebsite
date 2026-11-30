import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { parseArgs, openerFor, canOpenBrowser, openUrl, run, SITE_URL, COFFEE_URL } from "../src/cli.js";

function fakeSpawn({ code = 0, fail = false } = {}) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    const child = new EventEmitter();
    queueMicrotask(() => (fail ? child.emit("error", new Error("ENOENT")) : child.emit("exit", code)));
    return child;
  };
  return { spawn, calls };
}

function capture() {
  const out = [];
  return { out, log: (line) => out.push(line), error: (line) => out.push(line) };
}

test("parseArgs defaults to opening the site", () => {
  assert.deepEqual(parseArgs([]), { coffee: false, open: true, help: false, version: false });
});

test("parseArgs reads every flag", () => {
  assert.deepEqual(parseArgs(["--coffee", "--no-open"]), { coffee: true, open: false, help: false, version: false });
  assert.equal(parseArgs(["-h"]).help, true);
  assert.equal(parseArgs(["--help"]).help, true);
  assert.equal(parseArgs(["-v"]).version, true);
  assert.equal(parseArgs(["--version"]).version, true);
});

test("parseArgs rejects unknown flags", () => {
  assert.deepEqual(parseArgs(["--nope"]), { error: "Unknown option: --nope" });
});

test("openerFor picks the platform opener", () => {
  assert.deepEqual(openerFor("darwin", SITE_URL), { command: "open", args: [SITE_URL] });
  assert.deepEqual(openerFor("linux", SITE_URL), { command: "xdg-open", args: [SITE_URL] });
  assert.deepEqual(openerFor("win32", SITE_URL), {
    command: "cmd",
    args: ["/c", "start", '""', SITE_URL],
    windowsVerbatimArguments: true,
  });
});

test("canOpenBrowser says no over SSH and on headless Linux", () => {
  assert.equal(canOpenBrowser("darwin", {}), true);
  assert.equal(canOpenBrowser("darwin", { SSH_CONNECTION: "1 2 3 4" }), false);
  assert.equal(canOpenBrowser("linux", {}), false);
  assert.equal(canOpenBrowser("linux", { DISPLAY: ":0" }), true);
  assert.equal(canOpenBrowser("linux", { WAYLAND_DISPLAY: "wayland-0" }), true);
});

test("openUrl spawns without a shell and reports success", async () => {
  const { spawn, calls } = fakeSpawn();
  assert.equal(await openUrl(SITE_URL, { platform: "darwin", spawn }), true);
  assert.equal(calls[0].command, "open");
  assert.equal(calls[0].options.shell, undefined);
});

test("openUrl reports failure on spawn error or non-zero exit", async () => {
  assert.equal(await openUrl(SITE_URL, { platform: "linux", spawn: fakeSpawn({ fail: true }).spawn }), false);
  assert.equal(await openUrl(SITE_URL, { platform: "linux", spawn: fakeSpawn({ code: 3 }).spawn }), false);
});

test("run opens the coffee page with --coffee", async () => {
  const { spawn, calls } = fakeSpawn();
  const io = capture();
  assert.equal(await run(["--coffee"], { platform: "darwin", env: {}, spawn, ...io }), 0);
  assert.deepEqual(calls[0].args, [COFFEE_URL]);
  assert.match(io.out.at(-1), /Opening https:\/\/masonbair\.com\/coffee/);
});

test("run prints the URL when the browser cannot open", async () => {
  const io = capture();
  await run([], { platform: "linux", env: { DISPLAY: ":0" }, spawn: fakeSpawn({ fail: true }).spawn, ...io });
  assert.equal(io.out.at(-1), `I could not open a browser here. Visit ${SITE_URL}`);
});

test("run --no-open never spawns", async () => {
  const { spawn, calls } = fakeSpawn();
  const io = capture();
  await run(["--no-open"], { platform: "darwin", env: {}, spawn, ...io });
  assert.equal(calls.length, 0);
  assert.match(io.out[0], /Mason Bair/);
});

test("run --version prints the package version", async () => {
  const io = capture();
  await run(["--version"], { ...io });
  assert.match(io.out[0], /^\d+\.\d+\.\d+$/);
});

test("run returns 1 on an unknown flag", async () => {
  const io = capture();
  assert.equal(await run(["--nope"], { ...io }), 1);
});

test("card copy has no contractions", async () => {
  const io = capture();
  await run(["--no-open"], { ...io });
  assert.doesNotMatch(io.out.join("\n"), /\b\w+'(m|re|s|ll|ve|d|t)\b/);
});
