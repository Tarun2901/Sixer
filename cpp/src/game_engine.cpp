#include "game_engine.hpp"

#include <algorithm>
#include <cmath>
#include <sstream>

#include "../third_party/json.hpp"
#include "crypto.hpp"
#include "normalizer.hpp"
#include "prng.hpp"

namespace sixer {

namespace {

using json = nlohmann::json;

EntityType parseEntityType(const std::string& raw) {
  if (raw == "player") return EntityType::Player;
  if (raw == "ground") return EntityType::Ground;
  if (raw == "team") return EntityType::Team;
  if (raw == "coach") return EntityType::Coach;
  return EntityType::Other;
}

std::string emojiForRuns(int runs) {
  switch (runs) {
    case 0:
      return "\xF0\x9F\x94\xB4" "0\xEF\xB8\x8F\xE2\x83\xA3";
    case 1:
      return "\xF0\x9F\x9F\xA2" "1\xEF\xB8\x8F\xE2\x83\xA3";
    case 2:
      return "\xF0\x9F\x9F\xA1" "2\xEF\xB8\x8F\xE2\x83\xA3";
    case 3:
      return "\xF0\x9F\xA9\xB5" "3\xEF\xB8\x8F\xE2\x83\xA3";
    case 4:
      return "\xF0\x9F\x94\xB5" "4\xEF\xB8\x8F\xE2\x83\xA3";
    case 6:
      return "\xF0\x9F\x9F\xA3" "6\xEF\xB8\x8F\xE2\x83\xA3";
    default:
      return "\xE2\x9A\xAA";
  }
}

std::string normalizeDifficulty(const std::string& raw) {
  if (raw == "easy" || raw == "Powerplay" || raw == "powerplay") return "easy";
  if (raw == "hard" || raw == "Test Match" || raw == "test") return "hard";
  return "medium";
}

int timeLimitForDifficulty(const std::string& difficulty) {
  if (difficulty == "easy") return 30;
  if (difficulty == "hard") return 15;
  return 25;
}

std::string displayDifficultyLabel(const std::string& difficulty) {
  if (difficulty == "easy") return "Powerplay";
  if (difficulty == "hard") return "Test Match";
  return "ODI";
}

bool parseDailyOversJson(const json& parsedDaily,
                         std::unordered_map<std::string, std::vector<std::string>>& outDaily) {
  outDaily.clear();
  if (!parsedDaily.is_object()) return false;
  for (auto it = parsedDaily.begin(); it != parsedDaily.end(); ++it) {
    if (!it.value().is_array()) continue;
    std::vector<std::string> ids;
    for (const auto& qIdVal : it.value()) {
      if (qIdVal.is_string()) {
        ids.push_back(qIdVal.get<std::string>());
      }
    }
    if (ids.size() == 6) {
      outDaily.emplace(it.key(), std::move(ids));
    }
  }
  return true;
}

void parseEntitiesJson(const json& parsedEntities, std::vector<CricketEntity>& outEntities) {
  outEntities.clear();
  for (const auto& item : parsedEntities) {
    if (!item.is_object() || !item.contains("id") || !item.contains("canonicalName")) continue;
    CricketEntity e;
    e.id = item["id"].get<std::string>();
    e.canonicalName = item["canonicalName"].get<std::string>();
    e.type = parseEntityType(item.value("type", "other"));
    if (item.contains("aliases") && item["aliases"].is_array()) {
      for (const auto& alias : item["aliases"]) {
        if (alias.is_string()) {
          e.aliases.push_back(alias.get<std::string>());
        }
      }
    }
    outEntities.push_back(std::move(e));
  }
}

void parseQuestionsJson(const json& parsedQuestions, std::vector<CricketQuestion>& outQuestions) {
  outQuestions.clear();
  for (const auto& item : parsedQuestions) {
    if (!item.is_object() || !item.contains("id") || !item.contains("prompt") ||
        !item.contains("category") || !item.contains("answers") || !item["answers"].is_object()) {
      continue;
    }
    CricketQuestion q;
    q.id = item["id"].get<std::string>();
    q.prompt = item["prompt"].get<std::string>();
    q.category = item["category"].get<std::string>();
    q.difficulty = normalizeDifficulty(item.value("difficulty", "medium"));
    const auto& ansObj = item["answers"];
    for (auto it = ansObj.begin(); it != ansObj.end(); ++it) {
      if (!it.value().is_object() || !it.value().contains("runs") || !it.value().contains("fact")) {
        continue;
      }
      QuestionAnswer qa;
      qa.runs = it.value()["runs"].get<int>();
      qa.tierLabel = tierLabelForRuns(qa.runs);
      qa.fact = it.value()["fact"].get<std::string>();
      qa.hint = it.value().value("hint", "");
      q.answerOrder.push_back(it.key());
      q.answers.emplace(it.key(), std::move(qa));
    }
    outQuestions.push_back(std::move(q));
  }
}

}  // namespace

bool GameEngine::applyParsedState(
    std::vector<CricketEntity>&& entities,
    std::vector<CricketQuestion>&& questions,
    std::unordered_map<std::string, std::vector<std::string>>&& dailyOvers) {
  dailyOvers_ = std::move(dailyOvers);
  entities_ = std::move(entities);
  entityIndexById_.clear();
  for (std::size_t i = 0; i < entities_.size(); ++i) {
    entityIndexById_[entities_[i].id] = i;
  }

  questions_ = std::move(questions);
  questionIndexById_.clear();
  for (std::size_t i = 0; i < questions_.size(); ++i) {
    questionIndexById_[questions_[i].id] = i;
  }

  rebuildIndexes();
  initialized_ = !entities_.empty() && !questions_.empty();
  return initialized_;
}

bool GameEngine::init(const std::string& entitiesJson,
                      const std::string& questionsJson,
                      const std::string& dailyOversJson) {
  auto parsedEntities = json::parse(entitiesJson, nullptr, false);
  auto parsedQuestions = json::parse(questionsJson, nullptr, false);
  if (parsedEntities.is_discarded() || parsedQuestions.is_discarded() ||
      !parsedEntities.is_array() || !parsedQuestions.is_array()) {
    initialized_ = false;
    return false;
  }

  std::unordered_map<std::string, std::vector<std::string>> parsedDailyMap;
  if (!dailyOversJson.empty()) {
    auto parsedDaily = json::parse(dailyOversJson, nullptr, false);
    if (parsedDaily.is_discarded() || !parseDailyOversJson(parsedDaily, parsedDailyMap)) {
      initialized_ = false;
      return false;
    }
  }

  std::vector<CricketEntity> parsedEntityList;
  std::vector<CricketQuestion> parsedQuestionList;
  parseEntitiesJson(parsedEntities, parsedEntityList);
  parseQuestionsJson(parsedQuestions, parsedQuestionList);

  return applyParsedState(std::move(parsedEntityList), std::move(parsedQuestionList),
                          std::move(parsedDailyMap));
}

bool GameEngine::initEncrypted(const std::string& binaryBlob) {
  std::string decryptedJson;
  if (!decryptPackedPayload(binaryBlob, decryptedJson)) {
    secureZero(decryptedJson.data(), decryptedJson.size());
    initialized_ = false;
    return false;
  }

  auto bundle = json::parse(decryptedJson, nullptr, false);
  secureZero(decryptedJson.data(), decryptedJson.size());
  decryptedJson.clear();
  decryptedJson.shrink_to_fit();

  if (bundle.is_discarded() || !bundle.is_object() || !bundle.contains("entities") ||
      !bundle.contains("questions") || !bundle["entities"].is_array() ||
      !bundle["questions"].is_array()) {
    initialized_ = false;
    return false;
  }

  std::unordered_map<std::string, std::vector<std::string>> parsedDailyMap;
  if (bundle.contains("dailyOvers") && !bundle["dailyOvers"].is_null()) {
    if (!parseDailyOversJson(bundle["dailyOvers"], parsedDailyMap)) {
      initialized_ = false;
      return false;
    }
  }

  std::vector<CricketEntity> parsedEntityList;
  std::vector<CricketQuestion> parsedQuestionList;
  parseEntitiesJson(bundle["entities"], parsedEntityList);
  parseQuestionsJson(bundle["questions"], parsedQuestionList);

  return applyParsedState(std::move(parsedEntityList), std::move(parsedQuestionList),
                          std::move(parsedDailyMap));
}

std::string GameEngine::extractSurname(const CricketEntity& entity) const {
  if (entity.type != EntityType::Player && entity.type != EntityType::Coach) {
    return "";
  }
  const std::string norm = normalizeInput(entity.canonicalName);
  const std::size_t lastSpace = norm.rfind(' ');
  if (lastSpace == std::string::npos) return "";
  std::string last = norm.substr(lastSpace + 1);
  return last.size() >= 4 ? last : "";
}

void GameEngine::rebuildIndexes() {
  exactMap_.clear();
  uniqueSurnameMap_.clear();
  ambiguousSurnameMap_.clear();
  bkTree_.clear();

  std::unordered_map<std::string, std::unordered_set<std::string>> surnameCounts;

  auto addExact = [&](const std::string& term, const std::string& entityId) {
    if (term.empty()) return;
    auto& list = exactMap_[term];
    if (std::find(list.begin(), list.end(), entityId) == list.end()) {
      list.push_back(entityId);
    }
  };

  for (const auto& entity : entities_) {
    std::vector<std::string> rawNames;
    rawNames.reserve(1 + entity.aliases.size());
    rawNames.push_back(entity.canonicalName);
    for (const auto& alias : entity.aliases) {
      rawNames.push_back(alias);
    }

    for (const auto& raw : rawNames) {
      const std::string norm = normalizeInput(raw);
      if (!norm.empty()) {
        addExact(norm, entity.id);
        const std::string stripped = stripGenericSuffixes(norm);
        if (!stripped.empty() && stripped != norm) {
          addExact(stripped, entity.id);
        }
      }
    }

    const std::string surname = extractSurname(entity);
    if (!surname.empty()) {
      surnameCounts[surname].insert(entity.id);
    }
  }

  for (const auto& [surname, ids] : surnameCounts) {
    if (ids.size() == 1) {
      uniqueSurnameMap_[surname] = *ids.begin();
    } else {
      std::vector<std::string> sortedIds(ids.begin(), ids.end());
      std::sort(sortedIds.begin(), sortedIds.end(), [&](const std::string& a, const std::string& b) {
        return entities_[entityIndexById_.at(a)].canonicalName <
               entities_[entityIndexById_.at(b)].canonicalName;
      });
      ambiguousSurnameMap_[surname] = std::move(sortedIds);
    }
  }

  for (const auto& entity : entities_) {
    std::unordered_set<std::string> terms;
    auto registerTerm = [&](const std::string& t) {
      if (t.size() < 4) return;
      terms.insert(t);
      const std::string comp = compactSpaces(t);
      if (comp.size() >= 4 && comp != t) {
        terms.insert(comp);
      }
    };

    registerTerm(normalizeInput(entity.canonicalName));
    registerTerm(stripGenericSuffixes(normalizeInput(entity.canonicalName)));
    for (const auto& alias : entity.aliases) {
      const std::string normAlias = normalizeInput(alias);
      registerTerm(normAlias);
      registerTerm(stripGenericSuffixes(normAlias));
    }

    const std::string surname = extractSurname(entity);
    if (!surname.empty() && uniqueSurnameMap_.find(surname) != uniqueSurnameMap_.end()) {
      registerTerm(surname);
    }

    for (const auto& term : terms) {
      bkTree_.insert(term, entity.id);
    }
  }
}

void GameEngine::startDailyOver(int year, int month, int day) {
  mode_ = GameMode::DailyOver;
  difficulty_ = "medium";
  categoryFilter_ = "all";
  timeLimitSeconds_ = 25;
  dateKey_ = formatDateKey(year, month, day);
  overNumber_ = computeDailyOverNumber(year, month, day);
  const uint32_t rawSeed = fnv1aHash("SIXER_DAILY_" + dateKey_);
  seed_ = rawSeed;

  bool usedCurated = false;
  const auto dIt = dailyOvers_.find(dateKey_);
  if (dIt != dailyOvers_.end() && dIt->second.size() == 6) {
    bool allValid = true;
    std::unordered_set<std::string> seen;
    for (const auto& qId : dIt->second) {
      if (questionIndexById_.find(qId) == questionIndexById_.end() || !seen.insert(qId).second) {
        allValid = false;
        break;
      }
    }
    if (allValid) {
      activeQuestionIds_ = dIt->second;
      usedCurated = true;
    }
  }

  if (!usedCurated) {
    const uint64_t seed = static_cast<uint64_t>(rawSeed);
    activeQuestionIds_ = selectDiverseOverIds(questions_, seed, {});
  }

  results_.clear();
  usedEntityIds_.clear();
  awaitingNextBall_ = false;
  drsUsedOnCurrentBall_ = false;
}

bool GameEngine::restoreDailyOver(int year, int month, int day, const std::string& savedResultsJson) {
  startDailyOver(year, month, day);
  auto parsed = json::parse(savedResultsJson, nullptr, false);
  if (parsed.is_discarded() || !parsed.is_array()) return false;

  for (const auto& item : parsed) {
    if (results_.size() >= 6) break;
    if (!item.is_object()) continue;
    BallResult br;
    br.ballIndex = static_cast<int>(results_.size());
    br.questionId = item.value("questionId", "");
    if (br.questionId.empty() && br.ballIndex < static_cast<int>(activeQuestionIds_.size())) {
      br.questionId = activeQuestionIds_[br.ballIndex];
    }
    const auto qIt = questionIndexById_.find(br.questionId);
    if (qIt != questionIndexById_.end()) {
      br.prompt = questions_[qIt->second].prompt;
      br.category = questions_[qIt->second].category;
    } else {
      br.prompt = item.value("prompt", "");
      br.category = item.value("category", "");
    }
    br.runs = item.value("runs", 0);
    br.tierLabel = tierLabelForRuns(br.runs);
    br.entityId = item.value("entityId", "");
    br.canonicalName = item.value("canonicalName", "");
    br.fact = item.value("fact", "");
    br.autoCorrectedFrom = item.value("autoCorrectedFrom", "");
    br.reason = item.value("reason", "answered");
    br.usedDrs = item.value("usedDrs", false);

    if (!br.entityId.empty()) {
      usedEntityIds_.insert(br.entityId);
    }
    results_.push_back(std::move(br));
  }
  awaitingNextBall_ = false;
  drsUsedOnCurrentBall_ = false;
  return true;
}

void GameEngine::startEndlessNets(uint32_t randomSeed, const std::string& difficulty) {
  startEndlessNetsFiltered(randomSeed, difficulty, "all");
}

void GameEngine::startEndlessNetsFiltered(uint32_t randomSeed,
                                          const std::string& difficulty,
                                          const std::string& categoryFilter) {
  mode_ = GameMode::EndlessNets;
  difficulty_ = normalizeDifficulty(difficulty);

  std::string normalizedCat = "all";
  if (!categoryFilter.empty() && categoryFilter != "all" && categoryFilter != "All") {
    for (const auto& q : questions_) {
      if (q.category == categoryFilter) {
        normalizedCat = categoryFilter;
        break;
      }
    }
  }
  categoryFilter_ = normalizedCat;
  timeLimitSeconds_ = timeLimitForDifficulty(difficulty_);
  seed_ = randomSeed;
  const std::string salt =
      categoryFilter_ == "all"
          ? ("SIXER_ENDLESS_" + difficulty_)
          : ("SIXER_ENDLESS_" + difficulty_ + "_" + categoryFilter_);
  const uint64_t seed =
      (static_cast<uint64_t>(randomSeed) << 32) ^ static_cast<uint64_t>(fnv1aHash(salt));
  activeQuestionIds_ = selectEndlessOverIds(questions_, seed, difficulty_, categoryFilter_);
  results_.clear();
  usedEntityIds_.clear();
  awaitingNextBall_ = false;
  drsUsedOnCurrentBall_ = false;
}

int GameEngine::maxAllowedEditDistance(std::size_t len) const {
  if (len <= 3) return 0;
  if (difficulty_ == "hard") {
    return len < 8 ? 1 : 2;
  }
  const int stdMax = maxEditDistanceForLength(len);
  if (difficulty_ == "easy" && len >= 7) {
    return stdMax + 1;
  }
  return stdMax;
}

double GameEngine::maxNormalizedFuzzyScore() const {
  if (difficulty_ == "easy") return 0.44;
  if (difficulty_ == "hard") return 0.25;
  return 0.28;
}

double GameEngine::minFuzzyLengthRatio() const {
  return difficulty_ == "easy" ? 0.58 : 0.65;
}

const CricketEntity* GameEngine::findExactMatch(
    const std::vector<std::string>& forms,
    const std::unordered_set<std::string>* allowedIds) const {
  for (const auto& form : forms) {
    const auto it = exactMap_.find(form);
    if (it == exactMap_.end() || it->second.empty()) continue;

    if (allowedIds) {
      for (const auto& id : it->second) {
        if (allowedIds->find(id) != allowedIds->end()) {
          const auto eIt = entityIndexById_.find(id);
          if (eIt != entityIndexById_.end()) return &entities_[eIt->second];
        }
      }
    } else {
      const auto eIt = entityIndexById_.find(it->second.front());
      if (eIt != entityIndexById_.end()) return &entities_[eIt->second];
    }
  }
  return nullptr;
}

bool GameEngine::findSurnameMatch(
    const std::string& normalized,
    const std::unordered_set<std::string>* allowedIds,
    std::string& outEntityId,
    bool& outAmbiguous) const {
  outAmbiguous = false;
  if (normalized.find(' ') != std::string::npos) return false;

  const auto uIt = uniqueSurnameMap_.find(normalized);
  if (uIt != uniqueSurnameMap_.end()) {
    if (!allowedIds || allowedIds->find(uIt->second) != allowedIds->end()) {
      outEntityId = uIt->second;
      return true;
    }
    return false;
  }

  if (ambiguousSurnameMap_.find(normalized) != ambiguousSurnameMap_.end()) {
    outAmbiguous = true;
    return false;
  }

  return false;
}

std::vector<AmbiguousCandidate> GameEngine::buildAmbiguousCandidates(
    const std::string& surname) const {
  std::vector<AmbiguousCandidate> out;
  const auto it = ambiguousSurnameMap_.find(surname);
  if (it == ambiguousSurnameMap_.end()) return out;

  for (const auto& id : it->second) {
    const auto eIt = entityIndexById_.find(id);
    if (eIt == entityIndexById_.end()) continue;
    out.push_back(AmbiguousCandidate{id, entities_[eIt->second].canonicalName});
    if (out.size() >= 12) break;
  }
  return out;
}

const CricketEntity* GameEngine::findFuzzyMatch(
    const std::string& normalized,
    const std::string& stripped,
    const std::unordered_set<std::string>* allowedIds) const {
  std::vector<std::string> queries = {normalized};
  if (stripped != normalized) queries.push_back(stripped);

  for (const auto& q : queries) {
    if (q.size() < 4) continue;
    const std::string qCompact = compactSpaces(q);

    const int maxByInput = maxAllowedEditDistance(q.size());
    if (maxByInput <= 0) continue;

    // Query BK-Tree on both spaced & compact query forms
    std::vector<BKMatch> candidates = bkTree_.search(q, maxByInput);
    if (qCompact != q) {
      auto compactHits = bkTree_.search(qCompact, maxByInput);
      candidates.insert(candidates.end(), compactHits.begin(), compactHits.end());
    }

    const std::string* bestEntityId = nullptr;
    int bestDistance = 999;
    double bestScore = 999.0;
    const double maxNormScore = maxNormalizedFuzzyScore();
    const double minLenRatio = minFuzzyLengthRatio();

    for (const auto& match : candidates) {
      const std::size_t compTermLen = compactSpaces(match.term).size();
      const std::size_t refLen = std::max(qCompact.size(), compTermLen);
      const int maxAllowed = std::min(maxByInput, maxAllowedEditDistance(refLen));
      if (match.distance > maxAllowed) continue;

      const double normalizedScore =
          static_cast<double>(match.distance) / static_cast<double>(std::max<std::size_t>(1, refLen));
      if (normalizedScore > maxNormScore) continue;

      const double lenRatio =
          static_cast<double>(std::min(qCompact.size(), compTermLen)) /
          static_cast<double>(std::max(qCompact.size(), compTermLen));
      if (lenRatio < minLenRatio) continue;

      for (const auto& entityId : match.entityIds) {
        if (allowedIds && allowedIds->find(entityId) == allowedIds->end()) continue;

        if (match.distance < bestDistance ||
            (match.distance == bestDistance && normalizedScore < bestScore)) {
          bestDistance = match.distance;
          bestScore = normalizedScore;
          bestEntityId = &entityId;
        }
      }
    }

    if (bestEntityId) {
      const auto eIt = entityIndexById_.find(*bestEntityId);
      if (eIt != entityIndexById_.end()) return &entities_[eIt->second];
    }
  }

  return nullptr;
}

SubmissionResult GameEngine::submitAnswer(const std::string& rawInput) {
  SubmissionResult res;
  if (!initialized_ || awaitingNextBall_ || results_.size() >= activeQuestionIds_.size()) {
    res.status = "NOT_FOUND";
    res.message = "No active delivery awaiting input.";
    res.animationType = "idle";
    return res;
  }

  std::size_t start = rawInput.find_first_not_of(" \t\r\n");
  if (start == std::string::npos) {
    res.status = "EMPTY";
    res.message = "Enter a cricket answer before submitting.";
    res.animationType = "idle";
    return res;
  }
  std::size_t end = rawInput.find_last_not_of(" \t\r\n");
  const std::string trimmed = rawInput.substr(start, end - start + 1);

  const std::string normalized = normalizeInput(trimmed);
  if (normalized.empty()) {
    res.status = "NOT_FOUND";
    res.message = "Not in our scorebook yet — try another!";
    res.animationType = "idle";
    return res;
  }

  const std::string stripped = stripGenericSuffixes(normalized);
  std::vector<std::string> forms = {normalized};
  if (stripped != normalized) forms.push_back(stripped);

  const int ballIdx = static_cast<int>(results_.size());
  const std::string& qId = activeQuestionIds_[ballIdx];
  const CricketQuestion& question = questions_[questionIndexById_.at(qId)];

  std::unordered_set<std::string> validPoolIds;
  validPoolIds.reserve(question.answers.size());
  for (const auto& [eId, _] : question.answers) {
    validPoolIds.insert(eId);
  }

  auto acceptValid = [&](const CricketEntity* entity, bool wasAutoCorrected) -> SubmissionResult {
    if (usedEntityIds_.find(entity->id) != usedEntityIds_.end()) {
      SubmissionResult dup;
      dup.status = "ALREADY_USED";
      dup.entityId = entity->id;
      dup.canonicalName = entity->canonicalName;
      dup.animationType = "idle";
      dup.message = entity->canonicalName + " was already played this over. Pick someone new!";
      return dup;
    }

    const QuestionAnswer& qa = question.answers.at(entity->id);
    const int awardedRuns = drsUsedOnCurrentBall_ ? std::min(qa.runs, 4) : qa.runs;
    const std::string awardedTier =
        (drsUsedOnCurrentBall_ && awardedRuns < qa.runs)
            ? tierLabelForRuns(awardedRuns)
            : qa.tierLabel;
    usedEntityIds_.insert(entity->id);
    awaitingNextBall_ = true;

    BallResult br;
    br.ballIndex = ballIdx;
    br.questionId = question.id;
    br.prompt = question.prompt;
    br.category = question.category;
    br.runs = awardedRuns;
    br.tierLabel = awardedTier;
    br.entityId = entity->id;
    br.canonicalName = entity->canonicalName;
    br.fact = qa.fact;
    br.autoCorrectedFrom = wasAutoCorrected ? trimmed : "";
    br.reason = "answered";
    br.usedDrs = drsUsedOnCurrentBall_;
    results_.push_back(std::move(br));

    SubmissionResult ok;
    ok.status = "VALID";
    ok.runs = awardedRuns;
    ok.tierLabel = awardedTier;
    ok.entityId = entity->id;
    ok.canonicalName = entity->canonicalName;
    ok.matchedInput = trimmed;
    ok.wasAutoCorrected = wasAutoCorrected;
    ok.fact = qa.fact;
    ok.animationType = std::to_string(awardedRuns);
    ok.message = (drsUsedOnCurrentBall_ && awardedRuns < qa.runs)
                     ? (awardedTier + " (DRS capped at 4)")
                     : awardedTier;
    return ok;
  };

  // Pass 1: Active question pool (Exact -> Surname -> Fuzzy BK-Tree)
  if (const CricketEntity* exactValid = findExactMatch(forms, &validPoolIds)) {
    return acceptValid(exactValid, false);
  }

  std::string surnameId;
  bool surnameAmbiguous = false;
  if (findSurnameMatch(normalized, &validPoolIds, surnameId, surnameAmbiguous)) {
    return acceptValid(&entities_[entityIndexById_.at(surnameId)], false);
  }
  if (surnameAmbiguous) {
    res.status = "AMBIGUOUS";
    res.animationType = "idle";
    res.candidates = buildAmbiguousCandidates(normalized);
    res.message = "Multiple players share \"" + trimmed + "\". Pick or enter full name!";
    return res;
  }

  if (const CricketEntity* fuzzyValid = findFuzzyMatch(normalized, stripped, &validPoolIds)) {
    return acceptValid(fuzzyValid, true);
  }

  // Pass 2: Global entity dictionary fallback (Wrong for active prompt)
  if (const CricketEntity* exactGlobal = findExactMatch(forms, nullptr)) {
    res.status = "WRONG_FOR_PROMPT";
    res.entityId = exactGlobal->id;
    res.canonicalName = exactGlobal->canonicalName;
    res.matchedInput = trimmed;
    res.wasAutoCorrected = false;
    res.animationType = "idle";
    res.message = "Valid entity (" + exactGlobal->canonicalName + "), but doesn't fit this prompt.";
    return res;
  }

  if (findSurnameMatch(normalized, nullptr, surnameId, surnameAmbiguous)) {
    const auto& globalEnt = entities_[entityIndexById_.at(surnameId)];
    res.status = "WRONG_FOR_PROMPT";
    res.entityId = globalEnt.id;
    res.canonicalName = globalEnt.canonicalName;
    res.matchedInput = trimmed;
    res.wasAutoCorrected = false;
    res.animationType = "idle";
    res.message = "Valid entity (" + globalEnt.canonicalName + "), but doesn't fit this prompt.";
    return res;
  }
  if (surnameAmbiguous) {
    res.status = "AMBIGUOUS";
    res.animationType = "idle";
    res.candidates = buildAmbiguousCandidates(normalized);
    res.message = "Multiple players share \"" + trimmed + "\". Pick or enter full name!";
    return res;
  }

  if (const CricketEntity* fuzzyGlobal = findFuzzyMatch(normalized, stripped, nullptr)) {
    res.status = "WRONG_FOR_PROMPT";
    res.entityId = fuzzyGlobal->id;
    res.canonicalName = fuzzyGlobal->canonicalName;
    res.matchedInput = trimmed;
    res.wasAutoCorrected = true;
    res.animationType = "idle";
    res.message = "Valid entity (" + fuzzyGlobal->canonicalName + "), but doesn't fit this prompt.";
    return res;
  }

  res.status = "NOT_FOUND";
  res.animationType = "idle";
  res.message = "Not in our scorebook yet — try another!";
  return res;
}

SubmissionResult GameEngine::finalizeWicket(const std::string& reason, const std::string& headline) {
  SubmissionResult res;
  if (!initialized_ || awaitingNextBall_ || results_.size() >= activeQuestionIds_.size()) {
    res.status = "NOT_FOUND";
    res.animationType = "idle";
    return res;
  }

  const int ballIdx = static_cast<int>(results_.size());
  const std::string& qId = activeQuestionIds_[ballIdx];
  const CricketQuestion& question = questions_[questionIndexById_.at(qId)];

  awaitingNextBall_ = true;

  BallResult br;
  br.ballIndex = ballIdx;
  br.questionId = question.id;
  br.prompt = question.prompt;
  br.category = question.category;
  br.runs = 0;
  br.tierLabel = tierLabelForRuns(0);
  br.reason = reason;
  br.usedDrs = drsUsedOnCurrentBall_;
  results_.push_back(std::move(br));

  res.status = "VALID";
  res.runs = 0;
  res.tierLabel = tierLabelForRuns(0);
  res.animationType = "0";
  res.message = headline;
  return res;
}

SubmissionResult GameEngine::recordTimeout() {
  return finalizeWicket("timeout", "Time Expired: Clean Bowled!");
}

SubmissionResult GameEngine::recordSkip() {
  return finalizeWicket("skipped", "Left Alone: Clean Bowled!");
}

void GameEngine::markDrsUsedOnCurrentBall() {
  if (!initialized_ || awaitingNextBall_ || results_.size() >= activeQuestionIds_.size()) {
    return;
  }
  drsUsedOnCurrentBall_ = true;
}

void GameEngine::abandonOver() {
  if (!initialized_) return;
  awaitingNextBall_ = false;
  drsUsedOnCurrentBall_ = false;
  while (results_.size() < activeQuestionIds_.size() && results_.size() < 6) {
    const int ballIdx = static_cast<int>(results_.size());
    const std::string& qId = activeQuestionIds_[ballIdx];
    BallResult br;
    br.ballIndex = ballIdx;
    br.questionId = qId;
    const auto qIt = questionIndexById_.find(qId);
    if (qIt != questionIndexById_.end()) {
      br.prompt = questions_[qIt->second].prompt;
      br.category = questions_[qIt->second].category;
    }
    br.runs = 0;
    br.tierLabel = tierLabelForRuns(0);
    br.reason = "abandoned";
    results_.push_back(std::move(br));
  }
}

bool GameEngine::nextBall() {
  awaitingNextBall_ = false;
  drsUsedOnCurrentBall_ = false;
  return results_.size() < activeQuestionIds_.size();
}

GameStateSnapshot GameEngine::getGameState() const {
  GameStateSnapshot snap;
  snap.mode = mode_ == GameMode::DailyOver ? "DAILY_OVER" : "ENDLESS_NETS";
  snap.difficulty = difficulty_;
  snap.categoryFilter = categoryFilter_;
  snap.timeLimitSeconds = timeLimitSeconds_;
  snap.seed = seed_;
  snap.dateKey = dateKey_;
  snap.overNumber = overNumber_;
  snap.results = results_;
  snap.questionIds = activeQuestionIds_;
  snap.isOverComplete = results_.size() >= 6 && !awaitingNextBall_;

  int total = 0;
  for (const auto& r : results_) total += r.runs;
  snap.totalRuns = total;

  const int idx = results_.empty() ? 0 : std::min(5, static_cast<int>(results_.size()));
  snap.currentBallIndex = idx;

  if (awaitingNextBall_ && !results_.empty()) {
    const auto& last = results_.back();
    snap.currentQuestionId = last.questionId;
    snap.currentPrompt = last.prompt;
    snap.currentCategory = last.category;
    snap.currentBallIndex = last.ballIndex;
  } else if (idx < static_cast<int>(activeQuestionIds_.size())) {
    const auto qIt = questionIndexById_.find(activeQuestionIds_[idx]);
    if (qIt != questionIndexById_.end()) {
      const auto& q = questions_[qIt->second];
      snap.currentQuestionId = q.id;
      snap.currentPrompt = q.prompt;
      snap.currentCategory = q.category;
    }
  }

  const RankInfo rank = rankForScore(total);
  snap.rankTitle = rank.title;
  snap.rankSubtitle = rank.subtitle;
  snap.shareText = getShareText();
  return snap;
}

std::vector<std::string> GameEngine::getCuratedDailyDates() const {
  std::vector<std::string> dates;
  dates.reserve(dailyOvers_.size());
  for (const auto& [dateKey, _] : dailyOvers_) {
    dates.push_back(dateKey);
  }
  std::sort(dates.begin(), dates.end());
  return dates;
}

std::vector<MissedSixer> GameEngine::getMissedSixers(int ballIndex) const {
  std::vector<MissedSixer> gems;
  if (ballIndex < 0 || ballIndex >= static_cast<int>(activeQuestionIds_.size())) return gems;

  const auto qIt = questionIndexById_.find(activeQuestionIds_[ballIndex]);
  if (qIt == questionIndexById_.end()) return gems;
  const CricketQuestion& q = questions_[qIt->second];

  for (const auto& entityId : q.answerOrder) {
    const auto& qa = q.answers.at(entityId);
    if (qa.runs == 6) {
      const auto eIt = entityIndexById_.find(entityId);
      const std::string name = eIt != entityIndexById_.end() ? entities_[eIt->second].canonicalName : entityId;
      gems.push_back(MissedSixer{entityId, name, qa.fact});
      if (gems.size() >= 3) break;
    }
  }
  return gems;
}

std::string GameEngine::getDrsHint(int ballIndex) const {
  if (ballIndex < 0 || ballIndex >= static_cast<int>(activeQuestionIds_.size())) return "";

  const auto qIt = questionIndexById_.find(activeQuestionIds_[ballIndex]);
  if (qIt == questionIndexById_.end()) return "";
  const CricketQuestion& q = questions_[qIt->second];

  std::vector<std::string> sixHints;
  std::vector<std::string> fourHints;
  std::vector<std::string> anyHighHints;

  for (const auto& entityId : q.answerOrder) {
    const auto& qa = q.answers.at(entityId);
    if ((qa.runs != 6 && qa.runs != 4) || qa.hint.empty()) continue;

    anyHighHints.push_back(qa.hint);
    if (usedEntityIds_.find(entityId) == usedEntityIds_.end()) {
      if (qa.runs == 6) {
        sixHints.push_back(qa.hint);
      } else {
        fourHints.push_back(qa.hint);
      }
    }
  }

  const auto pickFrom = [&](const std::vector<std::string>& pool) -> std::string {
    const std::size_t idx =
        static_cast<std::size_t>(seed_ + static_cast<uint32_t>(ballIndex * 31)) % pool.size();
    return pool[idx];
  };

  if (!sixHints.empty()) return pickFrom(sixHints);
  if (!fourHints.empty()) return pickFrom(fourHints);
  if (!anyHighHints.empty()) return pickFrom(anyHighHints);
  return "Look beyond household stars: consider era and country specifics.";
}

std::string GameEngine::getShareText() const {
  int total = 0;
  for (const auto& r : results_) total += r.runs;
  const RankInfo rank = rankForScore(total);

  std::ostringstream oss;
  if (mode_ == GameMode::DailyOver) {
    oss << "\xF0\x9F\x8F\x8F SIXER: Daily Over #" << overNumber_ << "\n";
  } else {
    oss << "\xF0\x9F\x8F\x8F SIXER: Endless Nets (" << displayDifficultyLabel(difficulty_);
    if (categoryFilter_ != "all") {
      oss << " \xE2\x80\xA2 " << categoryFilter_;
    }
    oss << ")\n";
  }
  oss << "Score: " << total << " / 36 (" << rank.title << ")\n";
  for (std::size_t i = 0; i < results_.size(); ++i) {
    if (i > 0) oss << ' ';
    oss << emojiForRuns(results_[i].runs);
    if (results_[i].usedDrs) oss << '*';
  }
  return oss.str();
}

}  // namespace sixer
