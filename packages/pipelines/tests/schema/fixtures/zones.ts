// The time zones the day tests run in, and what runs a check in one of them

/**
 * The time zones the day tests run in: UTC, either side of it as far as the clocks go, half an hour off, and one whose
 * local midnight is midnight UTC
 */
export const ZONES = [
  'UTC',
  'Africa/Abidjan',
  'America/Chicago',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Pacific/Kiritimati',
  'Etc/GMT+12',
];

/** The hours and minutes of the day the day tests run at: midnight, noon, the evening, and the day's last minute */
export const HOURS = [
  [0, 0],
  [12, 0],
  [18, 30],
  [23, 59],
] as const;

/** Runs `check` with the process's time zone set to `zone`, and puts the one before back. */
export const inZone = (zone: string, check: () => void): void => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    check();
  } finally {
    // Unset, then set again if it was: setting it to undefined would set the text 'undefined'
    delete process.env.TZ;
    if (before !== undefined) process.env.TZ = before;
  }
};

/**
 * `count` spellings of the time zone `name`, from the `from`th on, each with other letters in the other case, which
 * `Intl` reads as the same zone: the nth flips the letters whose bits are set in n, so the 0th is `name` itself.
 */
export const spellingsOf = (name: string, from: number, count: number): string[] => {
  const letters = [...name].flatMap((character, at) => (/[a-z]/i.test(character) ? [at] : []));
  return Array.from({ length: count }, (_, offset) => {
    const flips = from + offset;
    return [...name]
      .map((character, at) => {
        const bit = letters.indexOf(at);
        if (bit === -1 || Math.floor(flips / 2 ** bit) % 2 === 0) return character;
        return character === character.toLowerCase() ? character.toUpperCase() : character.toLowerCase();
      })
      .join('');
  });
};

/**
 * What no check reads a day in: names `Intl` doesn't know, a number, as untyped code can pass one, and offsets, which
 * `Intl` takes as time zones too, last. Every function that takes a time zone throws a `RangeError` for each.
 */
export const NOT_ZONES: readonly string[] = ['Mars/Olympus', '', 5 as never, '-23:59', '+05:30', '-0530', '+00:00'];
