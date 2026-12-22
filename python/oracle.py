"""The LtHash zero-multiset game: 25 items, 24 words of 8 bits, and one relation to find.

Every game draws a fresh tag, so the 25 item names and their vectors are new. Your program
returns 25 counts — how many copies of each item go into a multiset — and wins when the digest
of that multiset is zero in every word and at least one count is odd.

This file is a separate Python version of the same game that runs on the page. It uses only the
Python standard library and `labkit/blake2xb.py`, the pure-Python expansion.

The page builds the digest by adding one copy at a time through the lab's own LtHash; this file
multiplies each vector by its count, which is the same sum and much faster in Python. Every
verdict, limit and refusal is the same.
"""

import secrets
from collections import namedtuple

from labkit.blake2xb import blake2xb_prefix

EXERCISES = ("zero-multiset",)

#: The reduced instance: 24 words of 8 bits, so the modulus is 256.
WORDS = 24
BITS = 8
MODULUS = 1 << BITS

#: One item more than there are words, as every exhibit of this lab uses.
ITEM_COUNT = WORDS + 1

#: A count runs from 0 to 2^d - 1; 2^d copies of one item add nothing at all.
MAX_COUNT = MODULUS - 1

#: Counted calls in one game: one call to vectors(), which hashes all 25 items.
QUERY_BUDGET = 1

#: Free calls to info() in one game.
INFO_LIMIT = 8

#: Every instance in this lab reads from the same 2,048-byte BLAKE2Xb expansion.
EXPANSION_BYTES = 2048

Result = namedtuple("Result", "won title detail")


def item_name(tag, index):
    """The name of item number `index` in a game with this tag."""
    return f"lt-{tag}-{index:02d}"


def item_words(name):
    """H(name): the first 24 little-endian 16-bit words of the expansion, masked to 8 bits."""
    raw = blake2xb_prefix(name.encode("ascii"), EXPANSION_BYTES, 2 * WORDS)
    return [int.from_bytes(raw[2 * i:2 * i + 2], "little") & (MODULUS - 1) for i in range(WORDS)]


def make_pool(tag=None):
    """A fresh pool: 25 new names from a new random tag, and their vectors."""
    tag = secrets.token_hex(4) if tag is None else tag
    names = [item_name(tag, index) for index in range(ITEM_COUNT)]
    return tag, names, [item_words(name) for name in names]


def digest_of(vectors, counts):
    """The digest of the multiset: sum of count * H(item), word by word, modulo 2^d."""
    return [
        sum(count * vector[word] for count, vector in zip(counts, vectors)) % MODULUS
        for word in range(WORDS)
    ]


def set_mode_verdict(names, vectors, counts):
    """What this lab's set mode says about the same multiset, as one sentence.

    Set mode refuses the first item that is added a second time, with the lab's own message.
    """
    for name, count in zip(names, counts):
        if count > 1:
            return (
                f"The lab's set mode refuses the same answer: \"{name}\" is already in the set — "
                "in set mode an item can be added once; switch to signed-count arithmetic to add it again."
            )
    if all(word == 0 for word in digest_of(vectors, counts)):
        return (
            "The lab's set mode accepts the same answer, because no item is used twice: "
            "this is a finite-set collision."
        )
    return "The lab's set mode accepts the same answer, but its digest is not zero."


def copies(count):
    """'1 copy' or '25 copies'."""
    return f"{count} {'copy' if count == 1 else 'copies'}"


def judge(names, vectors, counts):
    """Check one answer and name the first condition that failed."""
    total = sum(counts)
    if total == 0:
        return Result(
            False,
            "No copies at all",
            f"Every one of your {ITEM_COUNT} counts is 0, so your multiset is empty. An empty "
            "multiset always hashes to zero, so it does not count. Use at least one copy.",
        )
    digest = digest_of(vectors, counts)
    first = next((word for word, value in enumerate(digest) if value != 0), -1)
    if first >= 0:
        return Result(
            False,
            "The digest is not zero",
            f"Word {first} of the digest is {digest[first]}, not 0. Your {copies(total)} must make "
            f"every one of the {WORDS} words 0 at the same time, modulo {MODULUS}.",
        )
    if not any(count % 2 for count in counts):
        return Result(
            False,
            "Every count is even",
            f"All {WORDS} words are 0, but every count is even. Halve every count and the digest is "
            f"still 0, now modulo {MODULUS // 2}: your answer is only a solution modulo "
            f"{MODULUS // 2}, multiplied by 2, and it never cancels the last bit. At least one count "
            "must be odd.",
        )
    odd = next(index for index, count in enumerate(counts) if count % 2)
    return Result(
        True,
        "A multiset that hashes to zero",
        f"All {WORDS} words of the digest are 0 after {copies(total)}, and count {odd} is "
        f"{counts[odd]}, which is odd, so your counts are not a solution modulo {MODULUS // 2} "
        f"multiplied by 2. {set_mode_verdict(names, vectors, counts)}",
    )


