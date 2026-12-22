"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import hashlib
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402
from labkit import blake2xb  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "zero-multiset.json").read_text(encoding="utf-8"))
SOLUTION = ROOT / "solutions" / "zero_multiset.py"
STARTER = ROOT / "starters" / "zero_multiset.py"


def fixture_game():
    """A game on the pinned tag, so every expected value in the fixture applies."""
    return oracle.Game(tag=FIXTURE["tag"])


def control_counts(vectors):
    """The solution without the lifting: a relation modulo 2, scaled up to the full modulus."""
    module = {}
    exec(compile(SOLUTION.read_text(encoding="utf-8"), str(SOLUTION), "exec"), module)
    half = oracle.MODULUS // 2
    return [count * half % oracle.MODULUS for count in module["relation"](vectors, 2)]


class Blake2xbTests(unittest.TestCase):
    def test_the_published_vectors_are_reproduced(self):
        # RFC 7693 Appendix A: BLAKE2b-512("abc").
        self.assertEqual(blake2xb.blake2b(b"abc").hex(), FIXTURE["rfc7693_blake2b512_abc"])
        # Python's own BLAKE2b agrees on sequential hashing and on the BLAKE2Xb root hash,
        # whose output-length field sits in the high half of the 64-bit node offset.
        for message in (b"", b"a", bytes(range(200))):
            for size in (16, 64):
                self.assertEqual(blake2xb.blake2b(message, size), hashlib.blake2b(message, digest_size=size).digest())
            self.assertEqual(
                blake2xb.blake2b(message, 64, fanout=1, depth=1, xof_length=2048),
                hashlib.blake2b(message, digest_size=64, fanout=1, depth=1, node_offset=2048 << 32).digest(),
            )

    def test_the_folly_lthash_checksum_is_reproduced(self):
        """All 32 output blocks: the published LtHash<16, 1024> value for a, b, hello, minus b."""
        digest = [0] * 1024
        for item, sign in ((b"a", 1), (b"b", 1), (b"hello", 1), (b"b", -1)):
            raw = blake2xb.blake2xb_prefix(item, 2048, 2048)
            for index in range(1024):
                word = int.from_bytes(raw[2 * index:2 * index + 2], "little")
                digest[index] = (digest[index] + sign * word) & 0xFFFF
        checksum = b"".join(word.to_bytes(2, "little") for word in digest)
        self.assertEqual(hashlib.sha256(checksum).hexdigest(), FIXTURE["folly_lthash16_1024_sha256"])
        self.assertEqual(checksum[:16].hex(), FIXTURE["folly_lthash16_1024_first_16_bytes"])

    def test_the_parameter_block_refuses_an_impossible_digest_length(self):
        for length in (0, 65):
            with self.assertRaises(ValueError):
                blake2xb.blake2b(b"x", length)
        with self.assertRaises(ValueError):
            blake2xb.blake2xb_prefix(b"x", 2048, 2049)


