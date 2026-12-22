import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { blake2xbPrefix } from '../hash/blake2xb';
import { FOLLY_VECTOR_SHA256 } from '../lthash/folly-vector';
import { DEPLOYED, type LtHashParams, hashItemWords, utf8 } from '../lthash/lthash';
import {
  CHALLENGE_PARAMS,
  INFO_LIMIT,
  ITEM_COUNT,
  MAX_COUNT,
  MODULUS,
  QUERY_BUDGET,
  createItemPool,
  createZeroMultisetChallenge,
  evaluateMultiset,
  explainMultiset,
  itemName,
  readCounts,
  type ItemPool,
} from './zero-multiset';

/**
 * Expected values from python/fixtures/zero-multiset.json. They were produced by a
 * pure-Python BLAKE2b written from RFC 7693 and anchored to two published values, never
 * by this lab's code — see the fixture's own `source` and `computed_with` fields.
 */
const fixture = JSON.parse(
  readFileSync(new URL('../../python/fixtures/zero-multiset.json', import.meta.url), 'utf8'),
) as {
  words: number; bits: number; modulus: number; item_count: number; max_count: number;
  tag: string; items: string[]; vectors: number[][];
  winning_counts: number[]; winning_total_copies: number; winning_digest: number[];
  control_counts: number[]; control_digest: number[];
  all_ones_digest: number[]; all_ones_first_non_zero_word: number;
  rfc7693_blake2b512_abc: string; folly_lthash16_1024_sha256: string;
  folly_lthash16_1024_first_16_bytes: string;
};

const pool = (tag = fixture.tag): ItemPool => createItemPool(tag);

type Info = {
  words: number; bits: number; modulus: number; items: string[]; max_count: number; calls: number;
};
const info = async (game: { oracles: Record<string, (argument: unknown) => Promise<unknown>> }): Promise<Info> =>
  await game.oracles.info(null) as Info;

const twos = (value: number): number => {
  let bits = 0;
  while (value % 2 === 0) {
    value /= 2;
    bits += 1;
  }
  return bits;
};

const inverseOdd = (odd: number, modulus: number): number => {
  for (let candidate = 1; candidate < modulus; candidate += 2) {
    if ((candidate * odd) % modulus === 1) return candidate;
  }
  throw new Error('not invertible');
};

/**
 * The reference attack, for the tests only: a non-zero kernel vector of the matrix whose
 * columns are the item vectors, found by column elimination with the pivot that has the
 * fewest factors of two. The same algorithm stands, commented, in python/solutions/.
 */
function relation(vectors: readonly (readonly number[])[], modulus: number): number[] {
  const items = vectors.length;
  const rows = vectors[0].map((_, word) => vectors.map((vector) => vector[word] % modulus));
  const combo: number[][] = vectors.map((_, index) => vectors.map((__, other) => (index === other ? 1 : 0)));
  let column = 0;
  for (const row of rows) {
    let best = -1;
    for (let candidate = column; candidate < items; candidate += 1) {
      if (row[candidate] !== 0 && (best < 0 || twos(row[candidate]) < twos(row[best]))) best = candidate;
    }
    if (best < 0) continue;
    if (best !== column) {
      for (const other of rows) [other[column], other[best]] = [other[best], other[column]];
      [combo[column], combo[best]] = [combo[best], combo[column]];
    }
    const shift = modulus === 1 ? 0 : twos(row[column]);
    const inverse = modulus === 1 ? 0 : inverseOdd(row[column] / 2 ** shift, modulus);
    for (let other = column + 1; other < items; other += 1) {
      if (row[other] === 0) continue;
      const factor = ((row[other] / 2 ** shift) * inverse) % modulus;
      for (const line of rows) line[other] = ((line[other] - factor * line[column]) % modulus + modulus) % modulus;
      combo[other] = combo[other].map((value, k) => ((value - factor * combo[column][k]) % modulus + modulus) % modulus);
    }
    column += 1;
    if (column === items) break;
  }
  for (let free = column; free < items; free += 1) {
    if (combo[free].some((value) => value !== 0)) return combo[free];
  }
  throw new Error('no kernel vector found');
}

/** The control: the same elimination modulo 2, scaled up. Its digest is zero, its counts are even. */
const scaledModuloTwo = (vectors: readonly (readonly number[])[]): number[] =>
  relation(vectors, 2).map((value) => (value * (MODULUS / 2)) % MODULUS);

