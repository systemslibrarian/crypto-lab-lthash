# LtHash Python kit

This kit plays the same game as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-lthash/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/zero_multiset.py` and read it. It already asks the oracle for the facts of the
   game and for the 25 vectors, and prints them.
2. Run it. It returns 25 zeros, so it wins no games yet.

   ```sh
   python3 run_game.py starters/zero_multiset.py
   ```

3. Change the program until it wins. Then compare it with `solutions/zero_multiset.py`.

On Windows, type `py` instead of `python3`.

## The game

This lab's LtHash hashes a collection of items by expanding every item into a vector of small
numbers and adding those vectors up, word by word. The game runs a **reduced instance of the lab's
own hash: N = 24 words of d = 8 bits**, so every word is counted modulo 2^8 = 256.

Every game draws a fresh tag and builds **25 items** from it, named `lt-<tag>-00` to `lt-<tag>-24` —
one item more than there are words. Your program returns **25 counts**: how many copies of each item
go into a multiset, in the order of `oracle.info()["items"]`.

```
def build_input(oracle) -> list[int]:
```

| Call | Costs | Returns |
| --- | --- | --- |
| `oracle.info()` | free, at most 8 calls | `{"words": 24, "bits": 8, "modulus": 256, "items": [25 names], "max_count": 255, "calls": 1}` |
| `oracle.vectors()` | the one counted call of the game | 25 vectors, each 24 words from 0 to 255 |

`oracle.vectors()` hashes all 25 items for you. Python's `hashlib` cannot do it: the expansion is
BLAKE2Xb, and `hashlib.blake2b` refuses `depth = 0`, which its output blocks need. There is no other
call, and a second call to `oracle.vectors()` ends the game as an error. Call both with nothing
between the parentheses.

## How to win

You win a game when all three of these hold:

A **multiset** is a collection in which one item may appear more than once. Counts that are not
all zero and make every word of the digest 0 are called a **relation**.

1. **At least one copy.** Not every count is zero. The empty multiset always hashes to zero, so it
   does not count.
2. **The digest is zero.** `sum(counts[i] * vectors[i][w]) % 256 == 0` for every one of the 24
   words w at the same time.
3. **At least one count is odd.** A relation whose counts are all even is two times a relation in a
   modulus one bit smaller: halve every count and you still have a relation, now modulo 128. It
   never cancels the last bit.

Every count is a whole number from 0 to 255. There is no count 256: a word is modulo 256, so 256
copies of one item add nothing. A count such as `3.0` is read as `3`, as on the page. A wrong
return type, a count outside that range, a list of the wrong length, an argument to `info()` or
`vectors()`, more than 8 calls to `info()` or a second call to `vectors()` ends the game as an
error, which is never a win.

Expected results: the solution wins every game, the starter wins none, and a program that guesses
wins about one game in 2^192. A program that solves the same system modulo 2 and multiplies its
counts by 128 reaches a digest of zero in every game and still wins none, because every count is
then even.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval. Add
`--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

## What a win does and does not show

The relation uses copies, so the lab's **set mode** refuses it: there an item can be added once.
The lab's security claim is about finite sets, where each item is used at most once, so a relation
with copies is **not** a finite-set collision. Exhibits 4 and 5 of the page attack finite sets: at
this size the one-bit recursion of exhibit 4 would need (N + 1)^d = 25^8 ≈ 1.5 × 10^11 hashed items,
and the two-bit lifting of exhibit 5 fewer, but still far more than the 25 this game uses. A prime
modulus would take away the even pivots and the "two times a smaller one" relation, but it would not
take away this weakness: with copies allowed, linear algebra finds a relation for any modulus.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: one worked answer. Try it yourself first.
- `oracle.py`: the items, the vectors, the limits and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: the pure-Python BLAKE2b and BLAKE2Xb expansion, and small byte helpers. You do not need
  to read them.
- `tests/` and `fixtures/`: checks for the kit itself, including the two published values the
  expansion is anchored to. Run them with `python3 -m unittest discover -s tests`.

The code here is a small teaching program, written to be read. For real use, take the audited
implementation in [Folly](https://github.com/facebook/folly/tree/main/folly/crypto) — and read
Lewi, Kim, Maykov and Weis, [ePrint 2019/227](https://eprint.iacr.org/2019/227), for what the
construction actually claims.
