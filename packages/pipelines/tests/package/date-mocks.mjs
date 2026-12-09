// The date test and the time read of the built package under Node, with doubles set before the package loads, as a
// test runner's setup file sets them: a mock of Date.prototype.getTime, and a clock fake that replaces Date with a
// plain function. Neither changes what is a date, and the getTime mock changes no time.
import assert from 'node:assert/strict';

const RealDate = Date;
const { getTime } = RealDate.prototype;
const yearMs = 365 * 24 * 60 * 60 * 1000;
const realNow = RealDate.now();
RealDate.prototype.getTime = () => 0;
globalThis.Date = function FakeDate() {
  return new RealDate(realNow + 10 * yearMs);
};
const schema = await import('@railway-ts/pipelines/schema');
try {
  assert.equal(schema.isDate('hello'), false);
  assert.equal(schema.isDate({}), false);
  assert.equal(schema.date()({}).ok, false);
  const day = new RealDate(86_400_000);
  assert.equal(schema.isDate(day), true);
  assert.equal(schema.timeOf(day), 86_400_000);
  assert.equal(schema.parseDate()('nope').ok, false);
  // Now is the fake's, ten years ahead, read with no getTime: a date a year ahead is past
  const aYearAhead = new RealDate(realNow + yearMs);
  assert.equal(schema.pastDate()(aYearAhead).ok, true);
  assert.equal(schema.futureDate()(aYearAhead).ok, false);
} finally {
  RealDate.prototype.getTime = getTime;
  globalThis.Date = RealDate;
}

console.log('package date mock checks passed');
