#pragma once

#include <string>

namespace sixer {

std::string normalizeInput(const std::string& raw);
std::string stripGenericSuffixes(const std::string& normalized);
std::string compactSpaces(const std::string& normalized);

}  // namespace sixer
