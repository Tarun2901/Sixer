#include "crypto.hpp"

#include <algorithm>
#include <cstring>
#include <vector>

#if __has_include("data_key.generated.hpp")
#include "data_key.generated.hpp"
#elif defined(SIXER_ALLOW_TEST_FALLBACK_KEY)
#include "data_key.fallback.hpp"
#else
#error "Missing cpp/include/data_key.generated.hpp. Run 'npm run pack:data' or build tests with -DSIXER_ALLOW_TEST_FALLBACK_KEY."
#endif

namespace sixer {

namespace {

constexpr std::size_t kMaxInflatedBytes = 32u * 1024u * 1024u;

inline uint32_t rotl32(uint32_t v, int n) {
  return (v << n) | (v >> (32 - n));
}

inline uint32_t rotr32(uint32_t v, int n) {
  return (v >> n) | (v << (32 - n));
}

inline uint32_t load32LE(const uint8_t* p) {
  return static_cast<uint32_t>(p[0]) | (static_cast<uint32_t>(p[1]) << 8) |
         (static_cast<uint32_t>(p[2]) << 16) | (static_cast<uint32_t>(p[3]) << 24);
}

inline uint32_t load32BE(const uint8_t* p) {
  return (static_cast<uint32_t>(p[0]) << 24) | (static_cast<uint32_t>(p[1]) << 16) |
         (static_cast<uint32_t>(p[2]) << 8) | static_cast<uint32_t>(p[3]);
}

inline void store32LE(uint8_t* p, uint32_t v) {
  p[0] = static_cast<uint8_t>(v & 0xffu);
  p[1] = static_cast<uint8_t>((v >> 8) & 0xffu);
  p[2] = static_cast<uint8_t>((v >> 16) & 0xffu);
  p[3] = static_cast<uint8_t>((v >> 24) & 0xffu);
}

inline void store32BE(uint8_t* p, uint32_t v) {
  p[0] = static_cast<uint8_t>((v >> 24) & 0xffu);
  p[1] = static_cast<uint8_t>((v >> 16) & 0xffu);
  p[2] = static_cast<uint8_t>((v >> 8) & 0xffu);
  p[3] = static_cast<uint8_t>(v & 0xffu);
}

inline void quarterRound(uint32_t& a, uint32_t& b, uint32_t& c, uint32_t& d) {
  a += b;
  d = rotl32(d ^ a, 16);
  c += d;
  b = rotl32(b ^ c, 12);
  a += b;
  d = rotl32(d ^ a, 8);
  c += d;
  b = rotl32(b ^ c, 7);
}

void chacha20Block(const std::array<uint8_t, 32>& key,
                   uint32_t counter,
                   const std::array<uint8_t, 12>& nonce,
                   std::array<uint8_t, 64>& outBlock) {
  std::array<uint32_t, 16> state{};
  state[0] = 0x61707865u;
  state[1] = 0x3320646eu;
  state[2] = 0x79622d32u;
  state[3] = 0x6b206574u;
  for (std::size_t i = 0; i < 8; ++i) {
    state[4 + i] = load32LE(key.data() + i * 4);
  }
  state[12] = counter;
  for (std::size_t i = 0; i < 3; ++i) {
    state[13 + i] = load32LE(nonce.data() + i * 4);
  }

  std::array<uint32_t, 16> working = state;
  for (int i = 0; i < 10; ++i) {
    quarterRound(working[0], working[4], working[8], working[12]);
    quarterRound(working[1], working[5], working[9], working[13]);
    quarterRound(working[2], working[6], working[10], working[14]);
    quarterRound(working[3], working[7], working[11], working[15]);

    quarterRound(working[0], working[5], working[10], working[15]);
    quarterRound(working[1], working[6], working[11], working[12]);
    quarterRound(working[2], working[7], working[8], working[13]);
    quarterRound(working[3], working[4], working[9], working[14]);
  }

  for (std::size_t i = 0; i < 16; ++i) {
    store32LE(outBlock.data() + i * 4, working[i] + state[i]);
  }
  secureZero(working.data(), working.size() * sizeof(uint32_t));
  secureZero(state.data(), state.size() * sizeof(uint32_t));
}

void unmaskKey(std::array<uint8_t, 32>& outKey) {
  volatile const uint8_t* masked = crypto_detail::kMaskedKey.data();
  volatile const uint8_t* mask = crypto_detail::kKeyMask.data();
  for (std::size_t i = 0; i < 32; ++i) {
    outKey[i] = static_cast<uint8_t>(masked[i] ^ mask[i]);
  }
}

uint32_t computeCrc32(const uint8_t* data, std::size_t len) {
  uint32_t crc = 0xffffffffu;
  for (std::size_t i = 0; i < len; ++i) {
    crc ^= data[i];
    for (int bit = 0; bit < 8; ++bit) {
      const uint32_t mask = static_cast<uint32_t>(-(static_cast<int32_t>(crc & 1u)));
      crc = (crc >> 1) ^ (0xedb88320u & mask);
    }
  }
  return ~crc;
}

bool constantTimeEqual(const uint8_t* a, const uint8_t* b, std::size_t len) {
  uint8_t diff = 0;
  for (std::size_t i = 0; i < len; ++i) {
    diff |= static_cast<uint8_t>(a[i] ^ b[i]);
  }
  return diff == 0;
}

struct BitStreamReader {
  const uint8_t* data = nullptr;
  std::size_t len = 0;
  std::size_t bytePos = 0;
  uint32_t bitBuf = 0;
  int bitCount = 0;

