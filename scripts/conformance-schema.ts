// Conformance runner for @ecson/schema: runs conformance/estype/*.json (vectors of the ESType
// specification, section 4, in the common format) and writes conformance/estype/coverage.md
// with --write. See conformance/estype/README.md.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EcsonError, createCodec, type Codec, type JsonValue, type TypeSet } from '@ecson/core';
import { EstypeError, createReader, type SchemaInput, type SchemaReadOptions } from '@ecson/schema';
import { SkipCase, compare, type HostExtension } from './conformance/host.ts';
import { loadSets, safeJson } from './conformance/sets.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };

interface ExpectedError {
  rule: string;
  category?: string;
  path?: Array<string | number>;
}
interface Case {
  name: string;
  rule: string | string[];
  op: string;
  input: Json;
  expect?: Json;
  error?: ExpectedError;
  options?: Obj;
  requires?: string[];
  note?: string;
}
interface VectorFile {
  format: number;
  spec: string;
  specVersion: string;
  title: string;
  typeSets?: string[];
  cases: Case[];
}

const CASE_KEYS = new Set(['name', 'rule', 'op', 'input', 'expect', 'error', 'options', 'requires', 'note']);
const OPS = new Set(['parse', 'decode']);
const OPTION_KEYS = new Set(['input', 'json5', 'unknownTags']);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VECTORS = join(ROOT, 'conformance', 'estype');

/** Rules of ESType 0.1.0, section 4 (spec/sections/04-conversion.md of the ESType repository). */
const RULES = [
  { code: 'CONVERT_PLAIN_SHOULD', requirement: 'SHOULD' },
  { code: 'CONVERT_ACCEPTED_FORMS', requirement: 'MUST' },
  { code: 'CONVERT_NULL', requirement: 'MUST' },
  { code: 'CONVERT_NESTED', requirement: 'MUST' },
  { code: 'CONVERT_ECSON_WITH_SCHEMA', requirement: 'MUST' },
  { code: 'CONVERT_FAIL', requirement: 'MUST' },
  { code: 'CONVERT_FORM_PER_FIELD', requirement: 'MUST' },
  { code: 'CONVERT_MALFORMED_ECSON', requirement: 'MUST' },
];

/** Codes that a vector may expect in `error.rule` besides the rules: failures reported by ECSON or by the conversion. */
const ERROR_CODES = new Set([
  'CONVERT_FAIL',
  'CONVERT_UNSUPPORTED',
  'REF_UNRESOLVED',
  'TYPEDEF_VALIDATE',
  'JSON_SYNTAX',
  // Schemas that ESType rejects, when the reader is created (ESType sections 2 and 3).
  'ESTYPE_KEYWORD',
  'ESTYPE_CONFLICT',
  'ESTYPE_EXCLUDED',
  'SCHEMA_INVALID',
]);

type Outcome = { status: 'pass' } | { status: 'fail'; reason: string } | { status: 'skip'; reason: string };

const jsonCopy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function execute(c: Case, fileCodec: Codec, fileSets: TypeSet[]): unknown {
  const input = c.input as Obj;
  // unknownTags: "error" reads with a codec in UNKNOWN_ERROR_MODE.
  const codec = c.options?.unknownTags === 'error' ? createCodec({ types: fileSets, unknownTags: 'error' }) : fileCodec;
  const options: SchemaReadOptions = { schema: input.schema as SchemaReadOptions['schema'], codec };
  const mode = c.options?.input;
  if (mode !== undefined) options.input = mode as SchemaInput;
  const reader = createReader(options);
  if (c.op === 'parse') return reader.parse(input.text as string, c.options?.json5 === true ? { json5: true } : undefined);
  const before = jsonCopy(input.tree);
  const result = reader.decode(input.tree as JsonValue);
  if (JSON.stringify(input.tree) !== JSON.stringify(before)) throw new Error('decode changed its input tree');
  return result;
}

function runCase(c: Case, codec: Codec, fileSets: TypeSet[], ext: Record<string, HostExtension>): Outcome {
  let result: unknown;
  try {
    result = execute(c, codec, fileSets);
  } catch (error) {
    if (error instanceof SkipCase) return { status: 'skip', reason: error.message };
    if (!c.error) return { status: 'fail', reason: `unexpected error: ${(error as Error).message}` };
    const code = error instanceof EstypeError || error instanceof EcsonError ? error.code : undefined;
    if (code === undefined) return { status: 'fail', reason: `expected error ${c.error.rule}, got ${String(error)}` };
    if (code !== c.error.rule) return { status: 'fail', reason: `expected error ${c.error.rule}, got ${code} (${(error as Error).message})` };
    const category = (error as EstypeError | EcsonError).category;
    if (c.error.category !== undefined && category !== c.error.category) return { status: 'fail', reason: `expected category ${c.error.category}, got ${category}` };
    if (c.error.path !== undefined) {
      // EcsonError too: TYPEDEF_VALIDATE at the path of the field (CONVERT_MALFORMED_ECSON), or the ECSON path elsewhere.
      const actual = JSON.stringify([...(error as EstypeError | EcsonError).path]);
      if (actual !== JSON.stringify(c.error.path)) return { status: 'fail', reason: `expected path ${JSON.stringify(c.error.path)}, got ${actual}` };
    }
    return { status: 'pass' };
  }
  if (c.error) return { status: 'fail', reason: `expected error ${c.error.rule}, got success: ${safeJson(result)}` };
  try {
    const diff = compare(result, c.expect as Json, ext);
    return diff === undefined ? { status: 'pass' } : { status: 'fail', reason: diff };
  } catch (error) {
    if (error instanceof SkipCase) return { status: 'skip', reason: error.message };
    throw error;
  }
}

