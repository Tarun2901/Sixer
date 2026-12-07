#include "crypto.hpp"

#include <algorithm>
#include <cstring>

#if __has_include("data_key.generated.hpp")
#include "data_key.generated.hpp"
#else
#include "data_key.fallback.hpp"
#endif

namespace sixer {

namespace {

inline uint32_t rotl32(uint32_t v, int n) {
  return (v << n) | (v >> (32 - n));
}

inline uint32_t load32LE(const uint8_t* p) {
  return static_cast<uint32_t>(p[0]) | (static_cast<uint32_t>(p[1]) << 8) |
         (static_cast<uint32_t>(p[2]) << 16) | (static_cast<uint32_t>(p[3]) << 24);
}

inline void store32LE(uint8_t* p, uint32_t v) {
  p[0] = static_cast<uint8_t>(v & 0xffu);
  p[1] = static_cast<uint8_t>((v >> 8) & 0xffu);
  p[2] = static_cast<uint8_t>((v >> 16) & 0xffu);
  p[3] = static_cast<uint8_t>((v >> 24) & 0xffu);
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

}  // namespace

void secureZero(void* ptr, std::size_t len) {
  if (!ptr || len == 0) return;
  volatile uint8_t* p = static_cast<volatile uint8_t*>(ptr);
  while (len--) {
    *p++ = 0;
  }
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

bool decryptPackedPayloadWithKey(const std::array<uint8_t, 32>& key,
                                 const uint8_t* blob,
                                 std::size_t blobLen,
                                 std::string& outJson) {
  outJson.clear();
  if (!blob || blobLen < 16) return false;
  if (blob[0] != 'S' || blob[1] != 'X' || blob[2] != 'R' || blob[3] != '1') {
    return false;
  }

  std::array<uint8_t, 12> nonce{};
  std::memcpy(nonce.data(), blob + 4, 12);

  const std::size_t cipherLen = blobLen - 16;
  outJson.resize(cipherLen);
  if (cipherLen > 0) {
    chacha20Xor(key, nonce, 1u, blob + 16, reinterpret_cast<uint8_t*>(outJson.data()), cipherLen);
  }
  secureZero(nonce.data(), nonce.size());
  return true;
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
