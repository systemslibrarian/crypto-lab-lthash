"""Clear one word after another, always dividing by an odd number.

The 24 words give 24 equations in 25 unknown counts, all modulo 256. More unknowns than
equations means a relation exists. Finding it is Gaussian elimination, with one change:
modulo 256 you can divide only by an odd number, because 2 has no inverse there. So the pivot
is always the entry with the fewest factors of two, and every column is a combination of items
that is carried along, so that the column which ends up all zeros names the relation.
"""


def factors_of_two(value: int) -> int:
    """How often 2 divides this non-zero value."""
    count = 0
    while value % 2 == 0:
        value //= 2
        count += 1
    return count


def relation(vectors: list[list[int]], modulus: int) -> list[int]:
    """A relation: counts, not all zero, with sum(counts[i] * vectors[i]) == 0 in every word."""
    items = len(vectors)
    # rows[w][j] is word w of item j. Working on COLUMNS keeps track of the items.
    rows = [[vector[word] % modulus for vector in vectors] for word in range(len(vectors[0]))]
    # combo[j] says which combination of items column j now stands for. It starts as "item j".
    combo = [[1 if j == k else 0 for k in range(items)] for j in range(items)]

    column = 0
    for row in rows:
        # The pivot with the fewest factors of two: its odd part has an inverse modulo 2^d,
        # so the divisions below are exact. Choosing any other pivot would divide by an even
        # number, which has no inverse, and the result would not be a relation.
        pivot = -1
        for candidate in range(column, items):
            if row[candidate] and (pivot < 0 or factors_of_two(row[candidate]) < factors_of_two(row[pivot])):
                pivot = candidate
        if pivot < 0:
            continue  # this word is already zero in every remaining column
        if pivot != column:
            for other in rows:
                other[column], other[pivot] = other[pivot], other[column]
            combo[column], combo[pivot] = combo[pivot], combo[column]

        # Write the pivot as 2^shift * odd, then clear the rest of this word with it.
        shift = factors_of_two(row[column])
        inverse = pow(row[column] >> shift, -1, modulus)
        for other in range(column + 1, items):
            if row[other] == 0:
                continue
            # Every other entry of this word has at least `shift` factors of two, because the
            # pivot had the fewest, so this factor is a whole number modulo the modulus.
            factor = (row[other] >> shift) * inverse % modulus
            for line in rows:
                line[other] = (line[other] - factor * line[column]) % modulus
            combo[other] = [(a - factor * b) % modulus for a, b in zip(combo[other], combo[column])]
        column += 1
        if column == items:
            break

    # With 25 items and 24 words at least one column is left over, and its word entries are now
    # all zero. The combination of items it stands for is the relation, and at least one of its
    # counts is odd: every step above was a column swap or "subtract a multiple of another
    # column", and both can be undone, so read modulo 2 the whole bookkeeping is an invertible
    # change of coordinates, which cannot turn a single item into zero.
    for free in range(column, items):
        if any(combo[free]):
            return combo[free]
    raise RuntimeError("no relation found")


def build_input(oracle) -> list[int]:
    modulus = oracle.info()["modulus"]
    vectors = oracle.vectors()
    return relation(vectors, modulus)
