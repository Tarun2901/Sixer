#include "bk_tree.hpp"

#include <algorithm>
#include <array>
#include <vector>

namespace sixer {

// Lowrance-Wagner True Damerau-Levenshtein distance:
// - Adjacent transpositions ("kholi" <-> "kohli") cost 1 edit
// - Satisfies triangle inequality so BK-Tree pruning is exact
int damerauLevenshtein(const std::string& a, const std::string& b) {
  const std::size_t m = a.size();
  const std::size_t n = b.size();
  if (m == 0) return static_cast<int>(n);
  if (n == 0) return static_cast<int>(m);

  const int maxDist = static_cast<int>(m + n);
  const std::size_t stride = n + 2;
  std::vector<int> dp((m + 2) * stride, 0);

  auto at = [&](std::size_t i, std::size_t j) -> int& {
    return dp[i * stride + j];
  };

  at(0, 0) = maxDist;
  for (std::size_t i = 0; i <= m; ++i) {
    at(i + 1, 0) = maxDist;
    at(i + 1, 1) = static_cast<int>(i);
  }
  for (std::size_t j = 0; j <= n; ++j) {
    at(0, j + 1) = maxDist;
    at(1, j + 1) = static_cast<int>(j);
  }

  std::array<std::size_t, 256> da{};

  for (std::size_t i = 1; i <= m; ++i) {
    std::size_t db = 0;
    const unsigned char ai = static_cast<unsigned char>(a[i - 1]);
    for (std::size_t j = 1; j <= n; ++j) {
      const unsigned char bj = static_cast<unsigned char>(b[j - 1]);
      const std::size_t i1 = da[bj];
      const std::size_t j1 = db;
      int cost = 1;
      if (ai == bj) {
        cost = 0;
        db = j;
      }

      const int sub = at(i, j) + cost;
      const int ins = at(i + 1, j) + 1;
      const int del = at(i, j + 1) + 1;
      const int trans =
          at(i1, j1) + static_cast<int>(i - i1 - 1) + 1 + static_cast<int>(j - j1 - 1);

      at(i + 1, j + 1) = std::min({sub, ins, del, trans});
    }
    da[ai] = i;
  }

  return at(m + 1, n + 1);
}

int maxEditDistanceForLength(std::size_t len) {
  if (len <= 3) return 0;
  if (len <= 5) return 1;
  if (len <= 9) return 2;
  return 3;
}

void BKTree::clear() {
  root_.reset();
  nodeCount_ = 0;
}

void BKTree::insert(const std::string& term, const std::string& entityId) {
  if (term.empty()) return;

  if (!root_) {
    root_ = std::make_unique<Node>();
    root_->term = term;
    root_->entityIds.push_back(entityId);
    nodeCount_ = 1;
    return;
  }

  Node* current = root_.get();
  while (true) {
    if (current->term == term) {
      if (std::find(current->entityIds.begin(), current->entityIds.end(), entityId) ==
          current->entityIds.end()) {
        current->entityIds.push_back(entityId);
      }
      return;
    }

    const int dist = damerauLevenshtein(term, current->term);
    auto it = current->children.find(dist);
    if (it == current->children.end()) {
      auto child = std::make_unique<Node>();
      child->term = term;
      child->entityIds.push_back(entityId);
      current->children.emplace(dist, std::move(child));
      ++nodeCount_;
      return;
    }
    current = it->second.get();
  }
}

std::vector<BKMatch> BKTree::search(const std::string& query, int maxDistance) const {
  std::vector<BKMatch> results;
  if (!root_ || query.empty() || maxDistance < 0) return results;

  std::vector<const Node*> stack;
  stack.push_back(root_.get());

  while (!stack.empty()) {
    const Node* node = stack.back();
    stack.pop_back();

    const int dist = damerauLevenshtein(query, node->term);
    if (dist <= maxDistance) {
      results.push_back(BKMatch{node->term, node->entityIds, dist});
    }

    const int low = dist - maxDistance;
    const int high = dist + maxDistance;
    for (const auto& [edgeDist, childPtr] : node->children) {
      if (edgeDist >= low && edgeDist <= high) {
        stack.push_back(childPtr.get());
      }
    }
  }

  return results;
}

}  // namespace sixer
