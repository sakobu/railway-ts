// Checks the types a consumer's editor shows for the built package. tsc writes the declarations of display.ts,
// which print each export's type as hover does, and an internal helper alias must not stand in for the type.
// It runs the tsc command, not the compiler API, and looks for the alias name and the members' discriminants
// rather than the whole printed type, so it holds across TypeScript versions.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The workspace's tsc, run by this Node: it needs no PATH entry, and no shell for Windows' tsc.cmd
const tscBin = createRequire(import.meta.url).resolve('typescript/bin/tsc');

const out = mkdtempSync(path.join(tmpdir(), 'pipelines-display-'));
try {
  const tsc = spawnSync(process.execPath, [tscBin, '-p', import.meta.dirname, '--outDir', out], { encoding: 'utf8' });
  assert.ifError(tsc.error);
  assert.equal(tsc.status, 0, `tsc failed:\n${tsc.stdout}${tsc.stderr}`);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- out is the temp dir this script created
  const printed = readFileSync(path.join(out, 'display.d.ts'), 'utf8');

  // A discriminatedUnion's output shows as the union of its members, also through InferSchemaType and nested
  assert.ok(!printed.includes('ValidatorMapOutput'), `the ValidatorMapOutput alias is shown:\n${printed}`);
  // Either quote style and any spacing, so the check doesn't depend on how a TypeScript version prints literals
  assert.match(printed, /\btype:\s*["']circle["']/, `the circle member is missing:\n${printed}`);
  assert.match(printed, /\btype:\s*["']square["']/, `the square member is missing:\n${printed}`);
  // Every type a consumer's helper gets is named from a package entry: a type named through one of the build's chunks
  // can't be imported by a consumer, whose declaration emit then fails (TS2883)
  assert.ok(!printed.includes('/dist/'), `a type is named through a chunk of the build:\n${printed}`);
  // A tap in generic code shows as a Result or a promise of one, not as the conditional type it is built from
  const tapLine = printed.split('\n').find((line) => line.includes('tapPassedOn')) ?? '';
  assert.match(
    tapLine,
    /IfLater<[^>]*Promise<Result</,
    `tapPassedOn doesn't show IfLater<…, Promise<Result<…>>>:\n${tapLine}`,
  );
  assert.ok(!tapLine.includes('extends true'), `tapPassedOn shows a conditional type:\n${tapLine}`);
} finally {
  rmSync(out, { recursive: true, force: true });
}

// A function curry() refuses, here one whose return type is any, is refused with the reason in the error, and what it
// gives for a function it would call on the first call names the reason where it is called
const refused = spawnSync(process.execPath, [tscBin, '-p', path.join(import.meta.dirname, 'tsconfig.refusals.json')], {
  encoding: 'utf8',
});
assert.ifError(refused.error);
assert.notEqual(refused.status, 0, 'tsc compiled curry(JSON.parse)');
assert.match(
  refused.stdout,
  /refused: "curry\(\) takes a function whose parameters are all required/,
  `curry(JSON.parse)'s error doesn't give the reason:\n${refused.stdout}`,
);
assert.match(
  refused.stdout,
  /refused: "curry\(\) would call it on its first call/,
  `curry(uncurry(…))'s error doesn't give the reason:\n${refused.stdout}`,
);

console.log('printed types check passed');
