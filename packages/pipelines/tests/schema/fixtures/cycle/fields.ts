// The fields of a user, one of which names the user: this module and `./schema` import each other
import * as S from '@/schema';

import { type User, user } from './schema';

export const name = S.required(S.string());
export const friend: S.Validator<unknown, User | undefined> = S.optional(user);
