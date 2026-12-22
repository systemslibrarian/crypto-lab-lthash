def build_input(oracle) -> list[int]:
    facts = oracle.info()
    words = facts["words"]          # 24 words in the digest
    modulus = facts["modulus"]      # every word is counted modulo 256
    items = facts["items"]          # the 25 item names of this game

    # One call, which hashes all 25 items: a list of 25 vectors, each of 24 words.
    vectors = oracle.vectors()
    print("items:", len(items), "words:", words, "modulus:", modulus)
    print("the first vector:", vectors[0])

    # A count says how many copies of that item go into your multiset.
    counts = [0] * len(items)

    # TODO: choose the counts so that, word by word,
    #       sum(counts[i] * vectors[i][w] for i in range(25)) % modulus == 0
    #       for every one of the 24 words w, with at least one odd count.
    # Right now every count is 0, so the multiset is empty and no game is won.
    return counts
