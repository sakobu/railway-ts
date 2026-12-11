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
