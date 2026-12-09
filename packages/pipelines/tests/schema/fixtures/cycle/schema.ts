// A user built from the namespace of `./fields`, which imports this module. Loaded through `./fields`, this module
// runs first, so it builds the user while the namespace's bindings are not there yet
import * as S from '@/schema';

import * as fields from './fields';

export type User = { name: string; friend?: User | undefined };

/** Whether the namespace could be read when the user was built. */
export const readableAtBuild = ((): boolean => {
  try {
    Object.keys(fields);
    return true;
  } catch {
    return false;
  }
})();

export const user: S.Validator<unknown, User> = S.object(fields);
