import { deepEqual } from './utils';

/**
 * Decides what an overlapping submit does. At most one submission runs at a time,
 * and at most one follow-up waits behind it.
 *
 * @template TValues - The shape of the submitted values
 * @template TOutcome - What a submission resolves to
 */
export type SubmitScheduler<TValues, TOutcome> = {
  /**
   * Submits the current values, or joins a submission that already covers them. A call that passes `ask` asks for the
   * submission it starts or joins. A submission is asked for once any call in it asked, and stays so.
   *
   * | When `submit` is called | It returns | A call that asks |
   * | --- | --- | --- |
   * | nothing is running | a new submission: `run(getValues(), asked)` | starts it asked for |
   * | a follow-up is waiting | that follow-up's promise | makes it start asked for |
   * | running, and `getValues()` deep-equals the running values | the running submission's promise | asks now: `ask(running values)`, unless it is asked for already |
   * | running, with different values | a new follow-up's promise | makes it start asked for |
   *
   * A follow-up starts once the running submission settles, fulfilled or rejected.
   * It uses the `getValues` and `run` of the latest call that joined it, and reads
   * `getValues()` only when it starts, so edits made while it waits are included.
   * Whether it is asked for doesn't come from the latest call: a call that doesn't ask leaves it as it was.
   *
   * @param getValues - Reads the values to submit at the moment a submission starts
   * @param run - Performs one submission. `asked` says whether a call asked for it by the time it starts.
   * @param ask - Given by a call that asks. Called only when the call joins a running submission no call asked for:
   *   once, with the running values, at the call. A submission that starts asked for learns it from `run` instead.
   * @returns The promise of the submission this call started or joined
   */
  submit: (
    getValues: () => TValues,
    run: (values: TValues, asked: boolean) => Promise<TOutcome>,
    ask?: (values: TValues) => void,
  ) => Promise<TOutcome>;

  /**
   * A waiting follow-up submits `values` instead of calling its `getValues`. Used when the form starts over:
   * the running submission and its follow-up still run, for the state they belong to.
   *
   * @param values - The values the waiting follow-up submits. With nothing waiting, nothing changes.
   */
  retire: (values: TValues) => void;

  /** Whether a submission runs. True also while a follow-up waits behind it. */
  isBusy: () => boolean;
};

type Running<TValues, TOutcome> = {
  values: TValues;
  promise: Promise<TOutcome>;
  /** Whether a call asked for it */
  asked: boolean;
};

type FollowUp<TValues, TOutcome> = {
  promise: Promise<TOutcome>;
  resolve: (outcome: Promise<TOutcome>) => void;
  getValues: () => TValues;
  run: (values: TValues, asked: boolean) => Promise<TOutcome>;
  /** Whether a call asked for it */
  asked: boolean;
};

/**
 * Creates a {@link SubmitScheduler}. A double submit of the same values shares one
 * submission, and an edit made while a submission runs is submitted after it, not dropped.
 *
 * @template TValues - The shape of the submitted values
 * @template TOutcome - What a submission resolves to
 * @param onIdle - Called each time the scheduler goes idle: when a submission settles and no follow-up starts after
 *   it. Not when a follow-up starts.
 * @returns A scheduler with no submission running
 *
 * @example
 * const scheduler = createSubmitScheduler<FormValues, SubmitResult>();
 * const first = scheduler.submit(() => form.values, save);
 * const again = scheduler.submit(() => form.values, save); // same values: again === first
 */
export const createSubmitScheduler = <TValues, TOutcome>(onIdle?: () => void): SubmitScheduler<TValues, TOutcome> => {
  let running: Running<TValues, TOutcome> | undefined;
  let followUp: FollowUp<TValues, TOutcome> | undefined;

  const start = (
    values: TValues,
    run: (values: TValues, asked: boolean) => Promise<TOutcome>,
    asked: boolean,
  ): Promise<TOutcome> => {
    const promise = run(values, asked);
    running = { values, promise, asked };

    // Clearing the running state and starting the follow-up happen in one step,
    // so no call can slip in between and start a second submission alongside it.
    const settle = () => {
      running = undefined;
      const next = followUp;
      if (next) {
        followUp = undefined;
        next.resolve(start(next.getValues(), next.run, next.asked));
      } else {
        onIdle?.();
      }
    };
    void promise.then(settle, settle);

    return promise;
  };

  const submit = (
    getValues: () => TValues,
    run: (values: TValues, asked: boolean) => Promise<TOutcome>,
    ask?: (values: TValues) => void,
  ): Promise<TOutcome> => {
    const asks = ask !== undefined;

    if (followUp) {
      followUp.getValues = getValues;
      followUp.run = run;
      followUp.asked ||= asks;
      return followUp.promise;
    }

    if (!running) return start(getValues(), run, asks);

    if (deepEqual(getValues(), running.values)) {
      if (ask && !running.asked) {
        // Recorded first, so a call made from inside ask doesn't ask again
        running.asked = true;
        ask(running.values);
      }
      return running.promise;
    }

    let resolve!: (outcome: Promise<TOutcome>) => void;
    const promise = new Promise<TOutcome>((resolvePromise) => {
      resolve = resolvePromise;
    });
    followUp = { promise, resolve, getValues, run, asked: asks };
    return promise;
  };

  const retire = (values: TValues): void => {
    if (followUp) followUp.getValues = () => values;
  };

  const isBusy = (): boolean => running !== undefined;

  return { submit, retire, isBusy };
};
