#pragma once

#include <cstddef>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

namespace sixer {

int damerauLevenshtein(const std::string& a, const std::string& b);
int maxEditDistanceForLength(std::size_t len);

struct BKMatch {
  std::string term;
  std::vector<std::string> entityIds;
  int distance = 0;
};

class BKTree {
 public:
  void clear();
  void insert(const std::string& term, const std::string& entityId);
  std::vector<BKMatch> search(const std::string& query, int maxDistance) const;
  std::size_t size() const { return nodeCount_; }

 private:
  struct Node {
    std::string term;
    std::vector<std::string> entityIds;
    std::unordered_map<int, std::unique_ptr<Node>> children;
  };

  std::unique_ptr<Node> root_;
  std::size_t nodeCount_ = 0;
};

}  // namespace sixer
