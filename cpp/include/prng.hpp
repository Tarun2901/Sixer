#pragma once

#include <algorithm>
#include <cstdint>
#include <iomanip>
#include <sstream>
#include <string>
#include <unordered_set>
#include <vector>

#include "types.hpp"

namespace sixer {

inline uint32_t fnv1aHash(const std::string& str) {
  uint32_t hash = 2166136261u;
  for (unsigned char c : str) {
    hash ^= c;
    hash *= 16777619u;
  }
  return hash;
}

inline uint64_t splitMix64(uint64_t state) {
  uint64_t z = (state += 0x9e3779b97f4a7c15ULL);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
  return z ^ (z >> 31);
}

class DeterministicRng {
 public:
  explicit DeterministicRng(uint64_t seed) : state_(seed == 0 ? 0x123456789abcdef0ULL : seed) {}

  double nextDouble() {
    const uint64_t val = splitMix64(state_);
    state_ = val;
    return static_cast<double>(val >> 11) * (1.0 / 9007199254740992.0);
  }

  std::size_t nextIndex(std::size_t bound) {
    if (bound == 0) return 0;
    return static_cast<std::size_t>(nextDouble() * static_cast<double>(bound)) % bound;
  }

 private:
  uint64_t state_;
};

inline std::string formatDateKey(int year, int month, int day) {
  std::ostringstream oss;
  oss << year << '-' << std::setw(2) << std::setfill('0') << month << '-' << std::setw(2)
      << std::setfill('0') << day;
  return oss.str();
}

// Convert civil Y/M/D to days since Unix epoch (Howard Hinnant algorithm)
inline int64_t daysFromCivil(int y, int m, int d) {
  y -= m <= 2;
  const int era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = static_cast<unsigned>(y - era * 400);
  const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + static_cast<unsigned>(d) - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return static_cast<int64_t>(era) * 146097 + static_cast<int64_t>(doe) - 719468;
}

inline int computeDailyOverNumber(int year, int month, int day) {
  constexpr int64_t kEpochDays = 20788;  // 2026-12-01
  const int64_t diff = daysFromCivil(year, month, day) - kEpochDays;
  return static_cast<int>(std::max<int64_t>(1, diff + 1));
}

// Inverse of daysFromCivil (Howard Hinnant algorithm)
inline void civilFromDays(int64_t z, int& outYear, int& outMonth, int& outDay) {
  z += 719468;
  const int64_t era = (z >= 0 ? z : z - 146096) / 146097;
  const unsigned doe = static_cast<unsigned>(z - era * 146097);
  const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  const int64_t y = static_cast<int64_t>(yoe) + era * 400;
  const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  const unsigned mp = (5 * doy + 2) / 153;
  const unsigned d = doy - (153 * mp + 2) / 5 + 1;
  const unsigned m = mp + (mp < 10 ? 3 : -9);
  outYear = static_cast<int>(y + (m <= 2 ? 1 : 0));
  outMonth = static_cast<int>(m);
  outDay = static_cast<int>(d);
}

inline void offsetCivilDate(
    int year, int month, int day, int deltaDays, int& outYear, int& outMonth, int& outDay) {
  const int64_t targetDays = daysFromCivil(year, month, day) + static_cast<int64_t>(deltaDays);
  civilFromDays(targetDays, outYear, outMonth, outDay);
}

template <typename T>
inline void fisherYatesShuffle(std::vector<T>& items, DeterministicRng& rng) {
  if (items.size() <= 1) return;
  for (std::size_t i = items.size() - 1; i > 0; --i) {
    const std::size_t j = rng.nextIndex(i + 1);
    std::swap(items[i], items[j]);
  }
}

inline void appendDiverseQuestions(
    std::vector<const CricketQuestion*>& pool,
    std::vector<const CricketQuestion*>& selected,
    std::unordered_set<std::string>& usedCategories,
    std::unordered_set<std::string>& usedIds,
    DeterministicRng& rng) {
  fisherYatesShuffle(pool, rng);

  for (const auto* q : pool) {
    if (selected.size() >= 6) break;
    if (usedIds.find(q->id) != usedIds.end()) continue;
    if (usedCategories.insert(q->category).second) {
      usedIds.insert(q->id);
      selected.push_back(q);
    }
  }

  for (const auto* q : pool) {
    if (selected.size() >= 6) break;
    if (usedIds.insert(q->id).second) {
      selected.push_back(q);
    }
  }
}

inline std::vector<std::string> selectDiverseOverIds(
    const std::vector<CricketQuestion>& allQuestions,
    uint64_t seed,
    const std::unordered_set<std::string>& excludeIds) {
  std::vector<const CricketQuestion*> pool;
  for (const auto& q : allQuestions) {
    if (excludeIds.find(q.id) == excludeIds.end()) {
      pool.push_back(&q);
    }
  }
  if (pool.size() < 6) {
    pool.clear();
    for (const auto& q : allQuestions) {
      pool.push_back(&q);
    }
  }

  DeterministicRng rng(seed);
  std::vector<const CricketQuestion*> selected;
  std::unordered_set<std::string> usedCategories;
  std::unordered_set<std::string> usedIds;
  appendDiverseQuestions(pool, selected, usedCategories, usedIds, rng);

  fisherYatesShuffle(selected, rng);

  std::vector<std::string> ids;
  ids.reserve(selected.size());
  for (const auto* s : selected) {
    ids.push_back(s->id);
  }
  return ids;
}

inline std::vector<std::string> selectEndlessOverIds(
    const std::vector<CricketQuestion>& allQuestions,
    uint64_t seed,
    const std::string& difficulty,
    const std::string& categoryFilter = "all") {
  const std::string activeCat =
      (categoryFilter.empty() || categoryFilter == "all" || categoryFilter == "All")
          ? "all"
          : categoryFilter;

  std::vector<const CricketQuestion*> primaryPool;
  std::vector<const CricketQuestion*> categoryMediumFallback;
  std::vector<const CricketQuestion*> categoryOtherFallback;
  std::vector<const CricketQuestion*> allPool;

  for (const auto& q : allQuestions) {
    allPool.push_back(&q);
    if (activeCat != "all" && q.category != activeCat) {
      continue;
    }
    if (difficulty == "medium" || q.difficulty == difficulty) {
      primaryPool.push_back(&q);
    } else if (q.difficulty == "medium") {
      categoryMediumFallback.push_back(&q);
    } else {
      categoryOtherFallback.push_back(&q);
    }
  }

  DeterministicRng rng(seed);
  std::vector<const CricketQuestion*> selected;
  std::unordered_set<std::string> usedCategories;
  std::unordered_set<std::string> usedIds;

  appendDiverseQuestions(primaryPool, selected, usedCategories, usedIds, rng);
  if (selected.size() < 6 && !categoryMediumFallback.empty()) {
    appendDiverseQuestions(categoryMediumFallback, selected, usedCategories, usedIds, rng);
  }
  if (selected.size() < 6 && !categoryOtherFallback.empty()) {
    appendDiverseQuestions(categoryOtherFallback, selected, usedCategories, usedIds, rng);
  }
  if (selected.size() < 6) {
    appendDiverseQuestions(allPool, selected, usedCategories, usedIds, rng);
  }

  fisherYatesShuffle(selected, rng);

  std::vector<std::string> ids;
  ids.reserve(selected.size());
  for (const auto* s : selected) {
    ids.push_back(s->id);
  }
  return ids;
}

}  // namespace sixer
