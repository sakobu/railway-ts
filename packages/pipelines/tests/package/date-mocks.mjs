// The date test and the time read of the built package under Node, with doubles set before the package loads, as a
// test runner's setup file sets them: a mock of Date.prototype.getTime, and a clock fake that replaces Date with a
// plain function. Neither changes what is a date, and the getTime mock changes no time. Then copies of the module
// loaded where no real date can be found as it loads: nothing reads as a date there.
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

// A copy of the schema module of its own, loaded with `install` set up and undone once it has loaded: the query makes
// it a module apart, so the realm's Date is found again
const schemaModule = import.meta.resolve('@railway-ts/pipelines/schema');
const loadedUnder = async (name, install, undo) => {
  install();
  try {
    return await import(`${schemaModule}?${name}`);
  } finally {
    undo();
  }
};
const restoreDate = () => {
  globalThis.Date = RealDate;
};

// A clock fake that makes no date
function NoDateFake() {
  return {};
}

// Where no real date is found as the module loads, nothing reads as a date, and the module still loads: a fake that
// makes no date, a fake written as an arrow function, which has no prototype, and a getTime set on Object.prototype
const fallbacks = [
  [
    'no-date-made',
    () => {
      globalThis.Date = NoDateFake;
    },
    restoreDate,
  ],
  [
    'arrow-fake',
    () => {
      globalThis.Date = () => ({});
    },
    restoreDate,
  ],
  [
    'object-prototype-get-time',
    () => {
      Object.defineProperty(Object.prototype, 'getTime', { value: () => 0, configurable: true, writable: true });
    },
    () => {
      Reflect.deleteProperty(Object.prototype, 'getTime');
    },
  ],
];
for (const [name, install, undo] of fallbacks) {
  const loaded = await loadedUnder(name, install, undo);
  assert.equal(loaded.isDate({}), false, name);
  assert.ok(Number.isNaN(loaded.timeOf({ a: 1 })), name);
  assert.equal(loaded.date()({}).ok, false, name);
}

// With a getTime on Object.prototype, the real Date is still found, past it
{
  const loaded = await loadedUnder(
    'object-prototype-get-time-dates',
    () => {
      Object.defineProperty(Object.prototype, 'getTime', { value: () => 0, configurable: true, writable: true });
    },
    () => {
      Reflect.deleteProperty(Object.prototype, 'getTime');
    },
  );
  assert.equal(loaded.isDate(new RealDate(86_400_000)), true);
  assert.equal(loaded.timeOf(new RealDate(86_400_000)), 86_400_000);
  assert.equal(loaded.timeOf(loaded.parseDate()('1970-01-02T00:00:00.000Z').value), 86_400_000);
}

console.log('package date mock checks passed');
