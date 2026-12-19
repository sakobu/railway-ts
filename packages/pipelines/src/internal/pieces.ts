// Errors as the library's own validators hand them to each other: a combinator that fails gives a piece, its own errors
// and its children's pieces in order, where it gave a list of copies of theirs, so no error is copied once for each
// level above it. The function users call makes the list once (`listOf`). A piece is never changed once made: a union's
// answer kept in a run is one piece, under every member that reaches it.
//
// Not part of the package's API.

import { err, type Result } from '../result';

import type { ValidationError } from '../schema/core';

/** A combinator's errors: its own and its children's pieces, in the order its list gives them. */
export type Gathered = { readonly kind: 'gathered'; readonly pieces: readonly Piece[] };

/** A failing union's errors: the pieces of the members it reports, in order, and its `errorPrefix`, undefined for none. */
export type UnionPieces = {
  readonly kind: 'union';
  readonly pieces: readonly Piece[];
  readonly prefix: string | undefined;
};

/** A failing answer's errors inside the library: a list, as a check of one value gives, or a node of pieces. */
export type Piece = readonly ValidationError[] | Gathered | UnionPieces;

/**
 * The errors a validator not in the registry gave (a validator of your own, a `Proxy`, another copy's), as it gave
 * them: read and copied ({@link arrived}) where a combinator reads them, so that it reads them when and as 0.17.1 did.
 */
export type Given = { readonly kind: 'given'; readonly list: Iterable<ValidationError> };

/** What a validator's inner form answers: its errors as a piece, or as a validator not in the registry gave them. */
export type Answer<O> = Result<O, Piece | Given>;

/** Whether a piece is a list. */
const isList = (piece: Piece | Given): piece is readonly ValidationError[] => Array.isArray(piece);

/**
 * A combinator's errors as one piece: its one piece as it came, or the pieces gathered in order.
 *
 * @param pieces - Its own errors and its children's pieces, in order: one or more
 * @returns One piece
 */
export const gathered = (pieces: readonly Piece[]): Piece =>
  pieces.length === 1 ? pieces[0]! : { kind: 'gathered', pieces };

/**
 * A list a validator not in the registry gave, copied once, by reading it as `addErrors()` read it on 0.17.1: one by
 * one, so an `error` that is no list throws a `TypeError`, a list that can be read once is read once, and a list
 * changed afterwards is taken as it was.
 *
 * @param more - The list it gave
 * @returns A list of the same errors, the library's own
 */
const arrived = (more: Iterable<ValidationError>): ValidationError[] => {
  const list: ValidationError[] = [];
  for (const error of more) list.push(error);
  return list;
};

/**
 * A piece, with the list a validator not in the registry gave read and copied: for a combinator that reads its
 * children's errors, where it read them on 0.17.1.
 *
 * @param piece - What a child's failing answer holds
 * @returns The piece to keep
 */
export const settled = (piece: Piece | Given): Piece =>
  !isList(piece) && piece.kind === 'given' ? arrived(piece.list) : piece;

/**
 * A validator's answer as one of the library's own reads it: a failing answer of a validator not in the registry holds
 * its list as it was given ({@link Given}), and a passing one is as it came.
 *
 * @param result - What the validator answered
 * @returns The answer, for the library's own
 */
export const asGiven = <O>(result: Result<O, ValidationError[]>): Answer<O> =>
  result.ok ? result : err({ kind: 'given', list: result.error });

/**
 * The first error of a check's failing answer, which is a list: what a union reads of a check that set a member aside.
 * Undefined for any other piece.
 *
 * @param piece - What the check's failing answer holds
 * @returns Its first error, or undefined
 */
export const firstOf = (piece: Piece | Given): ValidationError | undefined => (isList(piece) ? piece[0] : undefined);

/** Where the walk lists errors: the list, and, below a union's node, the errors listed and the unions' nodes met there. */
type Into = { readonly list: ValidationError[]; readonly seen: Set<object> | undefined };

/** A prefixed union's node being walked: once its pieces are, its copies go to the list above. */
type Prefixed = { readonly node: UnionPieces; readonly above: Into };

/** One node's pieces as the walk goes through them, in order, from `next`. */
type Frame = {
  readonly pieces: readonly Piece[];
  next: number;
  readonly into: Into;
  readonly prefixed: Prefixed | undefined;
};

/** Each prefixed union's node's copies, made once and given wherever the node is met. */
const copiesOf = new WeakMap<UnionPieces, readonly ValidationError[]>();

/** Lists errors in order, but those the union's record above them has listed already. */
const addAll = (into: Into, errors: readonly ValidationError[]): void => {
  const { list, seen } = into;
  if (seen === undefined) {
    for (const error of errors) list.push(error);
    return;
  }
  for (const error of errors) {
    // One look-up an error: the record grows only by one it has not listed
    const { size } = seen;
    seen.add(error);
    if (seen.size > size) list.push(error);
  }
};

