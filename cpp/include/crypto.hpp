#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>

namespace sixer {

void secureZero(void* ptr, std::size_t len);

void chacha20Xor(const std::array<uint8_t, 32>& key,
                 const std::array<uint8_t, 12>& nonce,
                 uint32_t initialCounter,
                 const uint8_t* input,
                 uint8_t* output,
                 std::size_t len);

bool decryptPackedPayloadWithKey(const std::array<uint8_t, 32>& key,
                                 const uint8_t* blob,
                                 std::size_t blobLen,
                                 std::string& outJson);

bool decryptPackedPayload(const uint8_t* blob, std::size_t blobLen, std::string& outJson);

bool decryptPackedPayload(const std::string& binaryBlob, std::string& outJson);

}  // namespace sixer
