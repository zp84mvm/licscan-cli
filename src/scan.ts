import { readdir } from "node:fs/promises";
import path from "node:path";

import { MANIFEST_NAMES, readManifest, type LicenseFinding } from "./manifest.ts";

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "target", ".venv"]);

export type ScanOptions = {
  deny: string[];
  maxDepth: number;
};

export type ScanResult = {
  root: string;
  manifests: number;
  findings: LicenseFinding[];
  violations: LicenseFinding[];
  errors: string[];
};

export function isDenied(spdx: string, deny: string[]): boolean {
  const target = spdx.trim().toUpperCase();
  if (target === "UNKNOWN" || target === "UNLICENSED" || target === "SEE-LICENSE") {
    return false;
  }
  return deny.some((entry) => {
    const rule = entry.trim().toUpperCase();
    if (rule.length === 0) {
      return false;
    }
    return target === rule || target.startsWith(`${rule}-`) || target.startsWith(`${rule}+`);
  });
}

async function walk(
  dir: string,
  depth: number,
  options: ScanOptions,
  files: string[],
  errors: string[],
): Promise<void> {
  if (depth > options.maxDepth) {
    return;
  }
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    errors.push(`${dir}: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        await walk(full, depth + 1, options, files, errors);
      }
      continue;
    }
    if (entry.isFile() && (MANIFEST_NAMES as readonly string[]).includes(entry.name)) {
      files.push(full);
    }
  }
}

export async function scanProject(root: string, options: ScanOptions): Promise<ScanResult> {
  const files: string[] = [];
  const errors: string[] = [];
  await walk(root, 0, options, files, errors);
  const findings: LicenseFinding[] = [];
  for (const file of files) {
    try {
      findings.push(...(await readManifest(file)));
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const violations = findings.filter((finding) => isDenied(finding.spdx, options.deny));
  return { root, manifests: files.length, findings, violations, errors };
}
