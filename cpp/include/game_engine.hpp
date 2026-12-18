#pragma once

#include <cstdint>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include "bk_tree.hpp"
#include "types.hpp"

namespace sixer {

class GameEngine {
 public:
  bool init(const std::string& entitiesJson,
            const std::string& questionsJson,
            const std::string& dailyOversJson);
  bool initEncrypted(const std::string& binaryBlob);

  void startDailyOver(int year, int month, int day);
  bool restoreDailyOver(int year, int month, int day, const std::string& savedResultsJson);
  void startEndlessNets(uint32_t randomSeed, const std::string& difficulty);
  void startEndlessNetsFiltered(uint32_t randomSeed,
                                const std::string& difficulty,
                                const std::string& categoryFilter);
  bool restoreEndlessOver(uint32_t randomSeed,
                          const std::string& difficulty,
                          const std::string& categoryFilter,
                          const std::string& savedResultsJson);

  SubmissionResult submitAnswer(const std::string& rawInput);
  SubmissionResult recordTimeout();
  SubmissionResult recordSkip();
  void markDrsUsedOnCurrentBall();
  void abandonOver();
  bool nextBall();

  GameStateSnapshot getGameState() const;
  std::vector<std::string> getCuratedDailyDates() const;
  std::vector<MissedSixer> getMissedSixers(int ballIndex) const;
  std::string getDrsHint(int ballIndex) const;
  std::string getShareText() const;

  std::size_t entityCount() const { return entities_.size(); }
  std::size_t questionCount() const { return questions_.size(); }
  std::size_t bkTreeSize() const { return bkTree_.size(); }

 private:
  static constexpr uint8_t CLASS_PERSON = 1;
  static constexpr uint8_t CLASS_GROUND = 2;
  static constexpr uint8_t CLASS_TEAM = 4;
  static constexpr uint8_t CLASS_OTHER = 8;
  static constexpr uint8_t CLASS_ALL = 15;

  struct ResolutionCandidate {
    std::string entityId;
    int distance = 0;
    double score = 0.0;
  };

  void rebuildIndexes();
  std::vector<std::string> resolveDailyQuestionIds(int year,
                                                   int month,
                                                   int day,
                                                   int lookbackDepth) const;
  bool restoreBallsFromJson(const std::string& savedResultsJson);
  bool applyParsedState(std::vector<CricketEntity>&& entities,
                        std::vector<CricketQuestion>&& questions,
                        std::unordered_map<std::string, std::vector<std::string>>&& dailyOvers);
  std::string extractSurname(const CricketEntity& entity) const;
  static uint8_t entityClassBit(EntityType type);
  uint8_t questionClassMask(const CricketQuestion& question) const;
  bool entityMatchesClassMask(const std::string& entityId, uint8_t classMask) const;
  const CricketEntity* findExactMatch(
      const std::vector<std::string>& forms,
      const std::unordered_set<std::string>* allowedIds,
      uint8_t preferredClassMask = CLASS_ALL) const;
  bool findInitialSurnameMatch(
      const std::string& normalized,
      const std::unordered_set<std::string>* allowedIds,
      uint8_t classMask,
      std::string& outEntityId,
      std::vector<AmbiguousCandidate>& outCandidates) const;
  bool findSurnameMatch(
      const std::string& normalized,
      const std::unordered_set<std::string>* allowedIds,
      uint8_t classMask,
      std::string& outEntityId,
      bool& outAmbiguous) const;
  const CricketEntity* findFuzzyMatch(
      const std::string& normalized,
      const std::string& stripped,
      const std::unordered_set<std::string>* allowedIds,
      uint8_t classMask,
      bool strictGlobal) const;
  std::vector<AmbiguousCandidate> buildAmbiguousCandidates(
      const std::string& surname,
      uint8_t classMask) const;
  SubmissionResult finalizeWicket(const std::string& reason, const std::string& headline);
  int maxAllowedEditDistance(std::size_t len) const;
  double maxNormalizedFuzzyScore() const;
  double minFuzzyLengthRatio() const;

  bool initialized_ = false;
  std::vector<CricketEntity> entities_;
  std::unordered_map<std::string, std::size_t> entityIndexById_;

  std::vector<CricketQuestion> questions_;
  std::unordered_map<std::string, std::size_t> questionIndexById_;
  std::unordered_map<std::string, std::vector<std::string>> dailyOvers_;

  std::unordered_map<std::string, std::vector<std::string>> exactMap_;
  std::unordered_map<std::string, std::vector<std::string>> variantExactMap_;
  std::unordered_map<std::string, std::string> uniqueSurnameMap_;
  std::unordered_map<std::string, std::vector<std::string>> ambiguousSurnameMap_;
  BKTree bkTree_;

  GameMode mode_ = GameMode::DailyOver;
  std::string difficulty_ = "medium";
  std::string categoryFilter_ = "all";
  int timeLimitSeconds_ = 25;
  uint32_t seed_ = 0;
  std::string dateKey_;
  int overNumber_ = 1;
  std::vector<std::string> activeQuestionIds_;
  std::vector<BallResult> results_;
  std::unordered_set<std::string> usedEntityIds_;
  bool awaitingNextBall_ = false;
  bool drsUsedOnCurrentBall_ = false;
};

}  // namespace sixer