class GameTests(unittest.TestCase):
    def test_the_fixture_items_vectors_and_answers_are_reproduced(self):
        self.assertEqual(
            [oracle.WORDS, oracle.BITS, oracle.MODULUS, oracle.ITEM_COUNT, oracle.MAX_COUNT,
             oracle.QUERY_BUDGET, oracle.INFO_LIMIT, oracle.EXERCISES],
            [24, 8, 256, 25, 255, 1, 8, ("zero-multiset",)],
        )
        game = fixture_game()
        facts = game.info()
        self.assertEqual(facts["items"], FIXTURE["items"])
        self.assertEqual(
            [facts["words"], facts["bits"], facts["modulus"], facts["max_count"], facts["calls"]],
            [FIXTURE["words"], FIXTURE["bits"], FIXTURE["modulus"], FIXTURE["max_count"], oracle.QUERY_BUDGET],
        )
        self.assertEqual(game.vectors(), FIXTURE["vectors"])
        self.assertEqual(oracle.digest_of(FIXTURE["vectors"], FIXTURE["winning_counts"]), FIXTURE["winning_digest"])
        self.assertEqual(oracle.digest_of(FIXTURE["vectors"], FIXTURE["control_counts"]), FIXTURE["control_digest"])
        self.assertEqual(
            oracle.digest_of(FIXTURE["vectors"], [1] * oracle.ITEM_COUNT), FIXTURE["all_ones_digest"]
        )
        self.assertTrue(fixture_game().finish(FIXTURE["winning_counts"]).won)

    def test_each_win_condition_matters_on_its_own(self):
        names, vectors = FIXTURE["items"], FIXTURE["vectors"]

        def verdict(counts):
            return oracle.judge(names, vectors, counts)

        self.assertEqual(verdict(FIXTURE["winning_counts"]).title, "A multiset that hashes to zero")
        # No copies: the empty multiset hashes to zero and must not win.
        self.assertEqual(verdict([0] * oracle.ITEM_COUNT).title, "No copies at all")
        # A zero digest with only even counts is two times a relation one bit smaller.
        even = verdict(FIXTURE["control_counts"])
        self.assertEqual(even.title, "Every count is even")
        self.assertFalse(even.won)
        halved = [count // 2 for count in FIXTURE["control_counts"]]
        smaller = oracle.digest_of(vectors, halved)
        self.assertTrue(all(word % (oracle.MODULUS // 2) == 0 for word in smaller))
        # One copy too many in one item, and the digest is no longer zero.
        nudged = list(FIXTURE["winning_counts"])
        nudged[-1] = (nudged[-1] + 1) % oracle.MODULUS
        spoiled = verdict(nudged)
        self.assertEqual(spoiled.title, "The digest is not zero")
        self.assertIn("modulo 256", spoiled.detail)
        self.assertIn(
            f"Word {FIXTURE['all_ones_first_non_zero_word']} of the digest is "
            f"{FIXTURE['all_ones_digest'][FIXTURE['all_ones_first_non_zero_word']]}",
            verdict([1] * oracle.ITEM_COUNT).detail,
        )
        # Set mode refuses a repeat and accepts an answer that uses each item at most once.
        self.assertIn("already in the set", verdict(FIXTURE["winning_counts"]).detail)
        self.assertIn("already in the set", oracle.set_mode_verdict(names, vectors, FIXTURE["winning_counts"]))
        # Two copies are already one too many in set mode.
        twice = [0] * oracle.ITEM_COUNT
        twice[3] = 2
        self.assertIn(f'"{names[3]}" is already in the set', oracle.set_mode_verdict(names, vectors, twice))
        self.assertEqual(
            oracle.set_mode_verdict(names, vectors, [1] * oracle.ITEM_COUNT),
            "The lab's set mode accepts the same answer, but its digest is not zero.",
        )

    def test_the_result_texts_match_the_page(self):
        names, vectors = FIXTURE["items"], FIXTURE["vectors"]
        won = oracle.judge(names, vectors, FIXTURE["winning_counts"]).detail
        self.assertIn("after 2792 copies", won)
        self.assertIn("which is odd, so your counts are not a solution modulo 128 multiplied by 2.", won)
        self.assertIn(
            'The lab\'s set mode refuses the same answer: "lt-7f3a91c2-00" is already in the set — in set '
            "mode an item can be added once; switch to signed-count arithmetic to add it again.",
            won,
        )
        one = [1] + [0] * (oracle.ITEM_COUNT - 1)
        self.assertIn("Your 1 copy must make every one of the 24 words 0", oracle.judge(names, vectors, one).detail)
        self.assertIn("now modulo 128", oracle.judge(names, vectors, FIXTURE["control_counts"]).detail)

    def test_every_game_draws_a_new_tag_new_items_and_new_vectors(self):
        first, second = oracle.create_game(), oracle.create_game()
        self.assertNotEqual(first.info()["items"], second.info()["items"])
        self.assertNotEqual(first.vectors(), second.vectors())
        for game in (first, second):
            items = game.info()["items"]
            self.assertEqual(len(items), oracle.ITEM_COUNT)
            self.assertRegex(items[0], r"^lt-[0-9a-f]{8}-00$")
        # A relation from one game does not hold in the next one.
        module = {}
        exec(compile(SOLUTION.read_text(encoding="utf-8"), str(SOLUTION), "exec"), module)
        counts = module["relation"](oracle.create_game().vectors(), oracle.MODULUS)
        fresh = oracle.create_game()
        self.assertEqual(fresh.finish(counts).title, "The digest is not zero")

    def test_wrong_answers_and_extra_calls_stop_the_game(self):
        for wrong in (None, 7, "counts", b"bytes", {"counts": []}, [0] * 24, [0] * 26):
            with self.assertRaises((TypeError, ValueError)):
                fixture_game().finish(wrong)
        counts = [0] * oracle.ITEM_COUNT
        for bad in ([1.5] + counts[1:], [True] + counts[1:], [-1] + counts[1:], [oracle.MODULUS] + counts[1:]):
            with self.assertRaises((TypeError, ValueError)):
                fixture_game().finish(bad)
        self.assertEqual(oracle.read_counts([oracle.MAX_COUNT] + counts[1:])[0], oracle.MAX_COUNT)
        # The page receives every number as a JavaScript number and cannot tell 3.0 from 3,
        # so a whole float is that whole number here too, with the page's words when refused.
        self.assertEqual(oracle.read_counts([3.0] + counts[1:])[0], 3)
        self.assertIs(type(oracle.read_counts([3.0] + counts[1:])[0]), int)
        self.assertTrue(fixture_game().finish([float(count) for count in FIXTURE["winning_counts"]]).won)
        for bad, says in (([256.0] + counts[1:], "Count 0 is 256, which"), ([1e300] + counts[1:], "Count 0 is 1e\\+300,"),
                          ([-1.0] + counts[1:], "Count 0 is -1.")):
            with self.assertRaisesRegex(ValueError, says):
                oracle.read_counts(bad)

        game = fixture_game()
        game.vectors()
        with self.assertRaises(RuntimeError):
            game.vectors()
        busy = fixture_game()
        for _ in range(oracle.INFO_LIMIT):
            busy.info()
        with self.assertRaises(RuntimeError):
            busy.info()

    def test_the_calls_take_no_argument_as_on_the_page(self):
        # On the page f(), f(None) and f([]) all arrive as "nothing"; anything else is refused.
        for nothing in ((), (None,), ([],), ((),)):
            game = fixture_game()
            self.assertEqual(game.info(*nothing)["items"], FIXTURE["items"])
            self.assertEqual(game.vectors(*nothing), FIXTURE["vectors"])
        for argument in (("please",), (0,), ({},), (None, None), ([[]],)):
            with self.assertRaisesRegex(ValueError, "Call oracle.info\\(\\) with nothing between the parentheses"):
                fixture_game().info(*argument)
            with self.assertRaisesRegex(ValueError, "Call oracle.vectors\\(\\) with nothing between the parentheses"):
                fixture_game().vectors(*argument)
        # A wrong argument still uses up the call: a second call is over budget, as on the page.
        game = fixture_game()
        game.vectors()
        with self.assertRaisesRegex(RuntimeError, "Over budget"):
            game.vectors(3)


class ProgramTests(unittest.TestCase):
    def test_the_solution_wins_fresh_games_and_the_control_loses_them(self):
        start = run_game.load_program(SOLUTION)
        for _ in range(3):
            self.assertTrue(run_game.play(start(), "zero-multiset").won)
        for _ in range(2):
            game = oracle.create_game()
            result = game.finish(control_counts(game.vectors()))
            self.assertFalse(result.won)
            self.assertEqual(result.title, "Every count is even")

    def test_the_command_line_picks_the_exercise_and_counts(self):
        for program, line in ((SOLUTION, "zero-multiset: 2/2 wins"), (STARTER, "zero-multiset: 0/2 wins")):
            done = subprocess.run(
                [sys.executable, "-B", str(ROOT / "run_game.py"), str(program), "--trials", "2"],
                capture_output=True, text=True, check=True,
            )
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
