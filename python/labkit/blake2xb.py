"""BLAKE2b with an open parameter block, and the BLAKE2Xb expansion LtHash reads from.

**For this classroom game only.** It is written to be read, not to be fast or safe: there is
no constant-time care and no keyed mode. Use a reviewed library for anything real.

Python's own `hashlib.blake2b` cannot be used for the expansion. BLAKE2Xb builds each output
block with the tree fields `fanout = 0` and `depth = 0`, and `hashlib` refuses a depth below 1,
so the compression function is written out here instead.

Sources, both read directly:

* RFC 7693 (https://datatracker.ietf.org/doc/html/rfc7693): section 2.5 for the digest-length
  and key-length bytes of the parameter block, section 2.6 for the initialization vector,
  section 2.7 for the message schedule, sections 3.1 to 3.3 for the mixing function, the
  compression function and the padding, and Appendix A for the test vector reproduced in
  `tests/test_kit.py`. The RFC says in section 2.5 that the tree fields are not defined there.
* `folly/crypto/Blake2xb.cpp` at commit f416c5d1cac01f8f3a59bce209a9ebb877da7307, for the
  parameter fields of the root hash and of each output block, which is the parameterisation the
  published LtHash checksum was produced with. That checksum is reproduced by this file in
  `tests/test_kit.py` as well.
"""

MASK = (1 << 64) - 1

IV = (
    0x6A09E667F3BCC908, 0xBB67AE8584CAA73B, 0x3C6EF372FE94F82B, 0xA54FF53A5F1D36F1,
    0x510E527FADE682D1, 0x9B05688C2B3E6C1F, 0x1F83D9ABFB41BD6B, 0x5BE0CD19137E2179,
)

SIGMA = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15),
    (14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3),
    (11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4),
    (7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8),
    (9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13),
    (2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9),
    (12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11),
    (13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10),
    (6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5),
    (10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0),
)

DIGEST_BYTES = 64
BLOCK_BYTES = 128


def _rotr(x, n):
    return ((x >> n) | (x << (64 - n))) & MASK


def _compress(state, block, counter, last):
    """The compression function F of RFC 7693 section 3.2."""
    v = list(state) + list(IV)
    v[12] ^= counter & MASK
    v[13] ^= (counter >> 64) & MASK
    if last:
        v[14] ^= MASK
    m = [int.from_bytes(block[8 * i:8 * i + 8], "little") for i in range(16)]

    def mix(a, b, c, d, x, y):
        """The mixing function G of RFC 7693 section 3.1."""
        v[a] = (v[a] + v[b] + x) & MASK
        v[d] = _rotr(v[d] ^ v[a], 32)
        v[c] = (v[c] + v[d]) & MASK
        v[b] = _rotr(v[b] ^ v[c], 24)
        v[a] = (v[a] + v[b] + y) & MASK
        v[d] = _rotr(v[d] ^ v[a], 16)
        v[c] = (v[c] + v[d]) & MASK
        v[b] = _rotr(v[b] ^ v[c], 63)

    for round_number in range(12):
        s = SIGMA[round_number % 10]
        mix(0, 4, 8, 12, m[s[0]], m[s[1]])
        mix(1, 5, 9, 13, m[s[2]], m[s[3]])
        mix(2, 6, 10, 14, m[s[4]], m[s[5]])
        mix(3, 7, 11, 15, m[s[6]], m[s[7]])
        mix(0, 5, 10, 15, m[s[8]], m[s[9]])
        mix(1, 6, 11, 12, m[s[10]], m[s[11]])
        mix(2, 7, 8, 13, m[s[12]], m[s[13]])
        mix(3, 4, 9, 14, m[s[14]], m[s[15]])
    return [state[i] ^ v[i] ^ v[i + 8] for i in range(8)]


def parameter_block(digest_length, fanout=1, depth=1, leaf_length=0, node_offset=0,
                    xof_length=0, node_depth=0, inner_length=0):
    """The 64 parameter bytes, in the layout Folly's Blake2xbParam uses."""
    if not 1 <= digest_length <= DIGEST_BYTES:
        raise ValueError(f"a BLAKE2b digest is 1 to {DIGEST_BYTES} bytes, not {digest_length}")
    block = bytearray(64)
    block[0] = digest_length
    block[1] = 0  # key length: this game never uses a keyed hash
    block[2] = fanout
    block[3] = depth
    block[4:8] = leaf_length.to_bytes(4, "little")
    block[8:12] = node_offset.to_bytes(4, "little")
    block[12:16] = xof_length.to_bytes(4, "little")
    block[16] = node_depth
    block[17] = inner_length
    return bytes(block)


def blake2b(message, digest_length=DIGEST_BYTES, **params):
    """BLAKE2b of one message, with the parameter block spelled out."""
    block = parameter_block(digest_length, **params)
    state = [IV[i] ^ int.from_bytes(block[8 * i:8 * i + 8], "little") for i in range(8)]
    data = bytes(message)
    if not data:
        state = _compress(state, bytes(BLOCK_BYTES), 0, True)
    else:
        at = 0
        while len(data) - at > BLOCK_BYTES:
            at += BLOCK_BYTES
            state = _compress(state, data[at - BLOCK_BYTES:at], at, False)
        tail = data[at:]
        state = _compress(state, tail + bytes(BLOCK_BYTES - len(tail)), len(data), True)
    return b"".join(word.to_bytes(8, "little") for word in state)[:digest_length]


def blake2xb_prefix(message, xof_length, prefix_bytes):
    """The first `prefix_bytes` bytes of the `xof_length`-byte BLAKE2Xb output.

    The root hash is a plain BLAKE2b-512 carrying the output length; each output block hashes
    that root again with its own block number, which is what makes the blocks differ.
    """
    if not 1 <= prefix_bytes <= xof_length:
        raise ValueError(f"the prefix must be 1 to {xof_length} bytes, not {prefix_bytes}")
    root = blake2b(message, DIGEST_BYTES, fanout=1, depth=1, xof_length=xof_length)
    out = bytearray()
    index = 0
    while len(out) < prefix_bytes:
        out += blake2b(
            root,
            min(DIGEST_BYTES, xof_length - index * DIGEST_BYTES),
            fanout=0,
            depth=0,
            leaf_length=DIGEST_BYTES,
            node_offset=index,
            xof_length=xof_length,
            node_depth=0,
            inner_length=DIGEST_BYTES,
        )
        index += 1
    return bytes(out[:prefix_bytes])
