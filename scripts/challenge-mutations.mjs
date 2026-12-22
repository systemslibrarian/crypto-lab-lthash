/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/zero-multiset.ts';
export const testFile = 'src/challenge/zero-multiset.test.ts';

const contract = 'pins the instance, the limits and the values info() discloses';
const published = 'reproduces the independent fixture vectors, answers and published anchors';
const fresh = 'is won by a primitive relation in fresh games and never by a relation modulo 2';
const newGame = 'draws a new tag, new items and a new relation for every game';
const conditions = 'needs copies, a zero digest and an odd count, each on its own';
const explanations = 'names the first thing that went wrong in plain words';
const errors = 'stops the game on a wrong return type, a bad count, an argument or a second call';
const record = 'records the counts, the digest and what set mode says';

export const mutations = [
  // The three win conditions, each dropped or loosened on its own.
  { name: 'copies are no longer needed', owner: conditions,
    before: 'const hasCopies = totalCopies > 0;',
    after: 'const hasCopies = true;' },
  { name: 'only the first word of the digest is checked', owner: conditions,
    before: 'const digestZero = wordsEqual(digest, zero) && wordsEqual(recomputed, zero);',
    after: 'const digestZero = digest[0] === 0;' },
  { name: 'any count that is not zero passes for odd', owner: conditions,
    before: 'const oddCounts = counts.filter((count) => count % 2 === 1).length;',
    after: 'const oddCounts = counts.filter((count) => count !== 0).length;' },
  { name: 'an answer with no copies at all counts as a win', owner: conditions,
    before: 'won: hasCopies && digestZero && primitive,',
    after: 'won: digestZero,' },
  { name: 'the zero digest is dropped from the win', owner: conditions,
    before: 'won: hasCopies && digestZero && primitive,',
    after: 'won: hasCopies && primitive,' },
  { name: 'the odd count is dropped from the win', owner: conditions,
    before: 'won: hasCopies && digestZero && primitive,',
    after: 'won: hasCopies && digestZero,' },
  { name: 'the answer is judged in multiset mode a second time instead of set mode', owner: conditions,
    before: "const strict = new LtHash(CHALLENGE_PARAMS, 'set');",
    after: "const strict = new LtHash(CHALLENGE_PARAMS, 'multiset');" },

  // The instance and the limits the page promises.
  { name: 'the instance is narrower than the page says', owner: contract,
    before: 'export const CHALLENGE_PARAMS: LtHashParams = { N: 24, d: 8 };',
    after: 'export const CHALLENGE_PARAMS: LtHashParams = { N: 16, d: 8 };' },
  { name: 'the modulus has one bit less than the page says', owner: contract,
    before: 'export const MODULUS = 2 ** CHALLENGE_PARAMS.d;',
    after: 'export const MODULUS = 2 ** (CHALLENGE_PARAMS.d - 1);' },
  { name: 'the pool holds as many items as there are words', owner: contract,
    before: 'export const ITEM_COUNT = CHALLENGE_PARAMS.N + 1;',
    after: 'export const ITEM_COUNT = CHALLENGE_PARAMS.N;' },
  { name: 'a count of 2^d is allowed, which adds nothing', owner: contract,
    before: 'export const MAX_COUNT = MODULUS - 1;',
    after: 'export const MAX_COUNT = MODULUS;' },
  { name: 'more free calls than the page says', owner: contract,
    before: 'export const INFO_LIMIT = 8;',
    after: 'export const INFO_LIMIT = 9;' },
  { name: 'a second counted call is allowed', owner: contract,
    before: 'export const QUERY_BUDGET = 1;',
    after: 'export const QUERY_BUDGET = 2;' },
  { name: 'info() hands out the vectors as well', owner: contract,
    before: '    max_count: MAX_COUNT,',
    after: '    max_count: MAX_COUNT,\n    vectors: pool.vectors.map((vector) => Array.from(vector)),' },
  { name: 'the counted call answers with half of every word', owner: contract,
    before: 'return pool.vectors.map((vector) => Array.from(vector));',
    after: 'return pool.vectors.map((vector) => Array.from(vector).map((word) => word >> 1));' },

  // What every game draws afresh, and the expansion it is drawn from.
  { name: 'every game uses the same tag', owner: newGame,
    before: 'const bytes = globalThis.crypto.getRandomValues(new Uint8Array(4));',
    after: 'const bytes = new Uint8Array(4);' },
  { name: 'every item of a game has the same name', owner: contract,
    before: "return `lt-${tag}-${String(index).padStart(2, '0')}`;",
    after: 'return `lt-${tag}-00`;' },
  { name: 'the pool is hashed at the deployed word width', owner: published,
    before: 'vectors.push(hashItemWords(CHALLENGE_PARAMS, new TextEncoder().encode(name)));',
    after: 'vectors.push(hashItemWords({ N: CHALLENGE_PARAMS.N, d: 16 }, new TextEncoder().encode(name)));' },
  { name: 'the digest is built from the wrong item', owner: fresh,
    before: '      running.add(pool.names[index]);',
    after: '      running.add(pool.names[0]);' },

  // Wrong answers must be errors, never losses or wins.
  { name: 'a list of the wrong length is accepted', owner: errors,
    before: 'if (raw.length !== ITEM_COUNT) {',
    after: 'if (false) {' },
  { name: 'a count of 1.5 is accepted', owner: errors,
    before: "if (typeof value !== 'number' || !Number.isInteger(value)) {",
    after: "if (typeof value !== 'number') {" },
  { name: 'a negative count is accepted', owner: errors,
    before: 'if (value < 0) {',
    after: 'if (value < -1) {' },
  { name: 'the upper limit on a count is not enforced', owner: errors,
    before: 'if (value > MAX_COUNT) {',
    after: 'if (value > MODULUS) {' },
  { name: 'bytes are quietly turned into counts', owner: errors,
    before: 'if (raw instanceof Uint8Array) {',
    after: 'if (raw instanceof Uint8Array) return Array.from(raw);\n  if (raw instanceof Uint8Array) {' },
  { name: 'info() accepts an argument', owner: errors,
    before: "          if (!empty) throw new Error('Call oracle.info() with nothing between the parentheses.');",
    after: "          if (false && !empty) throw new Error('Call oracle.info() with nothing between the parentheses.');" },
  { name: 'vectors() accepts an argument', owner: errors,
    before: "          if (!empty) throw new Error('Call oracle.vectors() with nothing between the parentheses. It returns the vector of every item in the pool.');",
    after: "          if (false && !empty) throw new Error('Call oracle.vectors() with nothing between the parentheses. It returns the vector of every item in the pool.');" },
  { name: 'the free call limit is not enforced', owner: errors,
    before: '    publicLimit: INFO_LIMIT,',
    after: '    publicLimit: INFO_LIMIT + 1,' },
  { name: 'the query budget is not enforced', owner: errors,
    before: '    budget: QUERY_BUDGET,',
    after: '    budget: QUERY_BUDGET + 1,' },

  // What the student is told about the game that was just played.
  { name: 'the wrong word is named as the one that is not zero', owner: explanations,
    before: '    const word = result.firstNonZeroWord;',
    after: '    const word = 0;' },
  { name: 'the halved relation is said to live in the same modulus', owner: explanations,
    before: 'the digest is still 0, now modulo ${MODULUS / 2}:',
    after: 'the digest is still 0, now modulo ${MODULUS}:' },
  { name: 'a win no longer says what set mode does with the same answer', owner: explanations,
    before: ' multiplied by 2. ${result.setMode}`,',
    after: ' multiplied by 2.`,' },
  { name: 'set mode quotes no reason for its refusal', owner: explanations,
    before: "return `The lab's set mode refuses the same answer: ${error.message}.`;",
    after: "return `The lab's set mode refuses the same answer.`;" },
  { name: 'one copy is written as copies', owner: explanations,
    before: "`${count} ${count === 1 ? 'copy' : 'copies'}`",
    after: "`${count} copies`" },
  { name: 'an even answer is called odd', owner: explanations,
    before: "    title: 'Every count is even',",
    after: "    title: 'Every count is odd'," },
  { name: 'the record forgets how often the lab hashed', owner: record,
    before: '          hash_evaluations: result.hashEvaluations,',
    after: '          hash_evaluations: 0,' },
  { name: 'the record keeps no digest', owner: record,
    before: '          digest: Array.from(result.digest),',
    after: '          digest: [],' },
];
