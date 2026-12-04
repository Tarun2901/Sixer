#include "normalizer.hpp"

#include <array>
#include <cctype>
#include <string_view>
#include <vector>

namespace sixer {

namespace {

constexpr std::array<std::string_view, 13> kGenericSuffixes = {
    "international cricket stadium",
    "national cricket stadium",
    "international stadium",
    "national stadium",
    "cricket stadium",
    "cricket ground",
    "cricket club",
    "stadium",
    "ground",
    "arena",
    "field",
    "fc",
    "cc",
};

// Fold common UTF-8 Latin diacritics and typographic apostrophes cleanly to ASCII
std::string foldUtf8ToAscii(const std::string& raw) {
  std::string out;
  out.reserve(raw.size());

  const std::size_t n = raw.size();
  for (std::size_t i = 0; i < n;) {
    const unsigned char c = static_cast<unsigned char>(raw[i]);
    if (c < 0x80) {
      out.push_back(static_cast<char>(c));
      ++i;
      continue;
    }

    // UTF-8 3-byte curly quotes/apostrophes (E2 80 98..9D)
    if (c == 0xE2 && i + 2 < n && static_cast<unsigned char>(raw[i + 1]) == 0x80) {
      const unsigned char c3 = static_cast<unsigned char>(raw[i + 2]);
      if (c3 == 0x98 || c3 == 0x99) {
        // Curly apostrophe -> drop like straight apostrophe
        i += 3;
        continue;
      }
      if (c3 == 0x9C || c3 == 0x9D || c3 == 0x93 || c3 == 0x94) {
        out.push_back(' ');
        i += 3;
        continue;
      }
    }

    // UTF-8 2-byte Latin-1 Supplement (C3 80..BF)
    if (c == 0xC3 && i + 1 < n) {
      const unsigned char c2 = static_cast<unsigned char>(raw[i + 1]);
      char folded = '\0';
      if ((c2 >= 0x80 && c2 <= 0x85) || (c2 >= 0xA0 && c2 <= 0xA5)) folded = 'a';
      else if (c2 == 0x87 || c2 == 0xA7) folded = 'c';
      else if ((c2 >= 0x88 && c2 <= 0x8B) || (c2 >= 0xA8 && c2 <= 0xAB)) folded = 'e';
      else if ((c2 >= 0x8C && c2 <= 0x8F) || (c2 >= 0xAC && c2 <= 0xAF)) folded = 'i';
      else if (c2 == 0x91 || c2 == 0xB1) folded = 'n';
      else if ((c2 >= 0x92 && c2 <= 0x96) || c2 == 0x98 || (c2 >= 0xB2 && c2 <= 0xB6) || c2 == 0xB8) folded = 'o';
      else if ((c2 >= 0x99 && c2 <= 0x9C) || (c2 >= 0xB9 && c2 <= 0xBC)) folded = 'u';
      else if (c2 == 0x9D || c2 == 0xBD || c2 == 0xBF) folded = 'y';

      if (folded != '\0') {
        out.push_back(folded);
      }
      i += 2;
      continue;
    }

    // Skip other multi-byte UTF-8 sequences cleanly
    if ((c & 0xE0) == 0xC0) i += 2;
    else if ((c & 0xF0) == 0xE0) i += 3;
    else if ((c & 0xF8) == 0xF0) i += 4;
    else ++i;
  }

  return out;
}

bool isPunctuationSeparator(char ch) {
  switch (ch) {
    case '.':
    case ',':
    case '-':
    case '_':
    case '/':
    case '(':
    case ')':
    case '&':
    case '+':
    case ':':
    case '!':
    case '?':
    case '"':
      return true;
    default:
      return false;
  }
}

}  // namespace

std::string normalizeInput(const std::string& raw) {
  std::string folded = foldUtf8ToAscii(raw);

  // Lowercase and strip apostrophes first
  std::string lowerNoQuotes;
  lowerNoQuotes.reserve(folded.size());
  for (char ch : folded) {
    if (ch == '\'' || ch == '`') continue;
    lowerNoQuotes.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(ch))));
  }

  // Collapse consecutive single-letter dotted initials (e.g. "m.s. dhoni" -> "ms dhoni")
  bool merged = true;
  while (merged) {
    merged = false;
    std::string next;
    next.reserve(lowerNoQuotes.size());
    for (std::size_t i = 0; i < lowerNoQuotes.size(); ++i) {
      if (lowerNoQuotes[i] == '.' && i >= 1 && i + 1 < lowerNoQuotes.size()) {
        const char prevChar = lowerNoQuotes[i - 1];
        const char nextChar = lowerNoQuotes[i + 1];
        const bool prevBoundary = (i == 1) || !std::isalpha(static_cast<unsigned char>(lowerNoQuotes[i - 2]));
        const bool nextBoundary =
            (i + 2 == lowerNoQuotes.size()) || !std::isalpha(static_cast<unsigned char>(lowerNoQuotes[i + 2]));

        if (std::isalpha(static_cast<unsigned char>(prevChar)) &&
            std::isalpha(static_cast<unsigned char>(nextChar)) &&
            prevBoundary && nextBoundary) {
          merged = true;
          continue;  // skip the dot
        }
      }
      next.push_back(lowerNoQuotes[i]);
    }
    lowerNoQuotes.swap(next);
  }

  // Replace punctuation separators with spaces and collapse whitespace
  std::string result;
  result.reserve(lowerNoQuotes.size());
  bool prevSpace = true;
  for (char ch : lowerNoQuotes) {
    const bool isSpace = std::isspace(static_cast<unsigned char>(ch)) != 0 || isPunctuationSeparator(ch);
    if (isSpace) {
      if (!prevSpace) {
        result.push_back(' ');
        prevSpace = true;
      }
    } else {
      result.push_back(ch);
      prevSpace = false;
    }
  }
  if (!result.empty() && result.back() == ' ') {
    result.pop_back();
  }
  return result;
}

std::string stripGenericSuffixes(const std::string& normalized) {
  std::string current = normalized;
  bool changed = true;

  while (changed) {
    changed = false;
    for (const auto suffix : kGenericSuffixes) {
      if (current == suffix) continue;
      if (current.size() > suffix.size() + 1 &&
          current.compare(current.size() - suffix.size(), suffix.size(), suffix) == 0 &&
          current[current.size() - suffix.size() - 1] == ' ') {
        std::string candidate = current.substr(0, current.size() - suffix.size() - 1);
        while (!candidate.empty() && candidate.back() == ' ') candidate.pop_back();
        if (candidate.size() >= 2 && candidate != "the") {
          current = std::move(candidate);
          changed = true;
          break;
        }
      }
    }
  }

  return current;
}

std::string compactSpaces(const std::string& normalized) {
  std::string out;
  out.reserve(normalized.size());
  for (char ch : normalized) {
    if (ch != ' ') out.push_back(ch);
  }
  return out;
}

}  // namespace sixer