  bool ensureBits(int n) {
    while (bitCount < n) {
      if (bytePos >= len) return false;
      bitBuf |= static_cast<uint32_t>(data[bytePos++]) << bitCount;
      bitCount += 8;
    }
    return true;
  }

  bool readBits(int n, uint32_t& outVal) {
    if (n == 0) {
      outVal = 0;
      return true;
    }
    if (!ensureBits(n)) return false;
    outVal = bitBuf & ((1u << n) - 1u);
    bitBuf >>= n;
    bitCount -= n;
    return true;
  }

  void alignToByte() {
    const int drop = bitCount & 7;
    bitBuf >>= drop;
    bitCount -= drop;
  }

  bool readAlignedBytes(uint8_t* dst, std::size_t count) {
    alignToByte();
    std::size_t taken = 0;
    while (bitCount >= 8 && taken < count) {
      dst[taken++] = static_cast<uint8_t>(bitBuf & 0xffu);
      bitBuf >>= 8;
      bitCount -= 8;
    }
    if (bytePos + (count - taken) > len) return false;
    if (count > taken) {
      std::memcpy(dst + taken, data + bytePos, count - taken);
      bytePos += (count - taken);
    }
    return true;
  }

  std::size_t remainingBytesAligned() const {
    return (len - bytePos) + static_cast<std::size_t>(bitCount / 8);
  }
};

struct HuffmanTree {
  static constexpr int kMaxBits = 15;
  static constexpr int kMaxSyms = 288;
  uint16_t counts[kMaxBits + 1]{};
  uint16_t symbols[kMaxSyms]{};

  bool build(const uint8_t* lengths, int numSyms) {
    if (numSyms <= 0 || numSyms > kMaxSyms) return false;
    std::fill(std::begin(counts), std::end(counts), 0);
    for (int i = 0; i < numSyms; ++i) {
      if (lengths[i] > kMaxBits) return false;
      if (lengths[i] > 0) {
        counts[lengths[i]]++;
      }
    }

    int left = 1;
    for (int len = 1; len <= kMaxBits; ++len) {
      left <<= 1;
      left -= counts[len];
      if (left < 0) return false;
    }

    uint16_t offsets[kMaxBits + 1]{};
    for (int len = 1; len < kMaxBits; ++len) {
      offsets[len + 1] = static_cast<uint16_t>(offsets[len] + counts[len]);
    }

    for (int sym = 0; sym < numSyms; ++sym) {
      if (lengths[sym] != 0) {
        symbols[offsets[lengths[sym]]++] = static_cast<uint16_t>(sym);
      }
    }
    return true;
  }

