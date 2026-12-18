#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>

namespace sixer {

inline constexpr uint8_t kPackedFormatVersion = 0x02;
inline constexpr uint8_t kPackedFlagGzip = 0x01;
inline constexpr std::size_t kPackedHeaderBytes = 25;   // "SXR" (3) + ver (1) + keyId (8) + flags (1) + nonce (12)
inline constexpr std::size_t kPackedTagBytes = 32;      // HMAC-SHA256
inline constexpr std::size_t kPackedMinBlobBytes = kPackedHeaderBytes + kPackedTagBytes;

void secureZero(void* ptr, std::size_t len);

std::array<uint8_t, 32> sha256(const uint8_t* data, std::size_t len);

std::array<uint8_t, 32> hmacSha256(const uint8_t* key,
                                   std::size_t keyLen,
                                   const uint8_t* data,
                                   std::size_t dataLen);

std::array<uint8_t, 8> computeKeyId(const std::array<uint8_t, 32>& key);

bool gunzipData(const uint8_t* gz, std::size_t gzLen, std::string& out);

void chacha20Xor(const std::array<uint8_t, 32>& key,
                 const std::array<uint8_t, 12>& nonce,
                 uint32_t initialCounter,
                 const uint8_t* input,
                 uint8_t* output,
                 std::size_t len);

std::string packSxr2PayloadWithKey(const std::array<uint8_t, 32>& key,
                                   const std::array<uint8_t, 12>& nonce,
                                   const uint8_t* payload,
                                   std::size_t payloadLen,
                                   bool isGzipped);

bool decryptPackedPayloadWithKey(const std::array<uint8_t, 32>& key,
                                 const uint8_t* blob,
                                 std::size_t blobLen,
                                 std::string& outJson);

bool decryptPackedPayload(const uint8_t* blob, std::size_t blobLen, std::string& outJson);

bool decryptPackedPayload(const std::string& binaryBlob, std::string& outJson);

}  // namespace sixer
