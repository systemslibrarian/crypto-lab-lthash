/**
 * Challenge game: find a multiset of items whose LtHash digest is zero.
 *
 * Every game draws a fresh tag, so the 25 items of the pool — and their vectors — are new.
 * The student returns one count per item. The answer is judged by this lab's own `LtHash`
 * in signed-count (multiset) mode: every copy goes through the same `add` the exhibits
 * drive, the running digest is compared with the lab's own `recomputeFromScratch()`, and
 * the same multiset is also offered to the lab's set mode, which refuses any repeat.
 *
 * Nothing here re-implements the hash or the arithmetic: the expansion, the word addition
 * and the duplicate rule all come from src/lthash/lthash.ts.
 */

import {
  createBudgetedGame,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import {
  DuplicateItemError,
  LtHash,
  type LtHashParams,
  hashItemWords,
  wordsEqual,
  zeroDigest,
} from '../lthash/lthash';

/** The reduced instance this exercise runs: 24 words of 8 bits, so the modulus is 256. */
export const CHALLENGE_PARAMS: LtHashParams = { N: 24, d: 8 };

/** The pool holds one item more than there are words, as every exhibit in this lab does. */
export const ITEM_COUNT = CHALLENGE_PARAMS.N + 1;

/** 2^d: the modulus one word is reduced to. */
export const MODULUS = 2 ** CHALLENGE_PARAMS.d;

/** A count runs from 0 to 2^d − 1; 2^d copies of one item add nothing at all. */
export const MAX_COUNT = MODULUS - 1;

/** Counted calls allowed in one game: one call to vectors(), which hashes all 25 items. */
export const QUERY_BUDGET = 1;

/** `oracle.info()` is free and always returns the same values within one game. */
export const INFO_LIMIT = 8;

/** One game's public pool: the item names and the words of their vectors. */
export interface ItemPool {
  readonly tag: string;
  readonly names: readonly string[];
  readonly vectors: readonly Uint32Array[];
}

export interface MultisetEvaluation {
  /** At least one copy went into the multiset. */
  readonly hasCopies: boolean;
  /** Every one of the N words of the multiset's digest is zero. */
  readonly digestZero: boolean;
  /** At least one count is odd, so the relation is not two times a smaller one. */
  readonly primitive: boolean;
  readonly won: boolean;
  /** The digest the lab's LtHash held after every copy was added. */
  readonly digest: Uint32Array;
  /** The lab's own recomputation of the same multiset, word for word. */
  readonly recomputed: Uint32Array;
  /** Index of the first word that is not zero, or −1 when the digest is zero. */
  readonly firstNonZeroWord: number;
  readonly totalCopies: number;
  readonly oddCounts: number;
  /** Hash evaluations the lab's own counted oracle performed while judging. */
  readonly hashEvaluations: number;
  /** What the lab's set mode says about the same multiset, as one sentence. */
  readonly setMode: string;
}

function randomTag(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The name of item number `index` in a game with this tag. */
export function itemName(tag: string, index: number): string {
  return `lt-${tag}-${String(index).padStart(2, '0')}`;
}

/** A fresh pool: new names from a new random tag, hashed by the lab's own expansion. */
export function createItemPool(tag: string = randomTag()): ItemPool {
  const names: string[] = [];
  const vectors: Uint32Array[] = [];
  for (let index = 0; index < ITEM_COUNT; index += 1) {
    const name = itemName(tag, index);
    names.push(name);
    vectors.push(hashItemWords(CHALLENGE_PARAMS, new TextEncoder().encode(name)));
  }
  return { tag, names, vectors };
}

/**
 * Add the multiset to a fresh set-mode LtHash and say, in one sentence, what the lab's set
 * rule does with it. A refusal quotes the lab's own DuplicateItemError.
 */
function setModeVerdict(pool: ItemPool, counts: readonly number[]): string {
  const strict = new LtHash(CHALLENGE_PARAMS, 'set');
  try {
    for (let index = 0; index < counts.length; index += 1) {
      for (let copy = 0; copy < counts[index]; copy += 1) strict.add(pool.names[index]);
    }
  } catch (error) {
    if (error instanceof DuplicateItemError) return `The lab's set mode refuses the same answer: ${error.message}.`;
    throw error;
  }
  return wordsEqual(strict.digest, zeroDigest(CHALLENGE_PARAMS))
    ? "The lab's set mode accepts the same answer, because no item is used twice: this is a finite-set collision."
    : "The lab's set mode accepts the same answer, but its digest is not zero.";
}

const copies = (count: number): string => `${count} ${count === 1 ? 'copy' : 'copies'}`;

/**
 * Build the multiset with the lab's own incremental hash and state each win condition
 * separately. Signed-count mode is the lab's own name for the arithmetic that allows copies.
 */
export function evaluateMultiset(pool: ItemPool, counts: readonly number[]): MultisetEvaluation {
  const running = new LtHash(CHALLENGE_PARAMS, 'multiset');
  let totalCopies = 0;
  for (let index = 0; index < counts.length; index += 1) {
    for (let copy = 0; copy < counts[index]; copy += 1) {
      running.add(pool.names[index]);
      totalCopies += 1;
    }
  }
  const digest = running.digest;
  const recomputed = running.recomputeFromScratch();
  const zero = zeroDigest(CHALLENGE_PARAMS);
  let firstNonZeroWord = -1;
  for (let word = 0; word < CHALLENGE_PARAMS.N; word += 1) {
    if (digest[word] !== 0 || recomputed[word] !== 0) {
      firstNonZeroWord = word;
      break;
    }
  }
  const hasCopies = totalCopies > 0;
  const digestZero = wordsEqual(digest, zero) && wordsEqual(recomputed, zero);
  const oddCounts = counts.filter((count) => count % 2 === 1).length;
  const primitive = oddCounts > 0;
  return {
    hasCopies,
    digestZero,
    primitive,
    won: hasCopies && digestZero && primitive,
    digest,
    recomputed,
    firstNonZeroWord,
    totalCopies,
    oddCounts,
    hashEvaluations: running.queries,
    setMode: setModeVerdict(pool, counts),
  };
}

/** Say what happened in plain words, naming the first condition that failed. */
export function explainMultiset(
  result: MultisetEvaluation,
  counts: readonly number[],
): { readonly title: string; readonly detail: string } {
  if (result.won) {
    const odd = counts.findIndex((count) => count % 2 === 1);
    return {
      title: 'A multiset that hashes to zero',
      detail: `All ${CHALLENGE_PARAMS.N} words of the digest are 0 after ${copies(result.totalCopies)}, and count ${odd} is ${counts[odd]}, which is odd, so your counts are not a solution modulo ${MODULUS / 2} multiplied by 2. ${result.setMode}`,
    };
  }
  if (!result.hasCopies) {
    return {
      title: 'No copies at all',
      detail: `Every one of your ${ITEM_COUNT} counts is 0, so your multiset is empty. An empty multiset always hashes to zero, so it does not count. Use at least one copy.`,
    };
  }
  if (!result.digestZero) {
    const word = result.firstNonZeroWord;
    const value = result.digest[word] !== 0 ? result.digest[word] : result.recomputed[word];
    return {
      title: 'The digest is not zero',
      detail: `Word ${word} of the digest is ${value}, not 0. Your ${copies(result.totalCopies)} must make every one of the ${CHALLENGE_PARAMS.N} words 0 at the same time, modulo ${MODULUS}.`,
    };
  }
  return {
    title: 'Every count is even',
    detail: `All ${CHALLENGE_PARAMS.N} words are 0, but every count is even. Halve every count and the digest is still 0, now modulo ${MODULUS / 2}: your answer is only a solution modulo ${MODULUS / 2}, multiplied by 2, and it never cancels the last bit. At least one count must be odd.`,
  };
}

/** Read the returned counts strictly; every message says what to send instead. */
export function readCounts(raw: unknown): number[] {
  if (raw instanceof Uint8Array) {
    throw new Error(`build_input(oracle) must return a list of ${ITEM_COUNT} whole numbers, but it returned bytes. Return a list, for example [0] * ${ITEM_COUNT}.`);
  }
  if (!Array.isArray(raw)) {
    throw new Error(`build_input(oracle) must return a list of ${ITEM_COUNT} whole numbers: one count for each item, in the order of oracle.info()["items"].`);
  }
  if (raw.length !== ITEM_COUNT) {
    throw new Error(`Wrong length: return exactly ${ITEM_COUNT} counts, one for each item, but you returned ${raw.length}.`);
  }
  const counts: number[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const value: unknown = raw[index];
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      throw new Error(`Count ${index} is not a whole number. Every count says how many copies of that item you use, so it must be a whole number from 0 to ${MAX_COUNT}.`);
    }
    if (value < 0) {
      throw new Error(`Count ${index} is ${value}. A count cannot be negative in this game; use a count from 0 to ${MAX_COUNT}.`);
    }
    if (value > MAX_COUNT) {
      throw new Error(`Count ${index} is ${value}, which is more than ${MAX_COUNT}. A word is modulo ${MODULUS}, so ${MODULUS} copies of one item add nothing: counts run from 0 to ${MAX_COUNT}.`);
    }
    counts.push(value);
  }
  return counts;
}

export interface ZeroMultisetOptions {
  /** A fixed pool for tests. Real games always draw a new tag. */
  readonly pool?: ItemPool;
}

/** One fresh game for the browser Challenge. */
export function createZeroMultisetChallenge(options: ZeroMultisetOptions = {}): StudentGame<number[]> {
  const pool = options.pool ?? createItemPool();
  const info: WireValue = {
    words: CHALLENGE_PARAMS.N,
    bits: CHALLENGE_PARAMS.d,
    modulus: MODULUS,
    items: [...pool.names],
    max_count: MAX_COUNT,
    calls: QUERY_BUDGET,
  };

  return createBudgetedGame<number[]>({
    budget: QUERY_BUDGET,
    publicLimit: INFO_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          const empty = argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0);
          if (!empty) throw new Error('Call oracle.info() with nothing between the parentheses.');
          return info;
        },
      },
      vectors: {
        counted: true,
        run(argument: unknown): WireValue {
          const empty = argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0);
          if (!empty) throw new Error('Call oracle.vectors() with nothing between the parentheses. It returns the vector of every item in the pool.');
          return pool.vectors.map((vector) => Array.from(vector));
        },
      },
    },
    parseResult: readCounts,
    judge(counts: number[]): KitJudgement {
      const result = evaluateMultiset(pool, counts);
      return {
        won: result.won,
        ...explainMultiset(result, counts),
        record: {
          exercise: 'zero-multiset',
          words: CHALLENGE_PARAMS.N,
          bits: CHALLENGE_PARAMS.d,
          items: [...pool.names],
          counts: [...counts],
          total_copies: result.totalCopies,
          odd_counts: result.oddCounts,
          digest: Array.from(result.digest),
          first_non_zero_word: result.firstNonZeroWord,
          running_equals_recomputed: wordsEqual(result.digest, result.recomputed),
          hash_evaluations: result.hashEvaluations,
          set_mode: result.setMode,
          has_copies: result.hasCopies,
          digest_is_zero: result.digestZero,
          one_count_is_odd: result.primitive,
        },
      };
    },
  });
}