async function main(): Promise<void> {
  const runtime = typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined'
    ? `Bun ${(globalThis as unknown as { Bun: { version: string } }).Bun.version}`
    : typeof (globalThis as { Deno?: unknown }).Deno !== 'undefined'
      ? `Deno ${(globalThis as unknown as { Deno: { version: { deno: string } } }).Deno.version.deno}`
      : `Node ${process.version}`;
  const sets = await loadSets();
  const ext: Record<string, HostExtension> = {};
  for (const s of Object.values(sets)) if (typeof s !== 'string') Object.assign(ext, s.ext);
  const counts = new Map<string, number>();
  const failures: string[] = [];
  const skips: string[] = [];
  const perFile: string[] = [];
  let pass = 0;
  let fail = 0;
  let skip = 0;

  for (const name of readdirSync(VECTORS).filter((f) => f.endsWith('.json')).sort()) {
    const path = join(VECTORS, name);
    const rel = relative(ROOT, path);
    const file = JSON.parse(readFileSync(path, 'utf8')) as VectorFile;
    if (file.format !== 1 || !Array.isArray(file.cases) || file.spec !== 'estype' || file.specVersion !== '0.1.0') {
      failures.push(`${rel}: must be a format 1 vector file of estype 0.1.0`);
      fail++;
      continue;
    }
    let fileSkip: string | undefined;
    const fileSets: TypeSet[] = [];
    for (const set of file.typeSets ?? []) {
      const loaded = sets[set];
      if (loaded === undefined) fileSkip = `unknown type set ${set}`;
      else if (typeof loaded === 'string') fileSkip = loaded;
      else fileSets.push(loaded.set);
    }
    const codec = createCodec({ types: fileSets });
    const names = new Set<string>();
    let fp = 0;
    let ff = 0;
    let fs = 0;
    for (const c of file.cases) {
      const ruleList = Array.isArray(c.rule) ? c.rule : [c.rule];
      const problems: string[] = [];
      if (Object.keys(c).some((k) => !CASE_KEYS.has(k)) || typeof c.name !== 'string' || !OPS.has(c.op)) problems.push('invalid case');
      if (ruleList.some((r) => !RULES.some((x) => x.code === r))) problems.push(`unknown rule in ${JSON.stringify(ruleList)}`);
      if ((c.expect === undefined) === (c.error === undefined)) problems.push('needs exactly one of expect and error');
      if (c.error !== undefined && !ERROR_CODES.has(c.error.rule)) problems.push(`unknown error code ${c.error.rule}`);
      if (Object.keys(c.options ?? {}).some((k) => !OPTION_KEYS.has(k))) problems.push(`unknown option in ${JSON.stringify(c.options)}`);
      if (names.has(c.name)) problems.push('duplicate case name');
      names.add(c.name);
      if (problems.length > 0) {
        failures.push(`${rel} › ${String(c.name)}: ${problems.join('; ')}`);
        fail++;
        ff++;
        continue;
      }
      const outcome: Outcome = fileSkip ? { status: 'skip', reason: fileSkip } : runCase(c, codec, fileSets, ext);
      if (outcome.status !== 'skip') for (const r of ruleList) counts.set(r, (counts.get(r) ?? 0) + 1);
      if (outcome.status === 'pass') {
        pass++;
        fp++;
      } else if (outcome.status === 'fail') {
        fail++;
        ff++;
        failures.push(`${rel} › ${c.name} [${ruleList.join(', ')}]: ${outcome.reason}`);
      } else {
        skip++;
        fs++;
        skips.push(`${rel} › ${c.name}: ${outcome.reason}`);
      }
    }
    perFile.push(`| \`${rel}\` | ${file.cases.length} | ${fp} | ${ff} | ${fs} |`);
  }

  const lines: string[] = [];
  lines.push('# Conformance coverage report: @ecson/schema', '');
  lines.push('Generated by `scripts/conformance-schema.ts`. Do not edit by hand.', '');
  lines.push(`Cases: ${pass + fail + skip} (pass ${pass}, fail ${fail}, skip ${skip}).`, '');
  lines.push('| Vector file | Cases | Pass | Fail | Skip |', '|---|---|---|---|---|', ...perFile, '');
  lines.push('## Rules (ESType 0.1.0, section 4)', '');
  lines.push('| Rule | Requirement | Vectors | Status |', '|---|---|---|---|');
  let missing = 0;
  for (const r of RULES) {
    const n = counts.get(r.code) ?? 0;
    if (n === 0) missing++;
    lines.push(`| \`${r.code}\` | ${r.requirement} | ${n} | ${n > 0 ? 'covered' : 'missing'} |`);
  }
  if (skips.length > 0) lines.push('', '## Skipped cases', '', ...skips.map((s) => `- ${s}`));
  if (process.argv.includes('--write')) writeFileSync(join(VECTORS, 'coverage.md'), lines.join('\n') + '\n');
  for (const f of failures) console.log(`FAIL ${f}`);
  for (const s of skips) console.log(`SKIP ${s}`);
  console.log(`\n${runtime}: ${pass} pass, ${fail} fail, ${skip} skip; rules covered ${RULES.length - missing}/${RULES.length}.`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}

await main();
