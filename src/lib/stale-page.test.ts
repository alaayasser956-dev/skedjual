import { test } from "node:test";
import assert from "node:assert/strict";
import { isMissingFileError, nextReload, RELOAD_WAITS_MS } from "./stale-page";

test("missing page files are recognised in every browser's words, other errors are not", () => {
  assert.equal(isMissingFileError(new TypeError("Failed to fetch dynamically imported module: https://x/a.js")), true);
  assert.equal(isMissingFileError(new TypeError("error loading dynamically imported module: https://x/a.js")), true);
  assert.equal(isMissingFileError(new TypeError("Importing a module script failed.")), true);
  assert.equal(isMissingFileError(new Error("Unable to preload CSS for /assets/a.css")), true);
  assert.equal(isMissingFileError(new TypeError("Failed to fetch")), false);
  assert.equal(isMissingFileError(undefined), false);
});

test("it reloads a few times with growing waits, then stops", () => {
  let saved: string | null = null;
  let now = 1_000_000;
  for (const wait of RELOAD_WAITS_MS) {
    const next = nextReload(saved, now);
    assert.equal(next?.wait, wait);
    saved = next!.save;
    now += wait;
  }
  assert.equal(nextReload(saved, now), null);
  assert.equal(nextReload(saved, now + 5 * 60_000)?.wait, RELOAD_WAITS_MS[0]);
  assert.equal(nextReload("junk", now)?.wait, RELOAD_WAITS_MS[0]);
});
