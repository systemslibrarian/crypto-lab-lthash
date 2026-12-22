/**
 * student-challenge.ts — the words and settings of the Challenge panel.
 *
 * The panel itself is a shared component. The game and its rules live in
 * challenge/zero-multiset.ts, which judges every answer with this lab's own LtHash.
 */

import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import solution from '../python/solutions/zero_multiset.py?raw';
import starter from '../python/starters/zero_multiset.py?raw';
import {
  CHALLENGE_PARAMS,
  INFO_LIMIT,
  ITEM_COUNT,
  MAX_COUNT,
  MODULUS,
  QUERY_BUDGET,
  createZeroMultisetChallenge,
} from './challenge/zero-multiset';

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return []; }';

const API_HINT =
  `def build_input(oracle) -> list[int]. oracle.info() is free and returns a dictionary with "words" (${CHALLENGE_PARAMS.N}), "bits" (${CHALLENGE_PARAMS.d}), "modulus" (${MODULUS}), "items" (the ${ITEM_COUNT} item names), "max_count" (${MAX_COUNT}) and "calls" (${QUERY_BUDGET}). oracle.vectors() is the one counted call: it returns a list of ${ITEM_COUNT} vectors, each ${CHALLENGE_PARAMS.N} whole numbers from 0 to ${MAX_COUNT}. Return a list of ${ITEM_COUNT} counts in the same order as the items.`;

const QUICK_REFERENCE =
  `In this lab, <code>build_input(oracle)</code> returns a list of ${ITEM_COUNT} whole numbers, for example <code>return [0] * ${ITEM_COUNT}</code>. <code>vectors[3][7]</code> is word 7 of the vector of item 3, and <code>sum(...)</code> adds a list of numbers.`;

/** (N + 1)^d: what the one-bit recursion of exhibit 4, which keeps to sets, would need at this size. */
const FINITE_SET_QUERIES = BigInt(ITEM_COUNT) ** BigInt(CHALLENGE_PARAMS.d);

export const zeroMultiset: StudentExercise<number[]> = {
  id: 'lthash-zero-multiset',
  label: 'Build a multiset whose digest is zero',
  description:
    `A multiset is a collection in which one item may appear more than once. Its digest is a sum: every copy of an item adds that item's vector of small numbers, word by word, modulo ${MODULUS}. So choosing how many copies of each item to use is a system of equations, one equation per word. Counts that are not all zero and make every word 0 are called a relation.`,
  inputHint:
    `Return a list of ${ITEM_COUNT} whole numbers, one for each item in the order you receive them. Each number is how many copies of that item you use, from 0 to ${MAX_COUNT}.`,
  apiHint: API_HINT,
  metric: {
    kind: 'build',
    explanation:
      `Success is the share of fresh games you won. A game counts as won only when your counts use at least one copy, all ${CHALLENGE_PARAMS.N} words of the digest are zero, and at least one count is odd. The result is about this reduced instance with copies allowed. It says nothing about a finite-set collision, and nothing about the deployed instance.`,
  },
  card: {
    construction:
      `A reduced instance of this lab's own LtHash: N = ${CHALLENGE_PARAMS.N} words of d = ${CHALLENGE_PARAMS.d} bits, so every word is counted modulo 2^${CHALLENGE_PARAMS.d} = ${MODULUS}. Every game draws a new tag and builds ${ITEM_COUNT} items from it — one item more than there are words. Your answer is judged by the lab's own LtHash with signed-count arithmetic, the setting of exhibit 1 that allows repeats.`,
    game:
      `You receive the ${ITEM_COUNT} item names and, in one counted call, their ${ITEM_COUNT} vectors. Return how many copies of each item go into a multiset. You win when the digest of that multiset is zero in every word and at least one of your counts is odd.`,
    budget:
      `oracle.info() is free and may be called up to ${INFO_LIMIT} times. oracle.vectors() may be called once: it is the one counted call of the game, and it hashes all ${ITEM_COUNT} items. You get one answer per game.`,
    predict:
      `Before you run anything: there are ${CHALLENGE_PARAMS.N} words and ${ITEM_COUNT} counts, so the system has more unknowns than equations. Write down whether a relation must exist, and what happens if you solve the same system modulo 2 and then multiply every count by ${MODULUS / 2}.`,
    notes: [
      `Python's hashlib cannot compute the expansion, which is BLAKE2Xb: hashlib.blake2b refuses depth = 0, a setting that its output blocks need. So oracle.vectors() hashes the ${ITEM_COUNT} items for you.`,
      `There is no count ${MODULUS}: a word is modulo ${MODULUS}, so ${MODULUS} copies of one item add nothing at all.`,
    ],
    links: [
      {
        href: 'https://eprint.iacr.org/2019/227',
        label: 'Lewi, Kim, Maykov and Weis (ePrint 2019/227): the construction paper this lab follows for finite-set hashing',
      },
      {
        href: 'https://doi.org/10.17487/RFC7693',
        label: 'RFC 7693: BLAKE2b, the hash inside the expansion that turns one item into 24 words',
      },
    ],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: solution,
    title: 'Clear one word after another, always dividing by an odd number',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      `The ${CHALLENGE_PARAMS.N} words give ${CHALLENGE_PARAMS.N} equations in ${ITEM_COUNT} counts, so a relation always exists. The program finds it the way you solve any linear system, with one change that comes from the modulus: modulo ${MODULUS} you can divide only by an odd number, because 2 has no inverse there. So at every step it picks the entry with the fewest factors of two as the pivot, and it carries along, for each column, the combination of items that column stands for. The column that is left over ends up zero in every word, and its combination is the relation. At least one of its counts is odd: every step is a column swap or “subtract a multiple of another column”, and both can be undone, so read modulo 2 the bookkeeping is an invertible change of coordinates, and that cannot turn a single item into zero. A program that solves the same system modulo 2 and multiplies by ${MODULUS / 2} also reaches a digest of zero, but all its counts are even: halve them and you have a solution modulo ${MODULUS / 2}, so it never cancels the last bit. What a prime modulus, the fix this lab recommends, would change: every non-zero number would have an inverse, so no pivot would be even and no relation would be two times a smaller one. It would not stop this attack: with copies allowed, linear algebra finds a relation for any modulus. The attack also does not touch the lab's security claim, which is about finite sets, where each item is used at most once (the lab's set mode). For sets, the one-bit recursion of exhibit 4 would need (N + 1)^d = ${ITEM_COUNT}^${CHALLENGE_PARAMS.d} = ${FINITE_SET_QUERIES.toLocaleString('en-US')} hashed items at this size, against the ${ITEM_COUNT} here, and the two-bit lifting of exhibit 5 needs fewer, but still far more than ${ITEM_COUNT}.`,
  },
  createGame: () => createZeroMultisetChallenge(),
};

