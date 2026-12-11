// The date test and the time read of the built package under Node, with doubles set before the package loads, as a
// test runner's setup file sets them: a mock of Date.prototype.getTime, and a clock fake that replaces Date with a
// plain function. Neither changes what is a date, and the getTime mock changes no time. Then copies of the module
// loaded under a double that makes dates of its own, or none: the Date in effect decides what a date is while it is
// installed, and once it is removed the real Date does again.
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

// A copy of the schema module of its own, loaded with `install` set up: the query makes it a module apart, so the
// Date in effect as it loads is found again
const schemaModule = import.meta.resolve('@railway-ts/pipelines/schema');
const loadedUnder = async (name, install) => {
  install();
  return await import(`${schemaModule}?${name}`);
};
const restoreDate = () => {
  globalThis.Date = RealDate;
};

// A clock fake that makes no date
function NoDateFake() {
  return {};
}

// A Date replacement shaped as timezone-mock's: no subclass of Date, it wraps a real date, and its methods pass through
function WrappedDate(...given) {
  this.d = given.length === 0 ? new RealDate() : new RealDate(given[0]);
}
for (const name of [
  'getTime',
  'valueOf',
  'toISOString',
  'getUTCMonth',
  'getUTCDate',
  'getFullYear',
  'getMonth',
  'getDate',
]) {
  WrappedDate.prototype[name] = function (...args) {
    return (this instanceof WrappedDate ? this.d : this)[name](...args);
  };
}

const real = new RealDate(86_400_000);

// Installed before the module loads, a double that makes no date leaves nothing a date while it is in effect, and the
// module still loads: a fake that makes no date, a fake written as an arrow function, which has no prototype, and no
// Date at all, where naming Date throws
const noDates = [
  [
    'no-date-global',
    () => {
      Reflect.deleteProperty(globalThis, 'Date');
    },
  ],
  [
    'no-date-made',
    () => {
      globalThis.Date = NoDateFake;
    },
  ],
  [
    'arrow-fake',
    () => {
      globalThis.Date = () => ({});
    },
  ],
];
for (const [name, install] of noDates) {
  try {
    const loaded = await loadedUnder(name, install);
    assert.equal(loaded.isDate(real), false, name);
    assert.ok(Number.isNaN(loaded.timeOf(real)), name);
    assert.equal(loaded.date()(real).ok, false, name);
    assert.equal(loaded.parseDate()('1970-01-02T00:00:00.000Z').ok, false, name);
    assert.equal(loaded.todayOrFuture()(real).ok, false, name);
    restoreDate();
    // Once it is removed, the real Date decides again
    assert.equal(loaded.isDate(real), true, name);
    assert.equal(loaded.timeOf(loaded.parseDate()('1970-01-02T00:00:00.000Z').value), 86_400_000, name);
    assert.equal(loaded.isDate({}), false, name);
  } finally {
    restoreDate();
  }
}

// Installed before the module loads, a double that wraps a date of its own makes what is a date while it is in
// effect, and a moment's local day is read from a date it makes; once it is removed, what it made is none, and a real
// date is one
const zone = process.env.TZ;
try {
  const loaded = await loadedUnder('wrapped-date', () => {
    globalThis.Date = WrappedDate;
  });
  const made = new Date('1970-01-02T00:00:00.000Z');
  assert.ok(made instanceof WrappedDate);
  assert.equal(loaded.isDate(made), true);
  assert.equal(loaded.timeOf(made), 86_400_000);
  assert.equal(loaded.date()(made).ok, true);
  assert.ok(loaded.parseDate()('1970-01-02T00:00:00.000Z').value instanceof WrappedDate);
  // A date at midnight UTC is its day, and 20:00 UTC on 2 January is 05:00 on 3 January in Tokyo
  process.env.TZ = 'Asia/Tokyo';
  assert.equal(loaded.dayOf(made), '1970-01-02');
  assert.equal(loaded.dayOf(new Date('1970-01-02T20:00:00.000Z')), '1970-01-03');
  restoreDate();
  assert.equal(loaded.isDate(made), false);
  assert.equal(loaded.isDate(real), true);
  assert.equal(loaded.date()(real).ok, true);
} finally {
  restoreDate();
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
}

// With a getTime on Object.prototype as the module loads, the real Date is still found, past it
try {
  const loaded = await loadedUnder('object-prototype-get-time-dates', () => {
    Object.defineProperty(Object.prototype, 'getTime', { value: () => 0, configurable: true, writable: true });
  });
  assert.equal(loaded.isDate(real), true);
  assert.equal(loaded.timeOf(real), 86_400_000);
  assert.equal(loaded.timeOf(loaded.parseDate()('1970-01-02T00:00:00.000Z').value), 86_400_000);
  assert.equal(loaded.isDate({}), false);
} finally {
  Reflect.deleteProperty(Object.prototype, 'getTime');
}

console.log('package date mock checks passed');
