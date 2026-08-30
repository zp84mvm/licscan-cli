import path from "node:path";
import { pathToFileURL } from "node:url";

import { scanProject, type ScanResult } from "./scan.ts";

export type CliOptions = {
  targets: string[];
  deny: string[];
  json: boolean;
  maxDepth: number;
};

const USAGE = [
  "licscan [paths...] [options]",
  "",
  "  --deny <id>      flag a license identifier (repeatable, prefix match)",
  "  --max-depth <n>  directory depth limit (default 6)",
  "  --json           print the report as JSON",
  "  --help           show this message",
].join("\n");

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { targets: [], deny: [], json: false, maxDepth: 6 };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--deny") {
      const value = argv[index + 1];
      if (value === undefined) {
        throw new Error("--deny requires an identifier");
      }
      options.deny.push(value);
      index += 1;
      continue;
    }
    if (arg === "--max-depth") {
      const value = Number.parseInt(argv[index + 1] ?? "", 10);
      if (!Number.isInteger(value) || value < 0) {
        throw new Error("--max-depth requires a non-negative integer");
      }
      options.maxDepth = value;
      index += 1;
      continue;
    }
    if (arg === "--json") {
      options.json = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      throw new Error(USAGE);
    }
    if (arg.startsWith("-")) {
      throw new Error(`unknown option ${arg}`);
    }
    options.targets.push(arg);
  }
  if (options.targets.length === 0) {
    options.targets.push(".");
  }
  return options;
}

export function formatReport(result: ScanResult): string {
  const lines: string[] = [];
  lines.push(`licscan: ${result.manifests} manifests, ${result.findings.length} license fields`);
  for (const finding of result.findings) {
    const status = result.violations.includes(finding) ? "warn" : "ok  ";
    lines.push(`${status} ${finding.file} ${finding.field} ${finding.spdx}`);
  }
  lines.push(`${result.violations.length} violation(s)`);
  return lines.join("\n");
}

export async function main(argv: string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }
  let violations = 0;
  let failed = false;
  for (const target of options.targets) {
    const result = await scanProject(path.resolve(target), {
      deny: options.deny,
      maxDepth: options.maxDepth,
    });
    violations += result.violations.length;
    if (result.errors.length > 0) {
      failed = true;
    }
    console.log(options.json ? JSON.stringify(result, null, 2) : formatReport(result));
  }
  if (failed) {
    return 2;
  }
  return violations > 0 ? 1 : 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