  bool decode(BitStreamReader& br, int& outSym) const {
    int code = 0;
    int first = 0;
    int index = 0;
    for (int len = 1; len <= kMaxBits; ++len) {
      uint32_t bit = 0;
      if (!br.readBits(1, bit)) return false;
      code |= static_cast<int>(bit);
      const int count = counts[len];
      if (code - count < first) {
        outSym = symbols[index + (code - first)];
        return true;
      }
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    return false;
  }
};

void buildFixedTrees(HuffmanTree& litTree, HuffmanTree& distTree) {
  std::array<uint8_t, 288> litLens{};
  for (int i = 0; i <= 143; ++i) litLens[i] = 8;
  for (int i = 144; i <= 255; ++i) litLens[i] = 9;
  for (int i = 256; i <= 279; ++i) litLens[i] = 7;
  for (int i = 280; i <= 287; ++i) litLens[i] = 8;
  litTree.build(litLens.data(), 288);

  std::array<uint8_t, 32> distLens{};
  distLens.fill(5);
  distTree.build(distLens.data(), 32);
}

bool decodeDynamicTrees(BitStreamReader& br, HuffmanTree& litTree, HuffmanTree& distTree) {
  static constexpr std::array<int, 19> kOrder = {
      16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15};

  uint32_t hlitRaw = 0, hdistRaw = 0, hclenRaw = 0;
  if (!br.readBits(5, hlitRaw) || !br.readBits(5, hdistRaw) || !br.readBits(4, hclenRaw)) {
    return false;
  }
  const int hlit = static_cast<int>(hlitRaw) + 257;
  const int hdist = static_cast<int>(hdistRaw) + 1;
  const int hclen = static_cast<int>(hclenRaw) + 4;
  if (hlit > 286 || hdist > 30) return false;

  std::array<uint8_t, 19> clLens{};
  for (int i = 0; i < hclen; ++i) {
    uint32_t v = 0;
    if (!br.readBits(3, v)) return false;
    clLens[kOrder[i]] = static_cast<uint8_t>(v);
  }

  HuffmanTree clTree;
  if (!clTree.build(clLens.data(), 19)) return false;

  std::array<uint8_t, 316> allLens{};
  const int total = hlit + hdist;
  int idx = 0;
  while (idx < total) {
    int sym = 0;
    if (!clTree.decode(br, sym)) return false;
    if (sym < 16) {
      allLens[idx++] = static_cast<uint8_t>(sym);
    } else {
      uint32_t extra = 0;
      uint8_t val = 0;
      int rep = 0;
      if (sym == 16) {
        if (idx == 0 || !br.readBits(2, extra)) return false;
        val = allLens[idx - 1];
        rep = 3 + static_cast<int>(extra);
      } else if (sym == 17) {
        if (!br.readBits(3, extra)) return false;
        rep = 3 + static_cast<int>(extra);
      } else if (sym == 18) {
        if (!br.readBits(7, extra)) return false;
        rep = 11 + static_cast<int>(extra);
      } else {
        return false;
      }
      if (idx + rep > total) return false;
      for (int r = 0; r < rep; ++r) {
        allLens[idx++] = val;
      }
    }
  }
  if (allLens[256] == 0) return false;
  return litTree.build(allLens.data(), hlit) && distTree.build(allLens.data() + hlit, hdist);
}

bool decodeCompressedBlock(BitStreamReader& br,
                           const HuffmanTree& litTree,
                           const HuffmanTree& distTree,
                           std::string& out) {
  static constexpr std::array<uint16_t, 29> kLenBase = {
      3,  4,  5,  6,  7,  8,  9,  10, 11,  13,  15,  17,  19,  23, 27,
      31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258};
  static constexpr std::array<uint8_t, 29> kLenExtra = {
      0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2,
      2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0};
  static constexpr std::array<uint16_t, 30> kDistBase = {
      1,   2,   3,   4,   5,   7,    9,    13,   17,   25,   33,   49,   65,    97,    129,
      193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577};
  static constexpr std::array<uint8_t, 30> kDistExtra = {
      0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6,
      6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13};

  for (;;) {
    int sym = 0;
    if (!litTree.decode(br, sym)) return false;
    if (sym < 256) {
      if (out.size() >= kMaxInflatedBytes) return false;
      out.push_back(static_cast<char>(static_cast<uint8_t>(sym)));
    } else if (sym == 256) {
      return true;
    } else {
      const int lenIdx = sym - 257;
      if (lenIdx < 0 || lenIdx >= 29) return false;
      uint32_t lextra = 0;
      if (!br.readBits(kLenExtra[lenIdx], lextra)) return false;
      const std::size_t copyLen = kLenBase[lenIdx] + lextra;

      int distSym = 0;
      if (!distTree.decode(br, distSym) || distSym < 0 || distSym >= 30) return false;
      uint32_t dextra = 0;
      if (!br.readBits(kDistExtra[distSym], dextra)) return false;
      const std::size_t dist = kDistBase[distSym] + dextra;
      if (dist == 0 || dist > out.size() || out.size() + copyLen > kMaxInflatedBytes) return false;

      for (std::size_t k = 0; k < copyLen; ++k) {
        const char ch = out[out.size() - dist];
        out.push_back(ch);
      }
    }
  }
}

}  // namespace

void secureZero(void* ptr, std::size_t len) {
  if (!ptr || len == 0) return;
  volatile uint8_t* p = static_cast<volatile uint8_t*>(ptr);
  while (len--) {
    *p++ = 0;
  }
}

std::array<uint8_t, 32> sha256(const uint8_t* data, std::size_t len) {
  static constexpr std::array<uint32_t, 64> kK = {
      0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u,
      0xab1c5ed5u, 0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu,
      0x9bdc06a7u, 0xc19bf174u, 0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu,
      0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau, 0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u,
      0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u, 0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu,
      0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u, 0xa2bfe8a1u, 0xa81a664bu,
      0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u, 0x19a4c116u,
      0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
      0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u,
      0xc67178f2u};

  std::array<uint32_t, 8> h = {
      0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
      0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u};

  const std::size_t rem = len % 64;
  const std::size_t padLen = (rem < 56) ? (56 - rem) : (120 - rem);
  const std::size_t totalLen = len + padLen + 8;

  std::vector<uint8_t> msg(totalLen, 0);
  if (len > 0 && data) {
    std::memcpy(msg.data(), data, len);
  }
  msg[len] = 0x80u;
  const uint64_t bitLen = static_cast<uint64_t>(len) * 8ULL;
  for (int i = 0; i < 8; ++i) {
    msg[totalLen - 8 + i] = static_cast<uint8_t>((bitLen >> ((7 - i) * 8)) & 0xffu);
  }

  std::array<uint32_t, 64> w{};
  for (std::size_t offset = 0; offset < totalLen; offset += 64) {
    for (int i = 0; i < 16; ++i) {
      w[i] = load32BE(msg.data() + offset + i * 4);
    }
    for (int i = 16; i < 64; ++i) {
      const uint32_t s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >> 3);
      const uint32_t s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }

    uint32_t a = h[0], b = h[1], c = h[2], d = h[3];
    uint32_t e = h[4], f = h[5], g = h[6], hh = h[7];
    for (int i = 0; i < 64; ++i) {
      const uint32_t S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const uint32_t ch = (e & f) ^ ((~e) & g);
      const uint32_t temp1 = hh + S1 + ch + kK[i] + w[i];
      const uint32_t S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
      const uint32_t temp2 = S0 + maj;

      hh = g;
      g = f;
      f = e;
      e = d + temp1;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2;
    }

    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
  }

