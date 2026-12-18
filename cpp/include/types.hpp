#pragma once

#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

namespace sixer {

enum class EntityType {
  Player,
  Ground,
  Team,
  Coach,
  Other,
};

enum class GameMode {
  DailyOver,
  EndlessNets,
};

struct CricketEntity {
  std::string id;
  std::string canonicalName;
  EntityType type = EntityType::Other;
  std::vector<std::string> aliases;
  std::string city;
};

struct QuestionAnswer {
  int runs = 0;
  std::string tierLabel;
  std::string fact;
  std::string hint;
};

struct CricketQuestion {
  std::string id;
  std::string prompt;
  std::string category;
  std::string difficulty = "medium";
  std::unordered_map<std::string, QuestionAnswer> answers;
  std::vector<std::string> answerOrder;
};

struct BallResult {
  int ballIndex = 0;
  std::string questionId;
  std::string prompt;
  std::string category;
  int runs = 0;
  std::string tierLabel;
  std::string entityId;
  std::string canonicalName;
  std::string fact;
  std::string autoCorrectedFrom;
  std::string reason;
  bool usedDrs = false;
};

struct AmbiguousCandidate {
  std::string entityId;
  std::string canonicalName;
};

struct SubmissionResult {
  std::string status;
  int runs = 0;
  std::string tierLabel;
  std::string entityId;
  std::string canonicalName;
  std::string matchedInput;
  bool wasAutoCorrected = false;
  std::string fact;
  std::string animationType;
  std::string message;
  std::vector<AmbiguousCandidate> candidates;
};

struct MissedSixer {
  std::string entityId;
  std::string canonicalName;
  std::string fact;
};

struct RankInfo {
  std::string title;
  std::string subtitle;
};

struct GameStateSnapshot {
  std::string mode;
  std::string difficulty = "medium";
  std::string categoryFilter = "all";
  int timeLimitSeconds = 25;
  uint32_t seed = 0;
  std::string dateKey;
  int overNumber = 1;
  int currentBallIndex = 0;
  int totalRuns = 0;
  bool isOverComplete = false;
  std::string currentQuestionId;
  std::string currentPrompt;
  std::string currentCategory;
  std::vector<std::string> questionIds;
  std::vector<BallResult> results;
  std::string rankTitle;
  std::string rankSubtitle;
  std::string shareText;
};

inline std::string tierLabelForRuns(int runs) {
  switch (runs) {
    case 0:
      return "Clean Bowled";
    case 1:
      return "Tap & Run";
    case 2:
      return "Quick Double";
    case 3:
      return "All-Run Three";
    case 4:
      return "Vintage Cut";
    case 6:
      return "Out of the Park";
    default:
      return "Clean Bowled";
  }
}

inline RankInfo rankForScore(int score) {
  if (score >= 36) {
    return {"Sir Garfield Sobers Club", "Six sixes in an over. Cricket immortality achieved."};
  }
  if (score >= 31) {
    return {"World Class", "Surgical shot selection and deep cricket memory."};
  }
  if (score >= 23) {
    return {"Finisher", "Ice in the veins under the floodlights."};
  }
  if (score >= 15) {
    return {"Anchor", "Rotated the strike well and kept the scoreboard ticking."};
  }
  if (score >= 7) {
    return {"Nightwatchman", "Survived the spell. Time to target deeper cuts!"};
  }
  return {"Tailender", "Tough pitch today! Step into Endless Nets for another knock."};
}

}  // namespace sixer
