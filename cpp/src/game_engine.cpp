#include "game_engine.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <sstream>

#include "../third_party/json.hpp"
#include "crypto.hpp"
#include "normalizer.hpp"
#include "prng.hpp"

namespace sixer {

namespace {

using json = nlohmann::json;

char canonicalInitial(const CricketEntity& entity) {
  std::string norm = normalizeInput(entity.canonicalName);
  if (norm.rfind("sir ", 0) == 0 && norm.size() > 4) {
    norm = norm.substr(4);
  }
  return norm.empty() ? '\0' : norm[0];
}

std::vector<std::string> splitSpaceTokens(const std::string& s) {
  std::vector<std::string> tokens;
  std::istringstream iss(s);
  std::string tok;
  while (iss >> tok) {
    tokens.push_back(std::move(tok));
  }
  return tokens;
}

bool isSurnameParticle(const std::string& tok) {
  return tok == "de" || tok == "van" || tok == "der" || tok == "den" || tok == "ten" ||
         tok == "ul" || tok == "al" || tok == "bin" || tok == "el" || tok == "la" ||
         tok == "le" || tok == "da" || tok == "do" || tok == "dos" || tok == "von";
}

bool isGenericVenuePhrase(const std::string& s) {
  if (s.size() < 3) return true;
  return s == "stadium" || s == "ground" || s == "cricket" || s == "cricket ground" ||
         s == "cricket stadium" || s == "international stadium" ||
         s == "international cricket stadium" || s == "oval" || s == "park" || s == "club" ||
         s == "academy" || s == "sports club" || s == "sports complex" || s == "complex" ||
         s == "national" || s == "national stadium" || s == "county" || s == "county ground" ||
         s == "city" || s == "arena";
}

std::string removeEdgeSubphrase(const std::string& term, const std::string& sub) {
  if (term.empty() || sub.empty() || term == sub) return "";
  if (term.size() > sub.size() + 1 && term.compare(0, sub.size(), sub) == 0 &&
      term[sub.size()] == ' ') {
    return term.substr(sub.size() + 1);
  }
  if (term.size() > sub.size() + 1 &&
      term.compare(term.size() - sub.size(), sub.size(), sub) == 0 &&
      term[term.size() - sub.size() - 1] == ' ') {
    return term.substr(0, term.size() - sub.size() - 1);
  }
  return "";
}

void collectIndexVariants(const CricketEntity& entity, std::vector<std::string>& outVariants) {
  std::vector<std::string> baseForms;
  auto pushUniqueBase = [&](const std::string& raw) {
    const std::string norm = normalizeInput(raw);
    if (norm.empty()) return;
    if (std::find(baseForms.begin(), baseForms.end(), norm) == baseForms.end()) {
      baseForms.push_back(norm);
    }
  };
  pushUniqueBase(entity.canonicalName);
  for (const auto& alias : entity.aliases) {
    pushUniqueBase(alias);
  }

  auto pushVariant = [&](const std::string& v) {
    if (v.empty()) return;
    if (std::find(outVariants.begin(), outVariants.end(), v) == outVariants.end()) {
      outVariants.push_back(v);
    }
  };

  if (entity.type == EntityType::Player || entity.type == EntityType::Coach) {
    for (const auto& bf : baseForms) {
      const auto tokens = splitSpaceTokens(bf);
      if (tokens.empty()) continue;
      const bool hasTitle = (tokens[0] == "sir" || tokens[0] == "dr") && tokens.size() >= 2;
      const std::size_t start = hasTitle ? 1 : 0;
      if (tokens.size() - start < 2) continue;

      std::size_t surnameStart = tokens.size() - 1;
      while (surnameStart > start + 1 && isSurnameParticle(tokens[surnameStart - 1])) {
        --surnameStart;
      }
      std::string surnameJoin = tokens[surnameStart];
      for (std::size_t i = surnameStart + 1; i < tokens.size(); ++i) {
        surnameJoin += ' ';
        surnameJoin += tokens[i];
      }

      const std::string& first = tokens[start];
      if (surnameStart > start + 1) {
        // drop-middle -> first + last (preserving leading surname particle if any)
        pushVariant(first + " " + surnameJoin);
        if (hasTitle) {
          pushVariant(tokens[0] + " " + first + " " + surnameJoin);
        }
        if (!first.empty() && !tokens[start + 1].empty()) {
          const char c1 = first[0];
          const char c2 = tokens[start + 1][0];
          if (std::isalpha(static_cast<unsigned char>(c1)) &&
              std::isalpha(static_cast<unsigned char>(c2))) {
            pushVariant(std::string(1, c1) + " " + std::string(1, c2) + " " + surnameJoin);
            pushVariant(std::string{c1, c2} + " " + surnameJoin);
          }
        }
      }

      // Compound initial + multi-word surname (e.g., "a de villiers", "r ten doeschate").
      // Single-token surnames ("a healy", "i healy") remain in findInitialSurnameMatch for class-mask & ambiguity handling.
      if (surnameStart < tokens.size() - 1 && !first.empty() &&
          std::isalpha(static_cast<unsigned char>(first[0]))) {
        pushVariant(std::string(1, first[0]) + " " + surnameJoin);
      }
    }
    return;
  }

  if (entity.type == EntityType::Ground && !entity.city.empty()) {
    std::vector<std::string> cityForms;
    auto pushCity = [&](const std::string& c) {
      const std::string cn = normalizeInput(c);
      if (!cn.empty() && std::find(cityForms.begin(), cityForms.end(), cn) == cityForms.end()) {
        cityForms.push_back(cn);
      }
    };
    pushCity(entity.city);
    const std::size_t comma = entity.city.find(',');
    if (comma != std::string::npos) {
      pushCity(entity.city.substr(0, comma));
    }

    for (const auto& bf : baseForms) {
      const std::string bfStripped = stripGenericSuffixes(bf);
      for (const auto& cn : cityForms) {
        if (bf.find(cn) == std::string::npos) {
          pushVariant(bf + " " + cn);
          pushVariant(cn + " " + bf);
        }
        if (!bfStripped.empty() && bfStripped != bf && bfStripped.find(cn) == std::string::npos &&
            !isGenericVenuePhrase(bfStripped)) {
          pushVariant(bfStripped + " " + cn);
          pushVariant(cn + " " + bfStripped);
        }

        const std::string minusCity = removeEdgeSubphrase(bf, cn);
        if (!minusCity.empty()) {
          const std::string minusCityStripped = stripGenericSuffixes(minusCity);
          if (!isGenericVenuePhrase(minusCity) && !isGenericVenuePhrase(minusCityStripped)) {
            pushVariant(minusCity);
            if (!minusCityStripped.empty() && minusCityStripped != minusCity) {
              pushVariant(minusCityStripped);
            }
          }
        }
      }
    }
  }
}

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

bool isValidDateKeyFormat(const std::string& s) {
  if (s.size() != 10 || s[4] != '-' || s[7] != '-') return false;
  for (std::size_t i = 0; i < 10; ++i) {
    if (i == 4 || i == 7) continue;
    if (!std::isdigit(static_cast<unsigned char>(s[i]))) return false;
  }
  return true;
}

bool isValidRunTier(int runs) {
  return runs == 1 || runs == 2 || runs == 3 || runs == 4 || runs == 6;
}

bool isRecognizedEntityType(const std::string& raw) {
  return raw == "player" || raw == "ground" || raw == "team" || raw == "coach" || raw == "other";
}

bool parseDailyOversJson(const json& parsedDaily,
                         std::unordered_map<std::string, std::vector<std::string>>& outDaily) {
  outDaily.clear();
  if (!parsedDaily.is_object()) return false;
  for (auto it = parsedDaily.begin(); it != parsedDaily.end(); ++it) {
    if (!isValidDateKeyFormat(it.key()) || !it.value().is_array()) continue;
    std::vector<std::string> ids;
    std::unordered_set<std::string> seen;
    bool valid = true;
    for (const auto& qIdVal : it.value()) {
      if (!qIdVal.is_string()) {
        valid = false;
        break;
      }
      const std::string qId = qIdVal.get<std::string>();
      if (qId.empty() || !seen.insert(qId).second) {
        valid = false;
        break;
      }
      ids.push_back(qId);
    }
    if (valid && ids.size() == 6) {
      outDaily.emplace(it.key(), std::move(ids));
    }
  }
  return true;
}

void parseEntitiesJson(const json& parsedEntities, std::vector<CricketEntity>& outEntities) {
  outEntities.clear();
  std::unordered_set<std::string> seenIds;
  for (const auto& item : parsedEntities) {
    if (!item.is_object() || !item.contains("id") || !item["id"].is_string() ||
        !item.contains("canonicalName") || !item["canonicalName"].is_string()) {
      continue;
    }
    const std::string id = item["id"].get<std::string>();
    const std::string canonicalName = item["canonicalName"].get<std::string>();
    if (id.empty() || canonicalName.empty() || !seenIds.insert(id).second) {
      continue;
    }
    if (item.contains("type")) {
      if (!item["type"].is_string() || !isRecognizedEntityType(item["type"].get<std::string>())) {
        continue;
      }
    }
    if (item.contains("aliases") && !item["aliases"].is_array()) {
      continue;
    }
    CricketEntity e;
    e.id = id;
    e.canonicalName = canonicalName;
    const std::string rawType =
        (item.contains("type") && item["type"].is_string()) ? item["type"].get<std::string>()
                                                            : "other";
    e.type = parseEntityType(rawType);
    if (item.contains("aliases") && item["aliases"].is_array()) {
      for (const auto& alias : item["aliases"]) {
        if (alias.is_string()) {
          e.aliases.push_back(alias.get<std::string>());
        }
      }
    }
    if (item.contains("city") && item["city"].is_string()) {
      e.city = item["city"].get<std::string>();
    }
    outEntities.push_back(std::move(e));
  }
}

void parseQuestionsJson(const json& parsedQuestions, std::vector<CricketQuestion>& outQuestions) {
  outQuestions.clear();
  std::unordered_set<std::string> seenQuestionIds;
  for (const auto& item : parsedQuestions) {
    if (!item.is_object() || !item.contains("id") || !item["id"].is_string() ||
        !item.contains("prompt") || !item["prompt"].is_string() ||
        !item.contains("category") || !item["category"].is_string() ||
        !item.contains("answers") || !item["answers"].is_object()) {
      continue;
    }
    const std::string qId = item["id"].get<std::string>();
    const std::string prompt = item["prompt"].get<std::string>();
    const std::string category = item["category"].get<std::string>();
    if (qId.empty() || prompt.empty() || category.empty() || !seenQuestionIds.insert(qId).second) {
      continue;
    }
    if (item.contains("difficulty") && !item["difficulty"].is_string()) {
      continue;
    }

    CricketQuestion q;
    q.id = qId;
    q.prompt = prompt;
    q.category = category;
    const std::string rawDiff =
        (item.contains("difficulty") && item["difficulty"].is_string())
            ? item["difficulty"].get<std::string>()
            : "medium";
    q.difficulty = normalizeDifficulty(rawDiff);
    const auto& ansObj = item["answers"];
    for (auto it = ansObj.begin(); it != ansObj.end(); ++it) {
      if (it.key().empty() || !it.value().is_object() || !it.value().contains("runs") ||
          !it.value()["runs"].is_number_integer() || !it.value().contains("fact") ||
          !it.value()["fact"].is_string()) {
        continue;
      }
      const int runsVal = it.value()["runs"].get<int>();
      if (!isValidRunTier(runsVal)) {
        continue;
      }
      const std::string fact = it.value()["fact"].get<std::string>();
      if (fact.empty()) {
        continue;
      }
      QuestionAnswer qa;
      qa.runs = runsVal;
      qa.tierLabel = tierLabelForRuns(qa.runs);
      qa.fact = fact;
      qa.hint =
          (it.value().contains("hint") && it.value()["hint"].is_string())
              ? it.value()["hint"].get<std::string>()
              : "";
      q.answerOrder.push_back(it.key());
      q.answers.emplace(it.key(), std::move(qa));
    }
    if (!q.answers.empty()) {
      outQuestions.push_back(std::move(q));
    }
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

  // Enforce answer entity referential integrity and prune invalid question pools.
  questions_.clear();
  questions_.reserve(questions.size());
  for (auto& q : questions) {
    std::vector<std::string> validOrder;
    validOrder.reserve(q.answerOrder.size());
    for (const auto& eid : q.answerOrder) {
      if (entityIndexById_.find(eid) != entityIndexById_.end()) {
        validOrder.push_back(eid);
      } else {
        q.answers.erase(eid);
      }
    }
    q.answerOrder = std::move(validOrder);
    if (!q.answers.empty()) {
      questions_.push_back(std::move(q));
    }
  }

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
  variantExactMap_.clear();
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

  auto addVariantExact = [&](const std::string& term, const std::string& entityId) {
    if (term.empty()) return;
    auto& list = variantExactMap_[term];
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

    std::vector<std::string> derivedVariants;
    collectIndexVariants(entity, derivedVariants);
    for (const auto& v : derivedVariants) {
      addVariantExact(v, entity.id);
    }

    const std::string surname = extractSurname(entity);
    if (!surname.empty()) {
      surnameCounts[surname].insert(entity.id);
    }
  }

  for (auto& [term, ids] : exactMap_) {
    std::sort(ids.begin(), ids.end(), [&](const std::string& a, const std::string& b) {
      const auto& ea = entities_[entityIndexById_.at(a)];
      const auto& eb = entities_[entityIndexById_.at(b)];
      if (ea.canonicalName != eb.canonicalName) return ea.canonicalName < eb.canonicalName;
      return ea.id < eb.id;
    });
  }
  for (auto& [term, ids] : variantExactMap_) {
    std::sort(ids.begin(), ids.end(), [&](const std::string& a, const std::string& b) {
      const auto& ea = entities_[entityIndexById_.at(a)];
      const auto& eb = entities_[entityIndexById_.at(b)];
      if (ea.canonicalName != eb.canonicalName) return ea.canonicalName < eb.canonicalName;
      return ea.id < eb.id;
    });
  }

  for (const auto& [surname, ids] : surnameCounts) {
    if (ids.size() == 1) {
      uniqueSurnameMap_[surname] = *ids.begin();
    } else {
      std::vector<std::string> sortedIds(ids.begin(), ids.end());
      std::sort(sortedIds.begin(), sortedIds.end(), [&](const std::string& a, const std::string& b) {
        const auto& ea = entities_[entityIndexById_.at(a)];
        const auto& eb = entities_[entityIndexById_.at(b)];
        if (ea.canonicalName != eb.canonicalName) return ea.canonicalName < eb.canonicalName;
        return ea.id < eb.id;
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

    std::vector<std::string> sortedTerms(terms.begin(), terms.end());
    std::sort(sortedTerms.begin(), sortedTerms.end());
    for (const auto& term : sortedTerms) {
      bkTree_.insert(term, entity.id);
    }
  }
}

std::vector<std::string> GameEngine::resolveDailyQuestionIds(
    int year, int month, int day, int lookbackDepth) const {
  const std::string dateKey = formatDateKey(year, month, day);
  const auto dIt = dailyOvers_.find(dateKey);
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
      return dIt->second;
    }
  }

  std::unordered_set<std::string> excludeIds;
  if (lookbackDepth == 0 && questions_.size() >= 18) {
    for (int offset = -7; offset <= -1; ++offset) {
      int pY = 0, pM = 0, pD = 0;
      offsetCivilDate(year, month, day, offset, pY, pM, pD);
      const auto prevIds = resolveDailyQuestionIds(pY, pM, pD, 1);
      for (const auto& qId : prevIds) {
        excludeIds.insert(qId);
      }
    }
  }

  const uint64_t seed = static_cast<uint64_t>(fnv1aHash("SIXER_DAILY_" + dateKey));
  return selectDiverseOverIds(questions_, seed, excludeIds);
}

void GameEngine::startDailyOver(int year, int month, int day) {
  mode_ = GameMode::DailyOver;
  difficulty_ = "medium";
  categoryFilter_ = "all";
  timeLimitSeconds_ = 25;
  dateKey_ = formatDateKey(year, month, day);
  overNumber_ = computeDailyOverNumber(year, month, day);
  seed_ = fnv1aHash("SIXER_DAILY_" + dateKey_);
  activeQuestionIds_ = resolveDailyQuestionIds(year, month, day, 0);

  results_.clear();
  usedEntityIds_.clear();
  awaitingNextBall_ = false;
  drsUsedOnCurrentBall_ = false;
}

bool GameEngine::restoreBallsFromJson(const std::string& savedResultsJson) {
  if (!initialized_ || activeQuestionIds_.size() != 6) return false;

  auto parsed = json::parse(savedResultsJson, nullptr, false);
  if (parsed.is_discarded() || !parsed.is_array() || parsed.size() > 6) {
    return false;
  }

  auto abortRestore = [&]() -> bool {
    results_.clear();
    usedEntityIds_.clear();
    awaitingNextBall_ = false;
    drsUsedOnCurrentBall_ = false;
    return false;
  };

  bool seenDrs = false;
  for (std::size_t idx = 0; idx < parsed.size(); ++idx) {
    const auto& item = parsed[idx];
    if (!item.is_object()) return abortRestore();

    const std::string& expectedQid = activeQuestionIds_[idx];
    if (item.contains("questionId")) {
      if (!item["questionId"].is_string()) return abortRestore();
      const std::string itemQid = item["questionId"].get<std::string>();
      if (!itemQid.empty() && itemQid != expectedQid) return abortRestore();
    }

    const auto qIt = questionIndexById_.find(expectedQid);
    if (qIt == questionIndexById_.end()) return abortRestore();
    const CricketQuestion& question = questions_[qIt->second];

    std::string reason = "answered";
    if (item.contains("reason")) {
      if (!item["reason"].is_string()) return abortRestore();
      reason = item["reason"].get<std::string>();
    }
    if (reason != "answered" && reason != "timeout" &&
        reason != "skipped" && reason != "abandoned") {
      return abortRestore();
    }

    bool usedDrs = false;
    if (item.contains("usedDrs")) {
      if (!item["usedDrs"].is_boolean()) return abortRestore();
      usedDrs = item["usedDrs"].get<bool>();
    }
    if (usedDrs) {
      if (seenDrs) return abortRestore();
      seenDrs = true;
    }

    BallResult br;
    br.ballIndex = static_cast<int>(idx);
    br.questionId = expectedQid;
    br.prompt = question.prompt;
    br.category = question.category;
    br.reason = reason;
    br.usedDrs = usedDrs;

    if (reason == "answered") {
      if (!item.contains("entityId") || !item["entityId"].is_string()) {
        return abortRestore();
      }
      const std::string entityId = item["entityId"].get<std::string>();
      if (entityId.empty() || usedEntityIds_.count(entityId) > 0) {
        return abortRestore();
      }

      const auto entIt = entityIndexById_.find(entityId);
      if (entIt == entityIndexById_.end()) {
        return abortRestore();
      }

      int savedRuns = -1;
      if (item.contains("runs")) {
        if (!item["runs"].is_number_integer()) return abortRestore();
        savedRuns = item["runs"].get<int>();
        if (!isValidRunTier(savedRuns)) return abortRestore();
        if (usedDrs && savedRuns > 4) return abortRestore();
      }

      std::string autoCorrectedFrom;
      if (item.contains("autoCorrectedFrom")) {
        if (!item["autoCorrectedFrom"].is_string()) return abortRestore();
        autoCorrectedFrom = item["autoCorrectedFrom"].get<std::string>().substr(0, 80);
      }

      const auto ansIt = question.answers.find(entityId);
      if (ansIt != question.answers.end()) {
        int authoritativeRuns = ansIt->second.runs;
        if (usedDrs && authoritativeRuns > 4) {
          authoritativeRuns = 4;
        }
        br.runs = authoritativeRuns;
        br.tierLabel = tierLabelForRuns(authoritativeRuns);
        br.fact = ansIt->second.fact;
      } else {
        if (savedRuns < 0 || (usedDrs && savedRuns > 4)) {
          return abortRestore();
        }
        br.runs = savedRuns;
        br.tierLabel = tierLabelForRuns(savedRuns);
        br.fact =
            (item.contains("fact") && item["fact"].is_string())
                ? item["fact"].get<std::string>().substr(0, 260)
                : "";
      }

      br.entityId = entityId;
      br.canonicalName = entities_[entIt->second].canonicalName;
      br.autoCorrectedFrom = autoCorrectedFrom;
      usedEntityIds_.insert(entityId);
    } else {
      if (item.contains("runs")) {
        if (!item["runs"].is_number_integer() || item["runs"].get<int>() != 0) {
          return abortRestore();
        }
      }
      br.runs = 0;
      br.tierLabel = tierLabelForRuns(0);
    }

    results_.push_back(std::move(br));
  }
  awaitingNextBall_ = false;
  drsUsedOnCurrentBall_ = false;
  return true;
}

bool GameEngine::restoreDailyOver(int year, int month, int day, const std::string& savedResultsJson) {
  startDailyOver(year, month, day);
  return restoreBallsFromJson(savedResultsJson);
}

bool GameEngine::restoreEndlessOver(uint32_t randomSeed,
                                    const std::string& difficulty,
                                    const std::string& categoryFilter,
                                    const std::string& savedResultsJson) {
  startEndlessNetsFiltered(randomSeed, difficulty, categoryFilter);
  return restoreBallsFromJson(savedResultsJson);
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
  if (difficulty_ == "easy") return 0.34;
  if (difficulty_ == "hard") return 0.25;
  return 0.28;
}

double GameEngine::minFuzzyLengthRatio() const {
  return difficulty_ == "easy" ? 0.66 : 0.65;
}

uint8_t GameEngine::entityClassBit(EntityType type) {
  switch (type) {
    case EntityType::Player:
    case EntityType::Coach:
      return CLASS_PERSON;
    case EntityType::Ground:
      return CLASS_GROUND;
    case EntityType::Team:
      return CLASS_TEAM;
    case EntityType::Other:
    default:
      return CLASS_OTHER;
  }
}

uint8_t GameEngine::questionClassMask(const CricketQuestion& question) const {
  uint8_t mask = 0;
  for (const auto& [entityId, _] : question.answers) {
    const auto eIt = entityIndexById_.find(entityId);
    if (eIt != entityIndexById_.end()) {
      mask |= entityClassBit(entities_[eIt->second].type);
    }
  }
  return mask == 0 ? CLASS_ALL : mask;
}

bool GameEngine::entityMatchesClassMask(const std::string& entityId, uint8_t classMask) const {
  const auto eIt = entityIndexById_.find(entityId);
  if (eIt == entityIndexById_.end()) return false;
  return (entityClassBit(entities_[eIt->second].type) & classMask) != 0;
}

const CricketEntity* GameEngine::findExactMatch(
    const std::vector<std::string>& forms,
    const std::unordered_set<std::string>* allowedIds,
    uint8_t preferredClassMask) const {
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
      for (const auto& id : it->second) {
        const auto eIt = entityIndexById_.find(id);
        if (eIt != entityIndexById_.end() &&
            (entityClassBit(entities_[eIt->second].type) & preferredClassMask) != 0) {
          return &entities_[eIt->second];
        }
      }
      const auto eIt = entityIndexById_.find(it->second.front());
      if (eIt != entityIndexById_.end()) return &entities_[eIt->second];
    }
  }

  for (const auto& form : forms) {
    const auto it = variantExactMap_.find(form);
    if (it == variantExactMap_.end() || it->second.empty()) continue;

    if (allowedIds) {
      std::vector<const CricketEntity*> poolMatches;
      for (const auto& id : it->second) {
        if (allowedIds->find(id) == allowedIds->end()) continue;
        const auto eIt = entityIndexById_.find(id);
        if (eIt != entityIndexById_.end()) {
          poolMatches.push_back(&entities_[eIt->second]);
        }
      }
      if (poolMatches.size() == 1) {
        return poolMatches.front();
      }
    } else {
      std::vector<const CricketEntity*> classMatches;
      for (const auto& id : it->second) {
        const auto eIt = entityIndexById_.find(id);
        if (eIt != entityIndexById_.end() &&
            (entityClassBit(entities_[eIt->second].type) & preferredClassMask) != 0) {
          classMatches.push_back(&entities_[eIt->second]);
        }
      }
      if (classMatches.size() == 1) {
        return classMatches.front();
      }
      if (classMatches.empty() && it->second.size() == 1) {
        const auto eIt = entityIndexById_.find(it->second.front());
        if (eIt != entityIndexById_.end()) return &entities_[eIt->second];
      }
    }
  }
  return nullptr;
}

bool GameEngine::findInitialSurnameMatch(
    const std::string& normalized,
    const std::unordered_set<std::string>* allowedIds,
    uint8_t classMask,
    std::string& outEntityId,
    std::vector<AmbiguousCandidate>& outCandidates) const {
  outEntityId.clear();
  outCandidates.clear();

  if (normalized.size() < 3) return false;
  if (!std::isalpha(static_cast<unsigned char>(normalized[0])) || normalized[1] != ' ') {
    return false;
  }

  const char initial = normalized[0];
  const std::string surname = normalized.substr(2);
  if (surname.empty() || surname.find(' ') != std::string::npos) return false;

  std::vector<std::string> matchedIds;
  auto considerId = [&](const std::string& id) {
    if (allowedIds && allowedIds->find(id) == allowedIds->end()) return;
    const auto eIt = entityIndexById_.find(id);
    if (eIt == entityIndexById_.end()) return;
    const auto& entity = entities_[eIt->second];
    if ((entityClassBit(entity.type) & classMask) == 0) return;
    if (canonicalInitial(entity) == initial) {
      matchedIds.push_back(id);
    }
  };

  if (const auto uIt = uniqueSurnameMap_.find(surname); uIt != uniqueSurnameMap_.end()) {
    considerId(uIt->second);
  }
  if (const auto aIt = ambiguousSurnameMap_.find(surname); aIt != ambiguousSurnameMap_.end()) {
    for (const auto& id : aIt->second) {
      considerId(id);
    }
  }

  if (matchedIds.empty()) return false;
  if (matchedIds.size() == 1) {
    outEntityId = matchedIds.front();
    return true;
  }

  for (const auto& id : matchedIds) {
    const auto eIt = entityIndexById_.find(id);
    if (eIt == entityIndexById_.end()) continue;
    outCandidates.push_back(AmbiguousCandidate{id, entities_[eIt->second].canonicalName});
    if (outCandidates.size() >= 12) break;
  }
  return false;
}

bool GameEngine::findSurnameMatch(
    const std::string& normalized,
    const std::unordered_set<std::string>* allowedIds,
    uint8_t classMask,
    std::string& outEntityId,
    bool& outAmbiguous) const {
  outEntityId.clear();
  outAmbiguous = false;
  if (normalized.find(' ') != std::string::npos) return false;

  if (const auto uIt = uniqueSurnameMap_.find(normalized); uIt != uniqueSurnameMap_.end()) {
    if (!entityMatchesClassMask(uIt->second, classMask)) return false;
    if (!allowedIds || allowedIds->find(uIt->second) != allowedIds->end()) {
      outEntityId = uIt->second;
      return true;
    }
    return false;
  }

  if (const auto aIt = ambiguousSurnameMap_.find(normalized); aIt != ambiguousSurnameMap_.end()) {
    std::vector<std::string> classMatchingIds;
    for (const auto& id : aIt->second) {
      if (entityMatchesClassMask(id, classMask)) {
        classMatchingIds.push_back(id);
      }
    }
    if (classMatchingIds.empty()) return false;
    if (classMatchingIds.size() == 1) {
      if (!allowedIds || allowedIds->find(classMatchingIds.front()) != allowedIds->end()) {
        outEntityId = classMatchingIds.front();
        return true;
      }
      return false;
    }
    outAmbiguous = true;
    return false;
  }

  return false;
}

std::vector<AmbiguousCandidate> GameEngine::buildAmbiguousCandidates(
    const std::string& surname,
    uint8_t classMask) const {
  std::vector<AmbiguousCandidate> out;
  const auto it = ambiguousSurnameMap_.find(surname);
  if (it == ambiguousSurnameMap_.end()) return out;

  for (const auto& id : it->second) {
    const auto eIt = entityIndexById_.find(id);
    if (eIt == entityIndexById_.end()) continue;
    const auto& entity = entities_[eIt->second];
    if ((entityClassBit(entity.type) & classMask) == 0) continue;
    out.push_back(AmbiguousCandidate{id, entity.canonicalName});
    if (out.size() >= 12) break;
  }
  return out;
}

const CricketEntity* GameEngine::findFuzzyMatch(
    const std::string& normalized,
    const std::string& stripped,
    const std::unordered_set<std::string>* allowedIds,
    uint8_t classMask,
    bool strictGlobal) const {
  std::vector<std::string> queries = {normalized};
  if (stripped != normalized) queries.push_back(stripped);

  const double maxNormScore = strictGlobal ? 0.22 : maxNormalizedFuzzyScore();
  const double minLenRatio = strictGlobal ? 0.78 : minFuzzyLengthRatio();

  for (const auto& q : queries) {
    if (q.size() < 4) continue;
    const std::string qCompact = compactSpaces(q);

    int maxByInput = maxAllowedEditDistance(q.size());
    if (strictGlobal) {
      maxByInput = std::min(maxByInput, 2);
    }
    if (maxByInput <= 0) continue;

    const std::vector<std::string> qTokens = splitSpaceTokens(q);
    const bool isSingleInitialQuery =
        qTokens.size() >= 2 && qTokens[0].size() == 1 &&
        std::isalpha(static_cast<unsigned char>(qTokens[0][0]));
    const char queryInitial = isSingleInitialQuery ? qTokens[0][0] : '\0';

    bool allTokensGe2 = qTokens.size() >= 2;
    bool anyTokenGe3 = false;
    for (const auto& tok : qTokens) {
      if (tok.size() < 2) allTokensGe2 = false;
      if (tok.size() >= 3) anyTokenGe3 = true;
    }
    const bool isMultiTokenGuard = allTokensGe2 && anyTokenGe3;

    // Query BK-Tree on both spaced & compact query forms
    std::vector<BKMatch> candidates = bkTree_.search(q, maxByInput);
    if (qCompact != q) {
      auto compactHits = bkTree_.search(qCompact, maxByInput);
      candidates.insert(candidates.end(), compactHits.begin(), compactHits.end());
    }

    const std::string* bestEntityId = nullptr;
    int bestDistance = 999;
    double bestScore = 999.0;

    for (const auto& match : candidates) {
      if (isSingleInitialQuery && (match.term.empty() || match.term[0] != queryInitial)) {
        continue;
      }

      const std::string termCompact = compactSpaces(match.term);
      const std::size_t compTermLen = termCompact.size();
      const std::size_t refLen = std::max(qCompact.size(), compTermLen);
      int maxAllowed = std::min(maxByInput, maxAllowedEditDistance(refLen));
      if (strictGlobal) {
        maxAllowed = std::min(maxAllowed, 2);
      }
      if (match.distance > maxAllowed) continue;

      const double normalizedScore =
          static_cast<double>(match.distance) / static_cast<double>(std::max<std::size_t>(1, refLen));
      if (normalizedScore > maxNormScore) continue;

      const double lenRatio =
          static_cast<double>(std::min(qCompact.size(), compTermLen)) /
          static_cast<double>(std::max(qCompact.size(), compTermLen));
      if (lenRatio < minLenRatio) continue;

      if (isMultiTokenGuard) {
        const int spacedDist = damerauLevenshtein(q, match.term);
        const std::size_t spacedRefLen = std::max(q.size(), match.term.size());
        const double spacedRatio =
            static_cast<double>(spacedDist) / static_cast<double>(std::max<std::size_t>(1, spacedRefLen));

        const int compactDist = (qCompact == q && termCompact == match.term)
                                    ? spacedDist
                                    : damerauLevenshtein(qCompact, termCompact);
        const double compactRatio =
            static_cast<double>(compactDist) / static_cast<double>(std::max<std::size_t>(1, refLen));

        if (spacedRatio > 0.25 || compactRatio > 0.25) continue;
      }

      for (const auto& entityId : match.entityIds) {
        if (allowedIds && allowedIds->find(entityId) == allowedIds->end()) continue;
        const auto eIt = entityIndexById_.find(entityId);
        if (eIt == entityIndexById_.end()) continue;
        const auto& entity = entities_[eIt->second];
        if ((entityClassBit(entity.type) & classMask) == 0) continue;

        if (isSingleInitialQuery && match.term.find(' ') == std::string::npos &&
            match.term == extractSurname(entity) && canonicalInitial(entity) != queryInitial) {
          continue;
        }

        if (match.distance < bestDistance ||
            (match.distance == bestDistance &&
             (normalizedScore + 1e-12 < bestScore ||
              (std::abs(normalizedScore - bestScore) <= 1e-12 &&
               (!bestEntityId || entityId < *bestEntityId))))) {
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
  const auto qIt = questionIndexById_.find(qId);
  if (qIt == questionIndexById_.end()) {
    res.status = "NOT_FOUND";
    res.message = "Active question missing from index.";
    res.animationType = "idle";
    return res;
  }
  const CricketQuestion& question = questions_[qIt->second];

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

    const auto qaIt = question.answers.find(entity->id);
    if (qaIt == question.answers.end()) {
      SubmissionResult errRes;
      errRes.status = "NOT_FOUND";
      errRes.animationType = "idle";
      return errRes;
    }
    const QuestionAnswer& qa = qaIt->second;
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

  const uint8_t classMask = questionClassMask(question);

  auto makeWrongForPrompt = [&](const CricketEntity& entity, bool wasAutoCorrected) -> SubmissionResult {
    SubmissionResult wrong;
    wrong.status = "WRONG_FOR_PROMPT";
    wrong.entityId = entity.id;
    wrong.canonicalName = entity.canonicalName;
    wrong.matchedInput = trimmed;
    wrong.wasAutoCorrected = wasAutoCorrected;
    wrong.animationType = "idle";
    wrong.message =
        entity.canonicalName + " isn't in our list for this prompt — try another or report it!";
    return wrong;
  };

  auto makeAmbiguous = [&](std::vector<AmbiguousCandidate> candidates) -> SubmissionResult {
    SubmissionResult ambig;
    ambig.status = "AMBIGUOUS";
    ambig.animationType = "idle";
    ambig.candidates = std::move(candidates);
    ambig.message = "Multiple players share \"" + trimmed + "\". Pick or enter full name!";
    return ambig;
  };

  // Step 1: Active question pool exact match
  if (const CricketEntity* exactValid = findExactMatch(forms, &validPoolIds)) {
    return acceptValid(exactValid, false);
  }

  // Step 2: Active question pool single-initial + surname (e.g. "A. Healy")
  std::string initId;
  std::vector<AmbiguousCandidate> initCandidates;
  if (findInitialSurnameMatch(normalized, &validPoolIds, classMask, initId, initCandidates)) {
    const auto eIt = entityIndexById_.find(initId);
    if (eIt != entityIndexById_.end()) {
      return acceptValid(&entities_[eIt->second], false);
    }
  }
  if (initCandidates.size() > 1) {
    return makeAmbiguous(std::move(initCandidates));
  }

  // Step 3: Active question pool surname match (scoped to classMask)
  std::string surnameId;
  bool surnameAmbiguous = false;
  if (findSurnameMatch(normalized, &validPoolIds, classMask, surnameId, surnameAmbiguous)) {
    const auto eIt = entityIndexById_.find(surnameId);
    if (eIt != entityIndexById_.end()) {
      return acceptValid(&entities_[eIt->second], false);
    }
  }
  if (surnameAmbiguous) {
    return makeAmbiguous(buildAmbiguousCandidates(normalized, classMask));
  }

  // Step 4: Global exact match BEFORE any fuzzy guessing (prefer same entity class, fallback all classes)
  if (const CricketEntity* exactGlobal = findExactMatch(forms, nullptr, classMask)) {
    return makeWrongForPrompt(*exactGlobal, false);
  }
  if (classMask != CLASS_ALL) {
    if (const CricketEntity* exactAnyClass = findExactMatch(forms, nullptr, CLASS_ALL)) {
      return makeWrongForPrompt(*exactAnyClass, false);
    }
  }

  // Step 5: Active question pool fuzzy match (classMask-scoped + initial/multi-token guards)
  if (const CricketEntity* fuzzyValid =
          findFuzzyMatch(normalized, stripped, &validPoolIds, classMask, false)) {
    return acceptValid(fuzzyValid, true);
  }

  // Step 6: Global initial+surname & surname fallback (classMask-scoped)
  if (findInitialSurnameMatch(normalized, nullptr, classMask, initId, initCandidates)) {
    const auto eIt = entityIndexById_.find(initId);
    if (eIt != entityIndexById_.end()) {
      return makeWrongForPrompt(entities_[eIt->second], false);
    }
  }
  if (initCandidates.size() > 1) {
    return makeAmbiguous(std::move(initCandidates));
  }

  if (findSurnameMatch(normalized, nullptr, classMask, surnameId, surnameAmbiguous)) {
    const auto eIt = entityIndexById_.find(surnameId);
    if (eIt != entityIndexById_.end()) {
      return makeWrongForPrompt(entities_[eIt->second], false);
    }
  }
  if (surnameAmbiguous) {
    return makeAmbiguous(buildAmbiguousCandidates(normalized, classMask));
  }

  // Step 7: Strict global fuzzy fallback (classMask-scoped)
  if (const CricketEntity* fuzzyGlobal =
          findFuzzyMatch(normalized, stripped, nullptr, classMask, true)) {
    return makeWrongForPrompt(*fuzzyGlobal, true);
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
  const auto qIt = questionIndexById_.find(qId);
  if (qIt == questionIndexById_.end()) {
    res.status = "NOT_FOUND";
    res.animationType = "idle";
    return res;
  }
  const CricketQuestion& question = questions_[qIt->second];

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
  return finalizeWicket("skipped", "Left Delivery (Wicket): Clean Bowled!");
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
  // Never reveal missed sixers before a ball is settled (prevents active/future ball leakage)
  if (!initialized_ || ballIndex < 0 || ballIndex >= static_cast<int>(results_.size()) ||
      ballIndex >= static_cast<int>(activeQuestionIds_.size())) {
    return gems;
  }

  const auto qIt = questionIndexById_.find(activeQuestionIds_[ballIndex]);
  if (qIt == questionIndexById_.end()) return gems;
  const CricketQuestion& q = questions_[qIt->second];

  for (const auto& entityId : q.answerOrder) {
    const auto qaIt = q.answers.find(entityId);
    if (qaIt != q.answers.end() && qaIt->second.runs == 6) {
      const auto eIt = entityIndexById_.find(entityId);
      const std::string name =
          eIt != entityIndexById_.end() ? entities_[eIt->second].canonicalName : entityId;
      gems.push_back(MissedSixer{entityId, name, qaIt->second.fact});
      if (gems.size() >= 3) break;
    }
  }
  return gems;
}

std::string GameEngine::getDrsHint(int ballIndex) const {
  // Never leak hints for future balls or before DRS is activated on the active ball
  if (!initialized_ || awaitingNextBall_ || !drsUsedOnCurrentBall_ ||
      ballIndex != static_cast<int>(results_.size()) || ballIndex < 0 ||
      ballIndex >= static_cast<int>(activeQuestionIds_.size())) {
    return "";
  }

  const auto qIt = questionIndexById_.find(activeQuestionIds_[ballIndex]);
  if (qIt == questionIndexById_.end()) return "";
  const CricketQuestion& q = questions_[qIt->second];

  std::vector<std::string> sixHints;
  std::vector<std::string> fourHints;
  std::vector<std::string> anyHighHints;

  for (const auto& entityId : q.answerOrder) {
    const auto qaIt = q.answers.find(entityId);
    if (qaIt == q.answers.end()) continue;
    const auto& qa = qaIt->second;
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
