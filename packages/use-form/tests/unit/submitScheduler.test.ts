import { describe, test, expect, mock } from 'bun:test';

import { createSubmitScheduler } from '../../src/submitScheduler';

type Values = { name: string };

/** A `run` whose submissions stay pending until the test settles them, in call order. */
const createDeferredRun = () => {
  const pending: Array<PromiseWithResolvers<string>> = [];
  const run = mock((_values: Values, _asked: boolean) => {
    const submission = Promise.withResolvers<string>();
    pending.push(submission);
    return submission.promise;
  });
  return { run, pending };
};

/** An `ask`, which a call passes to ask for its submission. */
const createAsk = () => mock((_values: Values) => {});

describe('createSubmitScheduler', () => {
  test('starts a run with the current values when idle', async () => {
    const scheduler = createSubmitScheduler<Values, string>();
    const { run, pending } = createDeferredRun();

    const outcome = scheduler.submit(() => ({ name: 'a' }), run);

    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({ name: 'a' }, false);

    pending[0]!.resolve('saved');
    expect(await outcome).toBe('saved');
  });

  test('a call with the same values while running returns the running promise', async () => {
    const scheduler = createSubmitScheduler<Values, string>();
    const { run, pending } = createDeferredRun();

    const first = scheduler.submit(() => ({ name: 'a' }), run);
    // A new object with the same content, as a re-render would produce
    const second = scheduler.submit(() => ({ name: 'a' }), run);

    expect(second).toBe(first);
    expect(run).toHaveBeenCalledTimes(1);

    pending[0]!.resolve('saved');
    expect(await second).toBe('saved');
  });

  test('a call with changed values waits for the running submission, then runs with the values at that moment', async () => {
    const scheduler = createSubmitScheduler<Values, string>();
    const { run, pending } = createDeferredRun();
    let values: Values = { name: 'a' };
    const getValues = () => values;

    const first = scheduler.submit(getValues, run);
    values = { name: 'ab' };
    const second = scheduler.submit(getValues, run);
    // Edited again after the call: the follow-up reads the values when it starts
    values = { name: 'abc' };

    expect(run).toHaveBeenCalledTimes(1);

    pending[0]!.resolve('first');
    await first;

    expect(run).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenLastCalledWith({ name: 'abc' }, false);

    pending[1]!.resolve('second');
    expect(await second).toBe('second');
  });

  test('calls while a follow-up waits share it, and it uses the most recent run', async () => {
    const scheduler = createSubmitScheduler<Values, string>();
    const running = createDeferredRun();
    const earlier = createDeferredRun();
    const later = createDeferredRun();

    const first = scheduler.submit(() => ({ name: 'a' }), running.run);
    const second = scheduler.submit(() => ({ name: 'ab' }), earlier.run);
    const third = scheduler.submit(() => ({ name: 'abc' }), later.run);

    expect(third).toBe(second);

    running.pending[0]!.resolve('first');
    await first;

    expect(earlier.run).not.toHaveBeenCalled();
    expect(later.run).toHaveBeenCalledTimes(1);
    expect(later.run).toHaveBeenCalledWith({ name: 'abc' }, false);

    later.pending[0]!.resolve('follow-up');
    expect(await second).toBe('follow-up');
  });

  test('a call after a submission settled starts a new one', async () => {
    const scheduler = createSubmitScheduler<Values, string>();
    const { run, pending } = createDeferredRun();

    const first = scheduler.submit(() => ({ name: 'a' }), run);
    pending[0]!.resolve('first');
    await first;

    const second = scheduler.submit(() => ({ name: 'a' }), run);

    expect(second).not.toBe(first);
    expect(run).toHaveBeenCalledTimes(2);

    pending[1]!.resolve('second');
    expect(await second).toBe('second');
  });

  test('a rejected submission still starts its follow-up, and the next call starts fresh', async () => {
    const scheduler = createSubmitScheduler<Values, string>();
    const { run, pending } = createDeferredRun();

    const first = scheduler.submit(() => ({ name: 'a' }), run);
    const second = scheduler.submit(() => ({ name: 'ab' }), run);

    const firstFailure = new Error('first failed');
    pending[0]!.reject(firstFailure);
    expect(await first.catch((error: unknown) => error)).toBe(firstFailure);

    expect(run).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenLastCalledWith({ name: 'ab' }, false);

    const followUpFailure = new Error('follow-up failed');
    pending[1]!.reject(followUpFailure);
    expect(await second.catch((error: unknown) => error)).toBe(followUpFailure);

    const third = scheduler.submit(() => ({ name: 'ab' }), run);

    expect(third).not.toBe(second);
    expect(run).toHaveBeenCalledTimes(3);

    pending[2]!.resolve('third');
    expect(await third).toBe('third');
  });

  test('retire makes a waiting follow-up submit the given values', async () => {
    const scheduler = createSubmitScheduler<{ n: number }, string>();
    const first = Promise.withResolvers<string>();
    const run = mock((v: { n: number }) => (v.n === 1 ? first.promise : Promise.resolve('second')));
    let live = { n: 1 };
    void scheduler.submit(() => live, run);
    live = { n: 2 };
    const followUp = scheduler.submit(() => live, run);
    scheduler.retire({ n: 2 });
    live = { n: 3 };
    first.resolve('first');
    expect(await followUp).toBe('second');
    expect(run.mock.calls[1]?.[0]).toEqual({ n: 2 });
  });

  test('isBusy is true while a submission runs or a follow-up waits', async () => {
    const scheduler = createSubmitScheduler<Values, string>();
    const { run, pending } = createDeferredRun();
    expect(scheduler.isBusy()).toBe(false);

    const first = scheduler.submit(() => ({ name: 'a' }), run);
    expect(scheduler.isBusy()).toBe(true);

    const second = scheduler.submit(() => ({ name: 'b' }), run);
    pending[0]!.resolve('one');
    await first;
    await Promise.resolve();
    expect(scheduler.isBusy()).toBe(true);

    pending[1]!.resolve('two');
    await second;
    await Promise.resolve();
    expect(scheduler.isBusy()).toBe(false);
  });

  test('onIdle is called when the scheduler goes idle, not when a follow-up starts', async () => {
    const onIdle = mock(() => {});
    const scheduler = createSubmitScheduler<Values, string>(onIdle);
    const { run, pending } = createDeferredRun();

    const first = scheduler.submit(() => ({ name: 'a' }), run);
    const second = scheduler.submit(() => ({ name: 'b' }), run);

    pending[0]!.resolve('one');
    await first;
    await Promise.resolve();
    expect(onIdle).toHaveBeenCalledTimes(0);

    pending[1]!.resolve('two');
    await second;
    await Promise.resolve();
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  // A call that passes `ask` asks for the submission it starts or joins, as the app's handleSubmit does. Auto-save's
  // call doesn't, and the form only ever makes it while nothing runs, so it always starts one: the cases where it joins
  // or waits are driven here.
  describe('asking for a submission', () => {
    test('a call that asks starts its submission asked for, and one that doesn’t, not', async () => {
      const scheduler = createSubmitScheduler<Values, string>();
      const { run, pending } = createDeferredRun();
      const ask = createAsk();

      const asked = scheduler.submit(() => ({ name: 'a' }), run, ask);
      expect(run).toHaveBeenLastCalledWith({ name: 'a' }, true);
      // run is told, so ask isn't called for it
      expect(ask).not.toHaveBeenCalled();
      pending[0]!.resolve('one');
      await asked;

      const quiet = scheduler.submit(() => ({ name: 'b' }), run);
      expect(run).toHaveBeenLastCalledWith({ name: 'b' }, false);
      pending[1]!.resolve('two');
      await quiet;
    });

    test('a call that asks and joins a running submission nobody asked for asks at once, with the running values, and a later one doesn’t', async () => {
      const scheduler = createSubmitScheduler<Values, string>();
      const { run, pending } = createDeferredRun();
      const runningValues = { name: 'a' };
      const first = createAsk();
      const second = createAsk();

      const quiet = scheduler.submit(() => runningValues, run);
      const joined = scheduler.submit(() => ({ name: 'a' }), run, first);

      expect(joined).toBe(quiet);
      expect(first).toHaveBeenCalledTimes(1);
      expect(first.mock.calls[0]?.[0]).toBe(runningValues);

      expect(scheduler.submit(() => ({ name: 'a' }), run, second)).toBe(quiet);
      expect(second).not.toHaveBeenCalled();
      expect(first).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledTimes(1);

      pending[0]!.resolve('saved');
      expect(await joined).toBe('saved');
    });

    test('a call that asks and joins a running submission asked for from its start doesn’t ask again', async () => {
      const scheduler = createSubmitScheduler<Values, string>();
      const { run, pending } = createDeferredRun();
      const first = createAsk();
      const second = createAsk();

      const asked = scheduler.submit(() => ({ name: 'a' }), run, first);
      expect(scheduler.submit(() => ({ name: 'a' }), run, second)).toBe(asked);

      expect(run).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledWith({ name: 'a' }, true);
      expect(first).not.toHaveBeenCalled();
      expect(second).not.toHaveBeenCalled();

      pending[0]!.resolve('saved');
      await asked;
    });

    test('a follow-up a call that asks queued starts asked for', async () => {
      const scheduler = createSubmitScheduler<Values, string>();
      const { run, pending } = createDeferredRun();
      const ask = createAsk();

      const quiet = scheduler.submit(() => ({ name: 'a' }), run);
      const followUp = scheduler.submit(() => ({ name: 'ab' }), run, ask);
      // It waits: nothing is asked for until it starts
      expect(ask).not.toHaveBeenCalled();
      expect(run).toHaveBeenCalledTimes(1);

      pending[0]!.resolve('one');
      await quiet;

      expect(run).toHaveBeenLastCalledWith({ name: 'ab' }, true);
      expect(ask).not.toHaveBeenCalled();
      pending[1]!.resolve('two');
      await followUp;
    });

    test('a follow-up stays asked for when a call that doesn’t ask joins it, though it runs that call’s run', async () => {
      const scheduler = createSubmitScheduler<Values, string>();
      const running = createDeferredRun();
      const asking = createDeferredRun();
      const quiet = createDeferredRun();

      const first = scheduler.submit(() => ({ name: 'a' }), running.run);
      const followUp = scheduler.submit(() => ({ name: 'ab' }), asking.run, createAsk());
      expect(scheduler.submit(() => ({ name: 'abc' }), quiet.run)).toBe(followUp);

      running.pending[0]!.resolve('one');
      await first;

      expect(asking.run).not.toHaveBeenCalled();
      expect(quiet.run).toHaveBeenCalledWith({ name: 'abc' }, true);
      quiet.pending[0]!.resolve('two');
      await followUp;
    });

    test('a follow-up nobody asked for starts unasked, and one a call that asks joined starts asked for', async () => {
      const scheduler = createSubmitScheduler<Values, string>();
      const { run, pending } = createDeferredRun();
      const ask = createAsk();

      const first = scheduler.submit(() => ({ name: 'a' }), run);
      const unasked = scheduler.submit(() => ({ name: 'ab' }), run);
      pending[0]!.resolve('one');
      await first;
      expect(run).toHaveBeenLastCalledWith({ name: 'ab' }, false);

      const askedLater = scheduler.submit(() => ({ name: 'abc' }), run);
      expect(scheduler.submit(() => ({ name: 'abcd' }), run, ask)).toBe(askedLater);
      pending[1]!.resolve('two');
      await unasked;

      expect(run).toHaveBeenLastCalledWith({ name: 'abcd' }, true);
      expect(ask).not.toHaveBeenCalled();
      pending[2]!.resolve('three');
      await askedLater;
    });

    test('a retired follow-up stays asked for', async () => {
      const scheduler = createSubmitScheduler<Values, string>();
      const { run, pending } = createDeferredRun();

      const first = scheduler.submit(() => ({ name: 'a' }), run);
      const followUp = scheduler.submit(() => ({ name: 'ab' }), run, createAsk());
      scheduler.retire({ name: 'retired' });
      pending[0]!.resolve('one');
      await first;

      expect(run).toHaveBeenLastCalledWith({ name: 'retired' }, true);
      pending[1]!.resolve('two');
      await followUp;
    });
  });
});