def shown(value):
    """A number as the page writes it: a whole float such as 3.0 as 3, a huge one as 1e+300."""
    if isinstance(value, float) and value.is_integer() and abs(value) < 1e21:
        return str(int(value))
    return repr(value) if isinstance(value, float) else str(value)


def read_counts(answer):
    """Read the returned counts strictly, with the same messages as the page.

    The page receives every number as a JavaScript number, so it cannot tell 3.0 from 3. A float
    that is a whole number therefore counts as that whole number here too, and 1.5 does not.
    """
    if isinstance(answer, (bytes, bytearray)):
        raise TypeError(
            f"build_input(oracle) must return a list of {ITEM_COUNT} whole numbers, but it "
            f"returned bytes. Return a list, for example [0] * {ITEM_COUNT}."
        )
    if not isinstance(answer, (list, tuple)):
        raise TypeError(
            f"build_input(oracle) must return a list of {ITEM_COUNT} whole numbers: one count for "
            'each item, in the order of oracle.info()["items"].'
        )
    if len(answer) != ITEM_COUNT:
        raise ValueError(
            f"Wrong length: return exactly {ITEM_COUNT} counts, one for each item, but you "
            f"returned {len(answer)}."
        )
    counts = []
    for index, raw in enumerate(answer):
        value = int(raw) if isinstance(raw, float) and raw.is_integer() else raw
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError(
                f"Count {index} is not a whole number. Every count says how many copies of that "
                f"item you use, so it must be a whole number from 0 to {MAX_COUNT}."
            )
        if value < 0:
            raise ValueError(
                f"Count {index} is {shown(raw)}. A count cannot be negative in this game; use a count "
                f"from 0 to {MAX_COUNT}."
            )
        if value > MAX_COUNT:
            raise ValueError(
                f"Count {index} is {shown(raw)}, which is more than {MAX_COUNT}. A word is modulo "
                f"{MODULUS}, so {MODULUS} copies of one item add nothing: counts run from 0 to "
                f"{MAX_COUNT}."
            )
        counts.append(value)
    return counts


def no_argument(arguments):
    """As on the page: oracle.f(), oracle.f(None) and oracle.f([]) all arrive as "nothing"."""
    return not arguments or (len(arguments) == 1 and arguments[0] in (None, [], ()))


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise=EXERCISES[0], tag=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._tag, self._names, self._vectors = make_pool(tag)
        self._info_calls = 0
        self._queries = 0

    def info(self, *arguments):
        """The public facts: the instance, the item names and the limits."""
        self._info_calls += 1
        if self._info_calls > INFO_LIMIT:
            raise RuntimeError(f"This game allows at most {INFO_LIMIT} calls to its public helper oracles.")
        if not no_argument(arguments):
            raise ValueError("Call oracle.info() with nothing between the parentheses.")
        return {
            "words": WORDS,
            "bits": BITS,
            "modulus": MODULUS,
            "items": list(self._names),
            "max_count": MAX_COUNT,
            "calls": QUERY_BUDGET,
        }

    def vectors(self, *arguments):
        """The vector of every item in the pool: 25 lists of 24 words."""
        self._queries += 1
        if self._queries > QUERY_BUDGET:
            raise RuntimeError(
                f"Over budget: this game allows {QUERY_BUDGET} oracle call, and your program made "
                f"call number {self._queries} (oracle.vectors). The game ends as an error, never a win."
            )
        if not no_argument(arguments):
            raise ValueError(
                "Call oracle.vectors() with nothing between the parentheses. It returns the vector of "
                "every item in the pool."
            )
        return [list(vector) for vector in self._vectors]

    def finish(self, answer):
        return judge(self._names, self._vectors, read_counts(answer))


def create_game(exercise=EXERCISES[0]):
    return Game(exercise)
