import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { parseArgs } from "../src/cli.ts";
import { normalizeSpdx } from "../src/manifest.ts";
import { isDenied, scanProject } from "../src/scan.ts";

async function fixture(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "licscan-"));
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ name: "alpha", license: "MIT" }),
    "utf8",
  );
  await mkdir(path.join(root, "packages", "beta"), { recursive: true });
  await writeFile(
    path.join(root, "packages", "beta", "package.json"),
    JSON.stringify({ name: "beta", license: { type: "GPL-3.0-only" } }),
    "utf8",
  );
  await mkdir(path.join(root, "node_modules", "gamma"), { recursive: true });
  await writeFile(
    path.join(root, "node_modules", "gamma", "package.json"),
    JSON.stringify({ name: "gamma", license: "AGPL-3.0-only" }),
    "utf8",
  );
  return root;
}

test("normalizeSpdx resolves aliases and sentinels", () => {
  assert.equal(normalizeSpdx("MIT"), "MIT");
  assert.equal(normalizeSpdx("Apache 2.0"), "Apache-2.0");
  assert.equal(normalizeSpdx("GPL-2.0+"), "GPL-2.0");
  assert.equal(normalizeSpdx("UNLICENSED"), "UNLICENSED");
  assert.equal(normalizeSpdx("SEE LICENSE IN COPYING"), "SEE-LICENSE");
  assert.equal(normalizeSpdx("   "), "UNKNOWN");
});

test("isDenied matches prefixes but ignores sentinels", () => {
  assert.equal(isDenied("GPL-3.0-only", ["GPL-3.0"]), true);
  assert.equal(isDenied("AGPL-3.0-only", ["GPL-3.0"]), false);
  assert.equal(isDenied("MIT", ["GPL-3.0"]), false);
  assert.equal(isDenied("UNKNOWN", ["UNKNOWN"]), false);
});

test("parseArgs collects repeated deny flags", () => {
  const options = parseArgs([".", "--deny", "GPL-3.0", "--deny", "AGPL-3.0", "--json"]);
  assert.deepEqual(options.deny, ["GPL-3.0", "AGPL-3.0"]);
  assert.equal(options.json, true);
  assert.deepEqual(options.targets, ["."]);
  assert.throws(() => parseArgs(["--max-depth", "-1"]));
});

test("scanProject reports violations and skips node_modules", async () => {
  const root = await fixture();
  try {
    const result = await scanProject(root, { deny: ["GPL-3.0"], maxDepth: 6 });
    assert.equal(result.manifests, 2);
    assert.equal(result.findings.length, 2);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0].spdx, "GPL-3.0-only");
    assert.deepEqual(result.errors, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scanProject tolerates malformed json", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "licscan-bad-"));
  try {
    await writeFile(path.join(root, "package.json"), "{ not json", "utf8");
    const result = await scanProject(root, { deny: [], maxDepth: 2 });
    assert.equal(result.manifests, 1);
    assert.deepEqual(result.findings, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