  secureZero(w.data(), w.size() * sizeof(uint32_t));
  secureZero(msg.data(), msg.size());

  std::array<uint8_t, 32> out{};
  for (int i = 0; i < 8; ++i) {
    store32BE(out.data() + i * 4, h[i]);
  }
  return out;
}

std::array<uint8_t, 32> hmacSha256(const uint8_t* key,
                                   std::size_t keyLen,
                                   const uint8_t* data,
                                   std::size_t dataLen) {
  std::array<uint8_t, 64> keyBlock{};
  if (keyLen > 64) {
    const auto hashed = sha256(key, keyLen);
    std::memcpy(keyBlock.data(), hashed.data(), 32);
  } else if (keyLen > 0 && key) {
    std::memcpy(keyBlock.data(), key, keyLen);
  }

  std::vector<uint8_t> innerInput(64 + dataLen);
  for (std::size_t i = 0; i < 64; ++i) {
    innerInput[i] = static_cast<uint8_t>(keyBlock[i] ^ 0x36u);
  }
  if (dataLen > 0 && data) {
    std::memcpy(innerInput.data() + 64, data, dataLen);
  }
  const auto innerHash = sha256(innerInput.data(), innerInput.size());

  std::array<uint8_t, 96> outerInput{};
  for (std::size_t i = 0; i < 64; ++i) {
    outerInput[i] = static_cast<uint8_t>(keyBlock[i] ^ 0x5cu);
  }
  std::memcpy(outerInput.data() + 64, innerHash.data(), 32);

  const auto tag = sha256(outerInput.data(), outerInput.size());
  secureZero(keyBlock.data(), keyBlock.size());
  secureZero(innerInput.data(), innerInput.size());
  secureZero(outerInput.data(), outerInput.size());
  return tag;
}

std::array<uint8_t, 8> computeKeyId(const std::array<uint8_t, 32>& key) {
  static constexpr char kPrefix[] = "SIXER_KEY_ID|";
  std::array<uint8_t, sizeof(kPrefix) - 1 + 32> buf{};
  std::memcpy(buf.data(), kPrefix, sizeof(kPrefix) - 1);
  std::memcpy(buf.data() + sizeof(kPrefix) - 1, key.data(), 32);
  const auto digest = sha256(buf.data(), buf.size());
  secureZero(buf.data(), buf.size());
  std::array<uint8_t, 8> out{};
  std::memcpy(out.data(), digest.data(), 8);
  return out;
}

bool gunzipData(const uint8_t* gz, std::size_t gzLen, std::string& out) {
  out.clear();
  if (!gz || gzLen < 18) return false;
  if (gz[0] != 0x1fu || gz[1] != 0x8bu || gz[2] != 8) return false;
  const uint8_t flg = gz[3];
  if ((flg & 0xe0u) != 0) return false;

  std::size_t pos = 10;
  if (flg & 0x04u) {
    if (pos + 2 > gzLen) return false;
    const std::size_t xlen = static_cast<std::size_t>(gz[pos]) | (static_cast<std::size_t>(gz[pos + 1]) << 8);
    pos += 2 + xlen;
    if (pos > gzLen) return false;
  }
  if (flg & 0x08u) {
    while (pos < gzLen && gz[pos] != 0) ++pos;
    if (pos >= gzLen) return false;
    ++pos;
  }
  if (flg & 0x10u) {
    while (pos < gzLen && gz[pos] != 0) ++pos;
    if (pos >= gzLen) return false;
    ++pos;
  }
  if (flg & 0x02u) {
    if (pos + 2 > gzLen) return false;
    pos += 2;
  }
  if (pos + 8 > gzLen) return false;

  const std::size_t deflateLen = (gzLen - 8) - pos;
  BitStreamReader br{gz + pos, deflateLen, 0, 0, 0};

  uint32_t bfinal = 0;
  do {
    uint32_t btype = 0;
    if (!br.readBits(1, bfinal) || !br.readBits(2, btype)) {
      out.clear();
      return false;
    }
    if (btype == 0) {
      std::array<uint8_t, 4> hdr{};
      if (!br.readAlignedBytes(hdr.data(), 4)) {
        out.clear();
        return false;
      }
      const uint16_t blockLen = static_cast<uint16_t>(hdr[0] | (hdr[1] << 8));
      const uint16_t nlen = static_cast<uint16_t>(hdr[2] | (hdr[3] << 8));
      if (static_cast<uint16_t>(~blockLen) != nlen || br.remainingBytesAligned() < blockLen ||
          out.size() + blockLen > kMaxInflatedBytes) {
        out.clear();
        return false;
      }
      const std::size_t prev = out.size();
      out.resize(prev + blockLen);
      if (blockLen > 0 &&
          !br.readAlignedBytes(reinterpret_cast<uint8_t*>(out.data() + prev), blockLen)) {
        out.clear();
        return false;
      }
    } else if (btype == 1) {
      HuffmanTree litTree, distTree;
      buildFixedTrees(litTree, distTree);
      if (!decodeCompressedBlock(br, litTree, distTree, out)) {
        out.clear();
        return false;
      }
    } else if (btype == 2) {
      HuffmanTree litTree, distTree;
      if (!decodeDynamicTrees(br, litTree, distTree) ||
          !decodeCompressedBlock(br, litTree, distTree, out)) {
        out.clear();
        return false;
      }
    } else {
      out.clear();
      return false;
    }
  } while (bfinal == 0);

  const uint32_t expectedCrc = load32LE(gz + gzLen - 8);
  const uint32_t expectedIsize = load32LE(gz + gzLen - 4);
  const uint32_t actualIsize = static_cast<uint32_t>(out.size() & 0xffffffffu);
  if (actualIsize != expectedIsize) {
    out.clear();
    return false;
  }
  const uint32_t actualCrc =
      computeCrc32(reinterpret_cast<const uint8_t*>(out.data()), out.size());
  if (actualCrc != expectedCrc) {
    out.clear();
    return false;
  }
  return true;
}

void chacha20Xor(const std::array<uint8_t, 32>& key,
                 const std::array<uint8_t, 12>& nonce,
                 uint32_t initialCounter,
                 const uint8_t* input,
                 uint8_t* output,
                 std::size_t len) {
  std::array<uint8_t, 64> keystream{};
  uint32_t counter = initialCounter;
  for (std::size_t offset = 0; offset < len; offset += 64) {
    chacha20Block(key, counter, nonce, keystream);
    const std::size_t chunk = std::min<std::size_t>(64, len - offset);
    for (std::size_t i = 0; i < chunk; ++i) {
      output[offset + i] = static_cast<uint8_t>(input[offset + i] ^ keystream[i]);
    }
    ++counter;
  }
  secureZero(keystream.data(), keystream.size());
}

std::string packSxr2PayloadWithKey(const std::array<uint8_t, 32>& key,
                                   const std::array<uint8_t, 12>& nonce,
                                   const uint8_t* payload,
                                   std::size_t payloadLen,
                                   bool isGzipped) {
  const auto keyId = computeKeyId(key);
  std::string blob(kPackedMinBlobBytes + payloadLen, '\0');
  blob[0] = 'S';
  blob[1] = 'X';
  blob[2] = 'R';
  blob[3] = static_cast<char>(kPackedFormatVersion);
  std::memcpy(blob.data() + 4, keyId.data(), 8);
  blob[12] = static_cast<char>(isGzipped ? kPackedFlagGzip : 0x00);
  std::memcpy(blob.data() + 13, nonce.data(), 12);

  if (payloadLen > 0 && payload) {
    chacha20Xor(key, nonce, 1u, payload,
                reinterpret_cast<uint8_t*>(blob.data() + kPackedMinBlobBytes), payloadLen);
  }

  std::array<uint8_t, 64> block0{};
  chacha20Block(key, 0u, nonce, block0);
  std::array<uint8_t, 32> macKey{};
  std::memcpy(macKey.data(), block0.data(), 32);

  std::vector<uint8_t> macInput(kPackedHeaderBytes + payloadLen);
  std::memcpy(macInput.data(), blob.data(), kPackedHeaderBytes);
  if (payloadLen > 0) {
    std::memcpy(macInput.data() + kPackedHeaderBytes, blob.data() + kPackedMinBlobBytes, payloadLen);
  }
  const auto tag = hmacSha256(macKey.data(), macKey.size(), macInput.data(), macInput.size());
  std::memcpy(blob.data() + kPackedHeaderBytes, tag.data(), kPackedTagBytes);

  secureZero(block0.data(), block0.size());
  secureZero(macKey.data(), macKey.size());
  secureZero(macInput.data(), macInput.size());
  return blob;
}

bool decryptPackedPayloadWithKey(const std::array<uint8_t, 32>& key,
                                 const uint8_t* blob,
                                 std::size_t blobLen,
                                 std::string& outJson) {
  outJson.clear();
  if (!blob || blobLen < kPackedMinBlobBytes) return false;
  if (blob[0] != 'S' || blob[1] != 'X' || blob[2] != 'R' || blob[3] != kPackedFormatVersion) {
    return false;
  }

  const auto expectedKeyId = computeKeyId(key);
  if (!constantTimeEqual(blob + 4, expectedKeyId.data(), 8)) {
    return false;
  }

  const uint8_t flags = blob[12];
  if ((flags & ~kPackedFlagGzip) != 0) {
    return false;
  }

  std::array<uint8_t, 12> nonce{};
  std::memcpy(nonce.data(), blob + 13, 12);

  const std::size_t cipherLen = blobLen - kPackedMinBlobBytes;
  std::array<uint8_t, 64> block0{};
  chacha20Block(key, 0u, nonce, block0);
  std::array<uint8_t, 32> macKey{};
  std::memcpy(macKey.data(), block0.data(), 32);

  std::vector<uint8_t> macInput(kPackedHeaderBytes + cipherLen);
  std::memcpy(macInput.data(), blob, kPackedHeaderBytes);
  if (cipherLen > 0) {
    std::memcpy(macInput.data() + kPackedHeaderBytes, blob + kPackedMinBlobBytes, cipherLen);
  }
  const auto computedTag = hmacSha256(macKey.data(), macKey.size(), macInput.data(), macInput.size());

  secureZero(block0.data(), block0.size());
  secureZero(macKey.data(), macKey.size());
  secureZero(macInput.data(), macInput.size());

  if (!constantTimeEqual(computedTag.data(), blob + kPackedHeaderBytes, kPackedTagBytes)) {
    secureZero(nonce.data(), nonce.size());
    return false;
  }

  std::string decrypted(cipherLen, '\0');
  if (cipherLen > 0) {
    chacha20Xor(key, nonce, 1u, blob + kPackedMinBlobBytes,
                reinterpret_cast<uint8_t*>(decrypted.data()), cipherLen);
  }
  secureZero(nonce.data(), nonce.size());

  bool ok = true;
  if ((flags & kPackedFlagGzip) != 0) {
    ok = gunzipData(reinterpret_cast<const uint8_t*>(decrypted.data()), decrypted.size(), outJson);
  } else {
    outJson = std::move(decrypted);
  }
  secureZero(decrypted.data(), decrypted.size());
  if (!ok) {
    secureZero(outJson.data(), outJson.size());
    outJson.clear();
  }
  return ok;
}

bool decryptPackedPayload(const uint8_t* blob, std::size_t blobLen, std::string& outJson) {
  std::array<uint8_t, 32> key{};
  unmaskKey(key);
  const bool ok = decryptPackedPayloadWithKey(key, blob, blobLen, outJson);
  secureZero(key.data(), key.size());
  return ok;
}

bool decryptPackedPayload(const std::string& binaryBlob, std::string& outJson) {
  return decryptPackedPayload(reinterpret_cast<const uint8_t*>(binaryBlob.data()), binaryBlob.size(),
                              outJson);
}

}  // namespace sixer