/**
 * Starts on a piece: lists a list's errors, and puts a node's pieces on the stack, but a union's node its record has
 * met before, which listed then all it holds.
 */
const enter = (piece: Piece, into: Into, stack: Frame[]): void => {
  if (isList(piece)) {
    addAll(into, piece);
    return;
  }
  if (piece.kind === 'gathered') {
    stack.push({ pieces: piece.pieces, next: 0, into, prefixed: undefined });
    return;
  }
  if (into.seen !== undefined) {
    const { size } = into.seen;
    if (into.seen.add(piece).size === size) return;
  }
  if (piece.prefix === undefined) {
    // The outermost union starts the record, and every union below it lists into it
    const record = into.seen === undefined ? { list: into.list, seen: new Set<object>() } : into;
    stack.push({ pieces: piece.pieces, next: 0, into: record, prefixed: undefined });
    return;
  }
  const copies = copiesOf.get(piece);
  if (copies !== undefined) {
    addAll(into, copies);
    return;
  }
  // A prefixed union lists its own errors once each, apart from what is above it, before it copies them
  stack.push({
    pieces: piece.pieces,
    next: 0,
    into: { list: [], seen: new Set() },
    prefixed: { node: piece, above: into },
  });
};

/**
 * The list a node of lists holds, without the walk: every error in order, each once below a union's node, as
 * {@link listOf} lists it. Undefined for a node that holds another node.
 *
 * @param piece - A node, gathered or a union's with no prefix
 * @returns Its errors, a new list, or undefined
 */
const listsOf = (piece: Gathered | UnionPieces): ValidationError[] | undefined => {
  const { pieces } = piece;
  if (!allLists(pieces)) return undefined;
  // One list holds an error once, but a list a validator of your own gave, which a union's node lists each error of once
  if (pieces.length === 1 && (piece.kind !== 'union' || pieces[0]!.length <= 1)) return [...pieces[0]!];
  const into: Into = { list: [], seen: piece.kind === 'union' ? new Set() : undefined };
  for (const each of pieces) addAll(into, each);
  return into.list;
};

/** Whether each piece of a node is a list. */
const allLists = (pieces: readonly Piece[]): pieces is readonly (readonly ValidationError[])[] => {
  for (const each of pieces) if (!isList(each)) return false;
  return true;
};

/**
 * A failing union's node, its prefixed copies made now when it has a prefix ({@link listOf}), as 0.17.1 made them as the
 * union failed: an error that is no object, or whose message throws as it is read, throws then, before anything after
 * the union runs, and a message changed afterwards is listed as it was. A node with no prefix is listed where the
 * answer leaves the library.
 *
 * @param node - The union's node
 * @returns The same node
 */
export const failedUnion = <N extends UnionPieces>(node: N): N => {
  if (node.prefix !== undefined) listOf(node);
  return node;
};

/**
 * The list a piece holds, made once, as the function users call gives it: every error in order, each once from the
 * outermost union's node down, as unions listed them on 0.17.1. Below a union's node, an error listed before is left
 * out, and so is a union's node met before (an answer kept and reached again), at the cost of meeting it. A prefixed
 * union lists the errors below it once each, by a record of its own, and gives copies with its prefix, made once for
 * its node and given wherever it is met, which the record above it holds. Outside any union's node nothing is left
 * out. Each error is the object the validator that made it made, but for a prefixed union's copies.
 *
 * A loop with a stack of its own: a piece as deep as the 500-key limit takes no frames.
 *
 * @param piece - What a failing answer holds
 * @returns Its errors, a new list
 */
export const listOf = (piece: Piece): ValidationError[] => {
  // A list, as a check of one value gives, holds nothing to leave out
  if (isList(piece)) return [...piece];
  // Lists gathered, as an object of checks of one value gives: nothing to leave out either; and below a union's node
  // with no prefix, each error once, by its own record
  if (piece.kind !== 'union' || piece.prefix === undefined) {
    const listed = listsOf(piece);
    if (listed !== undefined) return listed;
  }
  const top: Into = { list: [], seen: undefined };
  const stack: Frame[] = [];
  enter(piece, top, stack);
  while (stack.length > 0) {
    const frame = stack.at(-1)!;
    if (frame.next < frame.pieces.length) {
      const next = frame.pieces[frame.next]!;
      frame.next += 1;
      enter(next, frame.into, stack);
      continue;
    }
    stack.pop();
    if (frame.prefixed === undefined) continue;
    const { node, above } = frame.prefixed;
    const copies = frame.into.list.map((error) => ({ ...error, message: `${node.prefix}: ${error.message}` }));
    copiesOf.set(node, copies);
    addAll(above, copies);
  }
  return top.list;
};
