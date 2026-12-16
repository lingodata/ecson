// Conformance runner: runs conformance/vectors/**/*.json against the implementation
// and writes the coverage report (conformance/coverage.md). See conformance/README.md.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EcsonError, createCodec, type Codec, type CodecOptions, type JsonValue, type TypeSet, type TypeSetOptions } from '@ecson/core';
import { SkipCase, build, compare, fixtureArrayClass, fixtureClass, fixtureDateClass, fixtureErrorClass, fixtureMapClass, type HostExtension } from './conformance/host.ts';
import { jsonEqual, loadSets, safeJson } from './conformance/sets.ts';
import { compareJsonText, isJsonText } from './conformance/tokens.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };

interface Case {
  name: string;
  rule: string | string[];
  op: string;
  input: Json;
  expect?: Json;
  error?: { rule: string; category?: string };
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
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VECTORS = join(ROOT, 'conformance', 'vectors');
/** Official type sets that @ecson/core turns on by default (`CodecOptions.typeSets`). */
const DEFAULT_SETS = ['references', 'error'];

/** conformance/README.md, section 6. */
const NOT_TESTABLE: Record<string, string> = {
  CONFORMANCE_DECLARE: 'statement in documentation and in the `conformance` export; checked by unit tests',
  MEDIA_TYPE: 'labeling in protocols such as HTTP, outside the serializer',
  SPEC_SEMVER: 'versioning of the specification document, not implementation behavior',
  TAG_NAMESPACE: 'naming advice (SHOULD); the testable part is TAG_UNNAMESPACED_RESERVED',
  TYPESET_OPTIONAL: 'packaging choice (MAY); whole-set support is checked by the vectors of each set',
  TYPE_REGEXP_OPAQUE: 'MAY for hosts without ECMAScript regular expressions; not applicable to JavaScript',
  TYPE_BYTES_FALLBACK: 'MAY for hosts without some binary kind; the tested runtimes have every kind',
  REF_COLLECTION_SAME_SOURCE: 'depends on the data source of the value, outside the serializer',
};

// --- running cases ------------------------------------------------------------

type Outcome = { status: 'pass' } | { status: 'fail'; reason: string } | { status: 'skip'; reason: string };

const CAPABILITIES: Record<string, () => boolean> = {
  'temporal-native': () => typeof (globalThis as { Temporal?: unknown }).Temporal !== 'undefined',
  float16array: () => typeof (globalThis as { Float16Array?: unknown }).Float16Array === 'function',
  buffer: () => typeof (globalThis as { Buffer?: unknown }).Buffer === 'function',
  // JSON.parse turns every number into an IEEE 754 double.
  'exact-json-numbers': () => false,
};

// `sets`: the extension sets given in `types` (BSON). `typeSets`: the default sets (References, Error)
// that the file does not declare are turned off, so the codec has exactly the declared sets.
function runCase(c: Case, sets: TypeSet[], typeSets: TypeSetOptions, ext: Record<string, HostExtension>): Outcome {
  for (const cap of c.requires ?? []) {
    const has = CAPABILITIES[cap];
    if (!has) return { status: 'skip', reason: `unknown capability ${cap}` };
    if (!has()) return { status: 'skip', reason: `requires ${cap}` };
  }
  const o = c.options ?? {};
  // errorStack: the error set that serializes stack (ERROR_STACK_OPT_IN).
  const defaults: TypeSetOptions = o.errorStack === true && typeSets.error !== false ? { ...typeSets, error: { stack: true } } : typeSets;
  const codecOptions: CodecOptions = { types: sets, typeSets: defaults };
  if (o.maxDepth !== undefined) codecOptions.maxDepth = o.maxDepth as number;
  if (o.maxBigIntDigits !== undefined) codecOptions.maxBigIntDigits = o.maxBigIntDigits as number;
  if (o.maxSymbolKeyLength !== undefined) codecOptions.maxSymbolKeyLength = o.maxSymbolKeyLength as number;
  if (o.maxRegisteredSymbols !== undefined) codecOptions.maxRegisteredSymbols = o.maxRegisteredSymbols as number;
  if (o.allowTags !== undefined) codecOptions.allowTags = o.allowTags as string[];
  if (o.unknownTags !== undefined) codecOptions.unknownTags = o.unknownTags as 'preserve' | 'error';
  if (o.temporal !== undefined) codecOptions.temporal = o.temporal as 'opaque';
  // classes: the test classes registered under these identifiers (CLASS_FORM).
  // errorClasses, mapClasses, arrayClasses, dateClasses: the test classes that extend Error, Map, Array and Date (CLASS_OVER_ERROR).
  const fixtures = { classes: fixtureClass, errorClasses: fixtureErrorClass, mapClasses: fixtureMapClass, arrayClasses: fixtureArrayClass, dateClasses: fixtureDateClass };
  const registered = Object.entries(fixtures).flatMap(([option, fixture]) => ((o[option] as string[] | undefined) ?? []).map((id) => [id, fixture(id)]));
  if (registered.length > 0) codecOptions.classes = Object.fromEntries(registered);
  // serializeReport: OUT_OF_MODEL_REPORT entries, path and reason.
  const report: Json[] = [];
  if (c.op === 'serializeReport') codecOptions.onOutOfModel = (e) => report.push({ path: e.path, reason: e.reason });
  const json5 = o.json5 === true;
  const canonical = o.canonical === true;

  let result: unknown;
  try {
    const codec: Codec = c.op === 'defineType' || c.op === 'defineClass' ? createCodec() : createCodec(codecOptions);
    result = execute(c, codec, sets, typeSets, ext, json5, canonical);
  } catch (error) {
    if (error instanceof SkipCase) return { status: 'skip', reason: error.message };
    if (!c.error) return { status: 'fail', reason: `unexpected error: ${(error as Error).message}` };
    if (!(error instanceof EcsonError)) return { status: 'fail', reason: `expected EcsonError ${c.error.rule}, got ${String(error)}` };
    if (error.code !== c.error.rule) return { status: 'fail', reason: `expected error ${c.error.rule}, got ${error.code} (${error.message})` };
    if (c.error.category !== undefined && error.category !== c.error.category) {
      return { status: 'fail', reason: `expected category ${c.error.category}, got ${error.category}` };
    }
    return { status: 'pass' };
  }
  if (c.error) return { status: 'fail', reason: `expected error ${c.error.rule}, got success: ${typeof result === 'string' ? result : safeJson(result)}` };

  const textOps = new Set(['serialize', 'roundtrip', 'plain', 'plainFromEcson']);
  if (textOps.has(c.op)) {
    const text = result as string;
    if (!isJsonText(text)) return { status: 'fail', reason: `OUTPUT_JSON: output is not valid JSON: ${text}` };
    const expected = c.op === 'roundtrip' && c.expect === undefined ? (c.input as string) : (c.expect as string);
    if (canonical) return text === expected ? { status: 'pass' } : { status: 'fail', reason: `expected ${expected}, got ${text}` };
    const diff = compareJsonText(text, expected);
    return diff === undefined ? { status: 'pass' } : { status: 'fail', reason: `${diff}; got ${text}` };
  }
  if (c.op === 'serializeReport') {
    const text = result as string;
    const expected = c.expect as Obj;
    if (!isJsonText(text)) return { status: 'fail', reason: `OUTPUT_JSON: output is not valid JSON: ${text}` };
    const diff = compareJsonText(text, expected.text as string);
    if (diff !== undefined) return { status: 'fail', reason: `${diff}; got ${text}` };
    return jsonEqual(report, expected.report) ? { status: 'pass' } : { status: 'fail', reason: `expected report ${JSON.stringify(expected.report)}, got ${JSON.stringify(report)}` };
  }
  if (c.op === 'defineType' || c.op === 'defineClass') return result === c.expect ? { status: 'pass' } : { status: 'fail', reason: `expected ${String(c.expect)}` };
  const diff = compare(result, c.expect as Json, ext);
  return diff === undefined ? { status: 'pass' } : { status: 'fail', reason: diff };
}

function execute(c: Case, codec: Codec, sets: TypeSet[], typeSets: TypeSetOptions, ext: Record<string, HostExtension>, json5: boolean, canonical: boolean): unknown {
  switch (c.op) {
    case 'serialize':
    case 'serializeReport':
      return codec.stringify(build(c.input, ext), { canonical });
    case 'deserialize':
      return codec.parse(c.input as string, { json5 });
    case 'roundtrip':
      return codec.stringify(codec.parse(c.input as string, { json5 }), { canonical });
    case 'plain':
      return codec.stringifyPlain(build(c.input, ext));
    case 'plainFromEcson':
      return codec.stringifyPlain(codec.parse(c.input as string, { json5 }));
    case 'readPlain': {
      // PLAIN_FORM_READ: plain JSON read without typed values.
      return parsePlainText(c.input as string, json5);
    }
    case 'defineType': {
      const tag = (c.input as Obj).tag as string;
      createCodec({
        types: [...sets, { tag, is: () => false, serialize: () => null, deserialize: () => null }],
        typeSets,
      });
      return true;
    }
    case 'defineClass': {
      const ctor = (c.input as Obj).ctor as string;
      createCodec({ types: sets, typeSets, classes: { [ctor]: fixtureClass(ctor) } });
      return true;
    }
    default:
      throw new SkipCase(`unknown op ${c.op}`);
  }
}

let parsePlainText: (text: string, json5: boolean) => JsonValue;

// --- spec rules and report -------------------------------------------------------

interface Rule {
  code: string;
  requirement: string;
  section: string;
}

function readRules(): Rule[] {
  const dir = join(ROOT, 'spec', 'sections');
  const rules: Rule[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
    const text = readFileSync(join(dir, file), 'utf8');
    const section = /^section:\s*"?([^"\n]+)"?/m.exec(text)?.[1] ?? file;
    for (const m of text.matchAll(/```yaml rule\n([\s\S]*?)```/g)) {
      const body = m[1] as string;
      const code = /^code:\s*(\S+)/m.exec(body)?.[1];
      const requirement = /^requirement:\s*(.+)$/m.exec(body)?.[1]?.trim();
      if (code && requirement) rules.push({ code, requirement, section });
    }
  }
  return rules;
}

function listVectorFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listVectorFiles(join(dir, e.name)) : e.name.endsWith('.json') ? [join(dir, e.name)] : [],
  );
}

async function main(): Promise<void> {
  const core = await import('@ecson/core');
  parsePlainText = (text, json5) => core.parsePlain(text, { json5 });
  const runtime = typeof (globalThis as { Bun?: { version: string } }).Bun !== 'undefined'
    ? `Bun ${(globalThis as unknown as { Bun: { version: string } }).Bun.version}`
    : typeof (globalThis as { Deno?: unknown }).Deno !== 'undefined'
      ? `Deno ${(globalThis as unknown as { Deno: { version: { deno: string } } }).Deno.version.deno}`
      : `Node ${process.version}`;
  const loaded = await loadSets();
  const rules = readRules();
  const counts = new Map<string, number>();
  const failures: string[] = [];
  const skips: string[] = [];
  const unknownRules = new Set<string>();
  let pass = 0;
  let fail = 0;
  let skip = 0;
  const perFile: string[] = [];

  for (const path of listVectorFiles(VECTORS).sort()) {
    const rel = relative(ROOT, path);
    const file = JSON.parse(readFileSync(path, 'utf8')) as VectorFile;
    if (file.format !== 1 || !Array.isArray(file.cases)) {
      failures.push(`${rel}: not a format 1 vector file`);
      fail++;
      continue;
    }
    const names = new Set<string>();
    const sets: TypeSet[] = [];
    const ext: Record<string, HostExtension> = {};
    let fileSkip: string | undefined;
    const declared = file.typeSets ?? [];
    const typeSets: TypeSetOptions = { references: declared.includes('references'), error: declared.includes('error') };
    for (const name of declared) {
      const s = loaded[name];
      if (s === undefined || typeof s === 'string') {
        fileSkip = s ?? `unknown type set ${name}`;
        // A type set of this workspace that fails to load is a failure, not a skip.
        if (DEFAULT_SETS.includes(name) || existsSync(join(ROOT, 'packages', name, 'package.json'))) {
          failures.push(`${rel}: type set ${name} is in this workspace but could not be loaded (${fileSkip})`);
          fail++;
        }
      }
      else {
        // References and Error are in every codec of @ecson/core: they come from the defaults, not from `types`.
        if (!DEFAULT_SETS.includes(name)) sets.push(s.set);
        Object.assign(ext, s.ext);
      }
    }
    let fp = 0;
    let ff = 0;
    let fs = 0;
    for (const c of file.cases) {
      const ruleList = Array.isArray(c.rule) ? c.rule : [c.rule];
      for (const r of ruleList) if (!rules.some((x) => x.code === r)) unknownRules.add(r);
      const extra = Object.keys(c).filter((k) => !CASE_KEYS.has(k));
      if (extra.length > 0 || typeof c.name !== 'string' || typeof c.op !== 'string' || !('input' in c)) {
        failures.push(`${rel} › ${String(c.name)}: invalid case (members ${JSON.stringify(Object.keys(c))}); see conformance/schema/vectors.schema.json`);
        fail++;
        ff++;
        continue;
      }
      if (names.has(c.name)) failures.push(`${rel}: duplicate case name ${JSON.stringify(c.name)}`);
      names.add(c.name);
      if ((c.expect === undefined) === (c.error === undefined) && !(c.op === 'roundtrip' && c.error === undefined)) {
        failures.push(`${rel} › ${c.name}: needs exactly one of expect and error`);
        fail++;
        ff++;
        continue;
      }
      const outcome: Outcome = fileSkip ? { status: 'skip', reason: fileSkip } : runCase(c, sets, typeSets, ext);
      // Coverage counts only cases that ran.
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

  // Coverage report.
  const lines: string[] = [];
  lines.push('# Conformance coverage report', '');
  lines.push(`Generated by \`scripts/conformance.ts\` on ${runtime}. Do not edit by hand.`, '');
  lines.push(`Cases: ${pass + fail + skip} (pass ${pass}, fail ${fail}, skip ${skip}).`, '');
  lines.push('| Vector file | Cases | Pass | Fail | Skip |', '|---|---|---|---|---|', ...perFile, '');
  lines.push('## Rules', '');
  lines.push('| Section | Rule | Requirement | Vectors | Status |', '|---|---|---|---|---|');
  let missing = 0;
  for (const r of rules) {
    const n = counts.get(r.code) ?? 0;
    const status = NOT_TESTABLE[r.code] !== undefined
      ? `not testable: ${NOT_TESTABLE[r.code]}`
      : n > 0
        ? 'covered'
        : r.requirement === 'MAY'
          ? 'missing (MAY)'
          : 'missing';
    if (status.startsWith('missing')) missing++;
    lines.push(`| ${r.section} | \`${r.code}\` | ${r.requirement} | ${n} | ${status} |`);
  }
  const testable = rules.filter((r) => NOT_TESTABLE[r.code] === undefined).length;
  lines.push('', `Rules: ${rules.length}; testable: ${testable}; covered: ${testable - missing}; missing: ${missing}; not testable: ${rules.length - testable}.`);
  if (unknownRules.size > 0) lines.push('', `Vectors cite codes that are not spec rules: ${[...unknownRules].sort().map((r) => `\`${r}\``).join(', ')}.`);
  if (skips.length > 0) lines.push('', '## Skipped cases', '', ...skips.map((s) => `- ${s}`));
  if (failures.length > 0) lines.push('', '## Failures', '', ...failures.map((s) => `- ${s}`));
  const report = lines.join('\n') + '\n';

  if (process.argv.includes('--write')) writeFileSync(join(ROOT, 'conformance', 'coverage.md'), report);
  for (const f of failures) console.log(`FAIL ${f}`);
  for (const s of skips) console.log(`SKIP ${s}`);
  console.log(`\n${runtime}: ${pass} pass, ${fail} fail, ${skip} skip; rules covered ${testable - missing}/${testable} testable (${rules.length - testable} not testable).`);
  if (missing > 0) {
    console.log(`Missing: ${rules.filter((r) => NOT_TESTABLE[r.code] === undefined && !counts.has(r.code)).map((r) => r.code).join(', ')}`);
  }
  if (unknownRules.size > 0) console.log(`Codes that are not spec rules: ${[...unknownRules].join(', ')}`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}

await main();
