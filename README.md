# licscan-cli

Walk a project tree, read the license fields out of package manifests, and fail
when a denied identifier shows up. The scanner uses only the Node 22 standard
library, so there is nothing to install beyond the repository itself.

## Quick start

```
git clone https://github.com/zp84mvm/licscan-cli
cd licscan-cli
node --experimental-strip-types src/cli.ts . --deny GPL-3.0 --deny AGPL-3.0
```

A short run against a small monorepo prints:

```
licscan: 3 manifests, 4 license fields
ok   /work/app/package.json license MIT
ok   /work/lib/package.json licenses[0] Apache-2.0
warn /work/tools/package.json license GPL-3.0-only
1 violation(s)
```

The process exits with `1` when at least one field matches a deny rule, `2` on
usage or filesystem errors, and `0` otherwise.

## How it works

1. The walker visits each target directory up to `--max-depth` (default `6`)
   and skips `node_modules`, `.git`, `dist`, `build`, `target`, and `.venv`.
2. Files named `package.json`, `composer.json`, `Cargo.toml`, and
   `pyproject.toml` are parsed. JSON manifests are read through `JSON.parse`;
   TOML manifests are matched line by line on the `license` key.
3. Each raw value is normalised to an SPDX-ish identifier: known aliases are
   folded (`Apache 2.0` to `Apache-2.0`), trailing `+` is dropped, and
   `UNLICENSED`, `NONE`, and `SEE LICENSE IN ...` become sentinels.
4. Sentinels are reported but never treated as violations, so private packages
   do not trip the deny list.

## Deny rules

`--deny` may be repeated. Matching is case-insensitive and works on identifier
prefixes, so `--deny GPL-3.0` covers `GPL-3.0-only` and `GPL-3.0-or-later`
without also catching `LGPL-3.0` or `AGPL-3.0`.

| Flag | Argument | Default | Purpose |
| --- | --- | --- | --- |
| `--deny` | identifier | none | flag matching licenses, repeatable |
| `--max-depth` | integer | `6` | stop descending past this depth |
| `--json` | none | off | emit the full result object per target |
| `--help` | none | off | print the usage block and exit `2` |

## Output format

The text report lists one line per discovered field, prefixed with `ok` or
`warn`, followed by a violation count. With `--json` the same data is printed
as an object with `root`, `manifests`, `findings`, `violations`, and `errors`
arrays, which is convenient for CI logs and diffing between branches.

## Project layout

```
src/manifest.ts   manifest discovery and SPDX normalisation
src/scan.ts       directory walker, deny matching, result assembly
src/cli.ts        argument parsing, text and JSON reporting
tests/scan.test.ts  unit and fixture tests
```

## Development and tests

```
npm test
node --experimental-strip-types --check src/cli.ts
```

Tests build temporary fixtures with `node:fs/promises` and clean them up in a
`finally` block, so they are safe to run in parallel.

## Limitations

Only four manifest names are recognised. TOML parsing is deliberately shallow
and reads the first quoted `license` value on a line, which covers the common
Cargo and PEP 621 layouts but not workspace inheritance. Compound SPDX
expressions such as `MIT OR Apache-2.0` are reported verbatim and matched as a
single string.