export function mountLtHashChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [zeroMultiset],
    kind: 'Build',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Build a multiset of items whose LtHash digest is zero in every word.',
    intro:
      'Exhibits 4 and 5 (Cancel Them All and Two Bits At A Time) build a collision from sets, where each item is used at most once, by cancelling the modulus bit by bit, and that needs many hashed items. In this game an item may be used more than once, so you build a multiset, and linear algebra finds a zero digest with only 25 items. Your program receives 25 items and their vectors for a digest of 24 words and returns how many copies of each item it uses. The lab then builds that multiset with its own hash and checks every word.',
    rules:
      'Every game draws a new tag, so the 25 items and their vectors are new. You win a game when all three are true: at least one copy is used, all 24 words of the digest are zero, and at least one count is odd. An exception, a wrong return type, a count outside 0 to 255, a second call to oracle.vectors() or a timeout stops the run as an error. It is never counted as a win.',
    runtimeHint:
      'Every game starts your program again from the beginning, with new items. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds for one game is stopped, and the next run starts clean.',
    traceHint:
      'This shows the calls your program made in the last completed game and what each one returned. For that game, the exported file also holds your counts, the digest they produced and what the lab\u2019s set mode says about the same answer.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Write down why 24 words and 25 counts must have a relation, before writing any code.',
        'Solve the system modulo 2 only, multiply every count by 128, and run 10 games. The digest is zero every time. Explain, in one sentence, why you still win nothing.',
        'Write the full elimination. Say what goes wrong if you pick a pivot that is even.',
        'Compare your measured success with your prediction, and compare the 25 hashed items you used with the 25^8 that the one-bit recursion of exhibit 4 (Cancel Them All) would need at this size.',
        'Explain why the lab\u2019s set mode refuses your answer, and what that means for the lab\u2019s security claim, which is about finite sets.',
      ],
      handIn: 'Hand in your program, the exported results and your answers to steps 2 and 5.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'lthash-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'lthash-challenge.json',
    onMount: (mounted) => {
      // The shared quick reference says that build_input() returns serialized bytes.
      // In this lab it returns a list of counts.
      for (const item of mounted.querySelectorAll('#student-python-reference li')) {
        const text = item.textContent ?? '';
        if (text.includes('serialized bytes')) item.innerHTML = QUICK_REFERENCE;
        else if (text.includes('byte format on the card')) item.remove();
      }
    },
  });
}