const vectorsOf = (given: ItemPool): number[][] => given.vectors.map((vector) => Array.from(vector));

describe('LtHash zero-multiset Challenge', () => {
  it('pins the instance, the limits and the values info() discloses', async () => {
    expect(CHALLENGE_PARAMS).toEqual({ N: 24, d: 8 });
    expect([ITEM_COUNT, MODULUS, MAX_COUNT, QUERY_BUDGET, INFO_LIMIT]).toEqual([25, 256, 255, 1, 8]);
    expect(ITEM_COUNT).toBe(CHALLENGE_PARAMS.N + 1);
    const given = pool();
    const disclosed = await info(createZeroMultisetChallenge({ pool: given }));
    expect(disclosed).toEqual({
      words: 24, bits: 8, modulus: 256, items: fixture.items, max_count: 255, calls: 1,
    });
    expect(disclosed.items).toHaveLength(ITEM_COUNT);
    expect(itemName(fixture.tag, 7)).toBe('lt-7f3a91c2-07');
    // The vectors are only handed out by the counted call, never by info().
    expect(JSON.stringify(disclosed)).not.toContain(String(fixture.vectors[0][0]));
    const game = createZeroMultisetChallenge({ pool: given });
    expect(await game.oracles.vectors(null)).toEqual(fixture.vectors);
  });

  it('reproduces the independent fixture vectors, answers and published anchors', () => {
    const given = pool();
    expect(given.names).toEqual(fixture.items);
    expect(vectorsOf(given)).toEqual(fixture.vectors);
    for (const vector of fixture.vectors) {
      expect(vector).toHaveLength(fixture.words);
      expect(vector.every((word) => Number.isInteger(word) && word >= 0 && word < MODULUS)).toBe(true);
    }

    const winning = evaluateMultiset(given, fixture.winning_counts);
    expect(winning.won).toBe(true);
    expect(Array.from(winning.digest)).toEqual(fixture.winning_digest);
    expect(winning.totalCopies).toBe(fixture.winning_total_copies);

    const control = evaluateMultiset(given, fixture.control_counts);
    expect(Array.from(control.digest)).toEqual(fixture.control_digest);
    expect({ digestZero: control.digestZero, primitive: control.primitive, won: control.won })
      .toEqual({ digestZero: true, primitive: false, won: false });

    const ones = evaluateMultiset(given, Array.from({ length: ITEM_COUNT }, () => 1));
    expect(Array.from(ones.digest)).toEqual(fixture.all_ones_digest);
    expect(ones.firstNonZeroWord).toBe(fixture.all_ones_first_non_zero_word);

    // The two published anchors the fixture's own implementation was validated against.
    expect(fixture.folly_lthash16_1024_sha256).toBe(FOLLY_VECTOR_SHA256);
    expect(fixture.rfc7693_blake2b512_abc).toHaveLength(128);
    const deployed: LtHashParams = DEPLOYED;
    expect(hashItemWords(deployed, utf8('a'))).toHaveLength(1024);
    expect(blake2xbPrefix(utf8('a'), 2048, 2).length).toBe(2);
  });

  it('is won by a primitive relation in fresh games and never by a relation modulo 2', async () => {
    for (let trial = 0; trial < 2; trial += 1) {
      const game = createZeroMultisetChallenge();
      const given = await game.oracles.vectors(null) as number[][];
      const outcome = await game.finish(game.parseResult(relation(given, MODULUS)));
      expect(outcome).toMatchObject({ won: true, title: 'A multiset that hashes to zero' });

      const other = createZeroMultisetChallenge();
      const lost = await other.finish(other.parseResult(
        scaledModuloTwo(await other.oracles.vectors(null) as number[][]),
      ));
      expect(lost).toMatchObject({ won: false, title: 'Every count is even' });
      expect(lost.detail).toContain('All 24 words are 0');
    }
  });

  it('draws a new tag, new items and a new relation for every game', async () => {
    const [first, second] = [createItemPool(), createItemPool()];
    expect(first.tag).not.toBe(second.tag);
    expect(first.tag).toMatch(/^[0-9a-f]{8}$/);
    expect(first.names).not.toEqual(second.names);
    expect(vectorsOf(first)).not.toEqual(vectorsOf(second));
    for (const given of [first, second]) {
      expect(given.names).toEqual(given.names.map((_, index) => itemName(given.tag, index)));
      for (let index = 0; index < ITEM_COUNT; index += 1) {
        expect(Array.from(given.vectors[index]))
          .toEqual(Array.from(hashItemWords(CHALLENGE_PARAMS, utf8(given.names[index]))));
      }
    }
    // A relation found in one game does not hold in the next one.
    const reused = evaluateMultiset(second, relation(vectorsOf(first), MODULUS));
    expect(reused).toMatchObject({ won: false, digestZero: false });
  });

  it('needs copies, a zero digest and an odd count, each on its own', () => {
    const given = pool();
    const conditions = (counts: readonly number[]): unknown => {
      const { hasCopies, digestZero, primitive, won } = evaluateMultiset(given, counts);
      return { hasCopies, digestZero, primitive, won };
    };
    expect(conditions(fixture.winning_counts))
      .toEqual({ hasCopies: true, digestZero: true, primitive: true, won: true });
    // No copies: the empty multiset hashes to zero and must not win.
    expect(conditions(Array.from({ length: ITEM_COUNT }, () => 0)))
      .toEqual({ hasCopies: false, digestZero: true, primitive: false, won: false });
    // A zero digest with even counts only, and an odd count with a digest that is not zero.
    expect(conditions(fixture.control_counts))
      .toEqual({ hasCopies: true, digestZero: true, primitive: false, won: false });
    expect(conditions(Array.from({ length: ITEM_COUNT }, (_, index) => (index === 0 ? 1 : 0))))
      .toEqual({ hasCopies: true, digestZero: false, primitive: true, won: false });
    // One copy of every item: word 0 of that digest happens to be zero and word 1 does not,
    // so this is the case that insists every one of the 24 words is looked at.
    expect(fixture.all_ones_digest[0]).toBe(0);
    expect(fixture.all_ones_digest.some((word) => word !== 0)).toBe(true);
    expect(conditions(Array.from({ length: ITEM_COUNT }, () => 1)))
      .toEqual({ hasCopies: true, digestZero: false, primitive: true, won: false });
    // One wrong word is enough to lose: add one more copy of the last item.
    const nudged = [...fixture.winning_counts];
    nudged[ITEM_COUNT - 1] = (nudged[ITEM_COUNT - 1] + 1) % MODULUS;
    const spoiled = evaluateMultiset(given, nudged);
    expect(spoiled).toMatchObject({ hasCopies: true, digestZero: false, won: false });
    expect(spoiled.firstNonZeroWord).toBeGreaterThanOrEqual(0);
    // Halving the even control gives a relation one bit smaller, which is what it really is.
    const halved = fixture.control_counts.map((count) => count / 2);
    const smaller = halved.reduce<number[]>(
      (sum, count, item) => sum.map((word, index) => (word + count * fixture.vectors[item][index]) % (MODULUS / 2)),
      Array.from({ length: fixture.words }, () => 0),
    );
    expect(smaller.every((word) => word === 0)).toBe(true);
    // The lab's own set mode refuses the winning answer, because it repeats items.
    expect(evaluateMultiset(given, fixture.winning_counts).setMode).toContain('already in the set');
    // Two copies are already one too many in set mode.
    expect(evaluateMultiset(given, Array.from({ length: ITEM_COUNT }, (_, index) => (index === 3 ? 2 : 0))).setMode)
      .toContain(`"${fixture.items[3]}" is already in the set`);
    expect(evaluateMultiset(given, Array.from({ length: ITEM_COUNT }, () => 1)).setMode)
      .toBe("The lab's set mode accepts the same answer, but its digest is not zero.");
    // The running digest and the lab's recomputation agree in every case.
    for (const counts of [fixture.winning_counts, fixture.control_counts, nudged]) {
      const result = evaluateMultiset(given, counts);
      expect(Array.from(result.digest)).toEqual(Array.from(result.recomputed));
    }
  });

  it('names the first thing that went wrong in plain words', () => {
    const given = pool();
    const explain = (counts: readonly number[]): string => {
      const result = evaluateMultiset(given, counts);
      const { title, detail } = explainMultiset(result, counts);
      return `${title}: ${detail}`;
    };
    expect(explain(fixture.winning_counts)).toContain('All 24 words of the digest are 0 after 2792 copies');
    expect(explain(fixture.winning_counts)).toContain('which is odd, so your counts are not a solution modulo 128 multiplied by 2.');
    // The win names what the lab's set mode does with the same answer, in the lab's own words.
    expect(explain(fixture.winning_counts)).toContain(
      'The lab\'s set mode refuses the same answer: "lt-7f3a91c2-00" is already in the set — in set mode an item can be added once; switch to signed-count arithmetic to add it again.',
    );
    // One copy is one copy.
    expect(explain(Array.from({ length: ITEM_COUNT }, (_, index) => (index === 0 ? 1 : 0))))
      .toContain('Your 1 copy must make every one of the 24 words 0');
    expect(explain(Array.from({ length: ITEM_COUNT }, () => 0)))
      .toContain('No copies at all: Every one of your 25 counts is 0');
    expect(explain(Array.from({ length: ITEM_COUNT }, () => 1)))
      .toContain(`Word ${fixture.all_ones_first_non_zero_word} of the digest is ${fixture.all_ones_digest[fixture.all_ones_first_non_zero_word]}, not 0`);
    expect(explain(Array.from({ length: ITEM_COUNT }, () => 1))).toContain('modulo 256');
    expect(explain(fixture.control_counts)).toContain('Every count is even');
    expect(explain(fixture.control_counts)).toContain('now modulo 128');
  });

  it('stops the game on a wrong return type, a bad count, an argument or a second call', async () => {
    const given = pool();
    const game = createZeroMultisetChallenge({ pool: given });
    expect(game.parseResult(fixture.winning_counts)).toEqual(fixture.winning_counts);
    expect(() => readCounts(new Uint8Array(ITEM_COUNT))).toThrow(/returned bytes/);
    for (const wrong of [7, null, 'counts', { counts: [] }]) {
      expect(() => readCounts(wrong)).toThrow(/must return a list of 25 whole numbers/);
    }
    expect(() => readCounts(Array.from({ length: 24 }, () => 0))).toThrow(/exactly 25 counts/);
    expect(() => readCounts(Array.from({ length: 26 }, () => 0))).toThrow(/you returned 26/);
    const counts = Array.from({ length: ITEM_COUNT }, () => 0);
    expect(() => readCounts([...counts.slice(1), 1.5])).toThrow(/Count 24 is not a whole number/);
    expect(() => readCounts([...counts.slice(1), '3'])).toThrow(/not a whole number/);
    expect(() => readCounts([-1, ...counts.slice(1)])).toThrow(/Count 0 is -1/);
    expect(() => readCounts([MODULUS, ...counts.slice(1)])).toThrow(/256 copies of one item add nothing/);
    expect(() => readCounts([MAX_COUNT, ...counts.slice(1)])).not.toThrow();

    await expect(game.oracles.info('please')).rejects.toThrow(/nothing between the parentheses/);
    await expect(game.oracles.info(null)).rejects.toThrow(/ended/);

    const twice = createZeroMultisetChallenge({ pool: given });
    await twice.oracles.vectors(null);
    await expect(twice.oracles.vectors(null)).rejects.toThrow(/Over budget/);
    const argued = createZeroMultisetChallenge({ pool: given });
    await expect(argued.oracles.vectors(3)).rejects.toThrow(/vector of every item/);

    const busy = createZeroMultisetChallenge({ pool: given });
    for (let call = 0; call < INFO_LIMIT; call += 1) await busy.oracles.info(null);
    await expect(busy.oracles.info(null)).rejects.toThrow(/at most 8 calls/);
  });

  it('records the counts, the digest and what set mode says', async () => {
    const game = createZeroMultisetChallenge({ pool: pool() });
    const outcome = await game.finish(game.parseResult(fixture.winning_counts));
    expect(outcome.record).toMatchObject({
      exercise: 'zero-multiset',
      words: 24,
      bits: 8,
      items: fixture.items,
      counts: fixture.winning_counts,
      total_copies: fixture.winning_total_copies,
      digest: fixture.winning_digest,
      first_non_zero_word: -1,
      running_equals_recomputed: true,
      hash_evaluations: fixture.winning_total_copies,
      has_copies: true,
      digest_is_zero: true,
      one_count_is_odd: true,
    });
    expect((outcome.record as { odd_counts: number }).odd_counts)
      .toBe(fixture.winning_counts.filter((count) => count % 2 === 1).length);
    expect(String((outcome.record as { set_mode: string }).set_mode)).toContain('already in the set');
    expect(outcome.queries.map((entry) => entry.method)).toEqual([]);
  });
});
