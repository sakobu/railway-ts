// Run with Bun by `bun run test:package`, after the build: a bundle that imports one validator from the built schema
// module keeps none of the code it doesn't use. Bun's bundler, as esbuild's, keeps a call made as the module loads
// unless it is marked pure; rolldown, which the size check uses, traces into the function and drops it anyway, so the
// size check alone doesn't see one left unmarked. The time zones' day readers are the largest such code.
import assert from 'node:assert/strict';

const entry = new URL('one-validator-entry.mjs', import.meta.url).pathname;
const built = await Bun.build({ entrypoints: [entry], minify: true, target: 'browser' });
assert.equal(built.success, true, built.logs.join('\n'));
const text = await built.outputs[0].text();
for (const kept of ['DateTimeFormat', 'en-US', 'new Map']) {
  assert.equal(text.includes(kept), false, `a bundle of string() alone holds ${kept}`);
}
console.log('one validator bundle check passed');
