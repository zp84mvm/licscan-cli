import { readFile } from "node:fs/promises";
import path from "node:path";

export const MANIFEST_NAMES = [
  "package.json",
  "composer.json",
  "Cargo.toml",
  "pyproject.toml",
] as const;

export type LicenseFinding = {
  file: string;
  field: string;
  raw: string;
  spdx: string;
};

const SPDX_ALIASES: Record<string, string> = {
  "apache 2.0": "Apache-2.0",
  "apache-2": "Apache-2.0",
  apache2: "Apache-2.0",
  bsd: "BSD-3-Clause",
  "mit license": "MIT",
  "the mit license": "MIT",
  "gpl-3": "GPL-3.0-only",
  gplv3: "GPL-3.0-only",
};

export function normalizeSpdx(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) {
    return "UNKNOWN";
  }
  const upper = trimmed.toUpperCase();
  if (upper.startsWith("SEE LICENSE IN")) {
    return "SEE-LICENSE";
  }
  if (upper === "UNLICENSED" || upper === "NONE" || upper === "PROPRIETARY") {
    return "UNLICENSED";
  }
  const alias = SPDX_ALIASES[trimmed.toLowerCase()];
  if (alias !== undefined) {
    return alias;
  }
  return trimmed.replace(/\+$/, "");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function collectJsonLicenses(
  node: unknown,
  field: string,
  file: string,
  out: LicenseFinding[],
): void {
  if (typeof node === "string") {
    out.push({ file, field, raw: node, spdx: normalizeSpdx(node) });
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, index) => collectJsonLicenses(item, `${field}[${index}]`, file, out));
    return;
  }
  const record = asRecord(node);
  if (record === null) {
    return;
  }
  if (typeof record.type === "string") {
    out.push({ file, field: `${field}.type`, raw: record.type, spdx: normalizeSpdx(record.type) });
  }
}

function parseTomlLicenses(text: string, file: string): LicenseFinding[] {
  const out: LicenseFinding[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const match = /^\s*license\s*=\s*(?:\{.*?text\s*=\s*)?"([^"]+)"/.exec(line);
    if (match === null) {
      return;
    }
    const raw = match[1];
    out.push({ file, field: `license:${index + 1}`, raw, spdx: normalizeSpdx(raw) });
  });
  return out;
}

export async function readManifest(file: string): Promise<LicenseFinding[]> {
  const text = await readFile(file, "utf8");
  const base = path.basename(file);
  if (base.endsWith(".toml")) {
    return parseTomlLicenses(text, file);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const record = asRecord(parsed);
  if (record === null) {
    return [];
  }
  const out: LicenseFinding[] = [];
  if (record.license !== undefined) {
    collectJsonLicenses(record.license, "license", file, out);
  }
  if (record.licenses !== undefined) {
    collectJsonLicenses(record.licenses, "licenses", file, out);
  }
  return out;
}
