#include <array>
#include <cassert>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "../include/bk_tree.hpp"
#include "../include/crypto.hpp"
#include "../include/game_engine.hpp"
#include "../include/normalizer.hpp"
#include "../include/prng.hpp"
#include "../third_party/json.hpp"

using namespace sixer;

namespace {

std::string readFile(const std::string& path) {
  std::ifstream in(path, std::ios::binary);
  assert(in.is_open() && "Failed to open test input file");
  std::ostringstream oss;
  oss << in.rdbuf();
  return oss.str();
}

void testNormalizer() {
  assert(normalizeInput("  M.S. Dhoni  ") == "ms dhoni");
  assert(normalizeInput("A.B. de Villiers") == "ab de villiers");
  assert(normalizeInput("Lord's Cricket Ground") == "lords cricket ground");
  assert(normalizeInput("Café Crème") == "cafe creme");
  assert(stripGenericSuffixes("wankhede stadium") == "wankhede");
  assert(stripGenericSuffixes("lords cricket ground") == "lords");
  assert(stripGenericSuffixes("the oval") == "the oval");
  std::cout << "[PASS] Normalizer & suffix stripping\n";
}

void testDamerauAndBKTree() {
  assert(damerauLevenshtein("kholi", "kohli") == 1);
  assert(damerauLevenshtein("wankede", "wankhede") == 1);
  assert(damerauLevenshtein("muralidaran", "muralitharan") == 2);
  assert(damerauLevenshtein("develiers", "devilliers") == 2);

  BKTree tree;
  tree.insert("kohli", "virat_kohli");
  tree.insert("wankhede", "wankhede_stadium");
  tree.insert("muralitharan", "muttiah_muralitharan");

  auto kholiHits = tree.search("kholi", 1);
  assert(kholiHits.size() == 1 && kholiHits[0].entityIds[0] == "virat_kohli");

  auto wankedeHits = tree.search("wankede", 2);
  assert(wankedeHits.size() == 1 && wankedeHits[0].entityIds[0] == "wankhede_stadium");

  auto muraliHits = tree.search("muralidaran", 3);
  assert(muraliHits.size() == 1 && muraliHits[0].entityIds[0] == "muttiah_muralitharan");
  std::cout << "[PASS] Damerau-Levenshtein & BK-Tree lookups\n";
}

void testDailyDeterminismAndTiers(const std::string& entitiesJson,
                                  const std::string& questionsJson,
                                  const std::string& dailyOversJson) {
  GameEngine e1;
  GameEngine e2;
  assert(e1.init(entitiesJson, questionsJson, dailyOversJson));
  assert(e2.init(entitiesJson, questionsJson, dailyOversJson));
  assert(e1.entityCount() >= 100);
  assert(e1.questionCount() >= 24);
  assert(e1.bkTreeSize() > 200);

  // Curated date lookup in daily_overs.json
  const auto curatedDaily = nlohmann::json::parse(dailyOversJson);
  const auto expectedDec07 = curatedDaily.at("2026-12-07").get<std::vector<std::string>>();
  e1.startDailyOver(2026, 12, 7);
  e2.startDailyOver(2026, 12, 7);
  const auto curatedSnap1 = e1.getGameState();
  const auto curatedSnap2 = e2.getGameState();
  assert(curatedSnap1.mode == "DAILY_OVER");
  assert(curatedSnap1.difficulty == "medium");
  assert(curatedSnap1.timeLimitSeconds == 25);
  assert(curatedSnap1.questionIds == expectedDec07);
  assert(curatedSnap1.questionIds == curatedSnap2.questionIds);

  // PRNG fallback for unmapped dates
  e1.startDailyOver(2026, 12, 4);
  e2.startDailyOver(2026, 12, 4);
  const auto s1 = e1.getGameState();
  const auto s2 = e2.getGameState();
  assert(s1.mode == "DAILY_OVER");
  assert(s1.overNumber == 4);
  assert(s1.questionIds.size() == 6);
  assert(s1.questionIds == s2.questionIds);

  GameEngine e3;
  assert(e3.init(entitiesJson, questionsJson, dailyOversJson));
  e3.startDailyOver(2026, 12, 5);
  assert(e3.getGameState().questionIds != s1.questionIds);

  assert(tierLabelForRuns(0) == "Clean Bowled");
  assert(tierLabelForRuns(1) == "Tap & Run");
  assert(tierLabelForRuns(2) == "Quick Double");
  assert(tierLabelForRuns(3) == "All-Run Three");
  assert(tierLabelForRuns(4) == "Vintage Cut");
  assert(tierLabelForRuns(6) == "Out of the Park");
  std::cout << "[PASS] Curated daily lookup, PRNG fallback & cricket tier labels\n";
}

void testResolutionPipeline(const std::string& entitiesJson,
                              const std::string& questionsJson) {
  // Build a focused synthetic 6-question set covering specific scenarios deterministically
  auto allQuestions = nlohmann::json::parse(questionsJson);
  auto pickQuestion = [&](const std::string& id) {
    for (const auto& q : allQuestions) {
      if (q.at("id") == id) return q;
    }
    assert(false && "Requested question missing");
    return nlohmann::json{};
  };

  nlohmann::json testQs = nlohmann::json::array({
      pickQuestion("q_odi_10k"),           // Ball 1: Test Kholi -> Virat Kohli (1)
      pickQuestion("q_india_test_venues"), // Ball 2: Test Wankede -> Wankhede (1) & Chepauk (2)
      pickQuestion("q_ipl_franchises"),    // Ball 3: Test Kochie Tuskers -> Kochi Tuskers Kerala (6)
      pickQuestion("q_500_test_wickets"),  // Ball 4: Test WRONG_FOR_PROMPT ("Virat Kohli") & Muralidaran (1)
      pickQuestion("q_3_plus_ipl_teams"),  // Ball 5: Test Sir Jadeja (2), duplicate block, ambiguity ("Sharma")
      pickQuestion("q_aus_wc_winners"),    // Ball 6: Test Marnus (3) & timeout/skip
  });

  GameEngine engine;
  assert(engine.init(entitiesJson, testQs.dump(), "{}"));
  // Override via deterministic seed or test directly with endless if 6 exact questions -> note selectDiverseOverIds shuffles!
  // Let's test single-question pools or check active question dynamically per ball!
  engine.startDailyOver(2026, 12, 4);

  // Instead of relying on shuffled order, test each of the 6 balls against whatever prompt landed at each index,
  // AND test a single-question engine for deterministic target verification.
  auto makeSingleQuestionEngine = [&](const std::string& qId) {
    nlohmann::json single = nlohmann::json::array();
    auto base = pickQuestion(qId);
    for (int i = 0; i < 6; ++i) {
      auto copy = base;
      copy["id"] = qId + "_" + std::to_string(i);
      single.push_back(std::move(copy));
    }
    GameEngine ge;
    assert(ge.init(entitiesJson, single.dump(), "{}"));
    ge.startDailyOver(2026, 12, 4);
    return ge;
  };

  // 1. Transpositions ("Kholi", "Wankede") & typos ("Tendulker", "Muralidaran", "Develiers", "Kochie Tuskers", "Gautam Gambir")
  {
    auto ge = makeSingleQuestionEngine("q_odi_10k");
    auto bad = ge.submitAnswer("asdfghjkl");
    assert(bad.status == "NOT_FOUND");
    auto banana = ge.submitAnswer("banana");
    assert(banana.status == "NOT_FOUND");

    auto res = ge.submitAnswer("Kholi");
    assert(res.status == "VALID");
    assert(res.canonicalName == "Virat Kohli");
    assert(res.wasAutoCorrected == true);
    assert(res.runs == 1);
    assert(res.tierLabel == "Tap & Run");
    assert(res.animationType == "1");

    // Advancing ball 2 -> reuse Virat Kohli -> ALREADY_USED!
    assert(ge.nextBall() == true);
    auto dup = ge.submitAnswer("Koach");
    assert(dup.status == "ALREADY_USED");
    assert(dup.canonicalName == "Virat Kohli");

    // Valid fan nickname on Ball 2 ("Hitman")
    auto hitman = ge.submitAnswer("Hitman");
    assert(hitman.status == "VALID");
    assert(hitman.canonicalName == "Rohit Sharma");
    assert(hitman.wasAutoCorrected == false);
  }

  {
    auto ge = makeSingleQuestionEngine("q_india_test_venues");
    auto wank = ge.submitAnswer("Wankede");
    assert(wank.status == "VALID");
    assert(wank.canonicalName == "Wankhede Stadium");
    assert(wank.wasAutoCorrected == true);

    assert(ge.nextBall() == true);
    auto chep = ge.submitAnswer("Chepauk");
    assert(chep.status == "VALID");
    assert(chep.canonicalName == "MA Chidambaram Stadium");
    assert(chep.wasAutoCorrected == false);

    assert(ge.nextBall() == true);
    auto chinna = ge.submitAnswer("Chinna");
    assert(chinna.status == "VALID");
    assert(chinna.canonicalName == "M. Chinnaswamy Stadium");
  }

  {
    auto ge = makeSingleQuestionEngine("q_ipl_franchises");
    auto kochie = ge.submitAnswer("Kochie Tuskers");
    assert(kochie.status == "VALID");
    assert(kochie.canonicalName == "Kochi Tuskers Kerala");
    assert(kochie.runs == 3);
    assert(kochie.tierLabel == "All-Run Three");
    assert(kochie.wasAutoCorrected == true);
  }

  {
    auto ge = makeSingleQuestionEngine("q_500_test_wickets");
    auto wrong = ge.submitAnswer("Virat Kohli");
    assert(wrong.status == "WRONG_FOR_PROMPT");
    assert(wrong.canonicalName == "Virat Kohli");
    assert(wrong.message == "Valid entity (Virat Kohli), but doesn't fit this prompt.");

    auto murali = ge.submitAnswer("Muralidaran");
    assert(murali.status == "VALID");
    assert(murali.canonicalName == "Muttiah Muralitharan");
    assert(murali.wasAutoCorrected == true);

    assert(ge.nextBall() == true);
    auto walsh = ge.submitAnswer("Courtney Walsh");
    assert(walsh.status == "VALID");
    assert(walsh.runs == 6);
    assert(walsh.tierLabel == "Out of the Park");
  }

  {
    auto ge = makeSingleQuestionEngine("q_wc_captains");
    auto thala = ge.submitAnswer("Thala");
    assert(thala.status == "VALID");
    assert(thala.canonicalName == "MS Dhoni");
    assert(thala.runs == 1);

    assert(ge.nextBall() == true);
    auto ambig = ge.submitAnswer("Sharma");
    assert(ambig.status == "AMBIGUOUS");
    assert(ambig.candidates.size() >= 2);
    bool sawRohit = false;
    for (const auto& cand : ambig.candidates) {
      if (cand.canonicalName == "Rohit Sharma") sawRohit = true;
    }
    assert(sawRohit);
    auto rohit = ge.submitAnswer(ambig.candidates[0].canonicalName);
    assert(rohit.status == "VALID" || rohit.status == "WRONG_FOR_PROMPT");
  }

  {
    auto ge = makeSingleQuestionEngine("q_wk_captains");
    auto develiers = ge.submitAnswer("Develiers");
    assert(develiers.status == "VALID");
    assert(develiers.canonicalName == "AB de Villiers");
    assert(develiers.wasAutoCorrected == true);
  }

  {
    auto ge = makeSingleQuestionEngine("q_intl_coaches");
    auto gambir = ge.submitAnswer("Gautam Gambir");
    assert(gambir.status == "VALID");
    assert(gambir.canonicalName == "Gautam Gambhir");
    assert(gambir.wasAutoCorrected == true);

    // Confirm Ponting was removed from international head coaches
    assert(ge.nextBall() == true);
    auto punter = ge.submitAnswer("Punter");
    assert(punter.status == "WRONG_FOR_PROMPT");
    assert(punter.canonicalName == "Ricky Ponting");
  }

  {
    auto ge = makeSingleQuestionEngine("q_3_plus_ipl_teams");
    auto jaddu = ge.submitAnswer("Sir Jadeja");
    assert(jaddu.status == "VALID");
    assert(jaddu.canonicalName == "Ravindra Jadeja");
    assert(jaddu.runs == 2);
  }

  {
    auto ge = makeSingleQuestionEngine("q_aus_wc_winners");
    auto marnus = ge.submitAnswer("Marnus");
    assert(marnus.status == "VALID");
    assert(marnus.canonicalName == "Marnus Labuschagne");
    assert(marnus.runs == 3);
    assert(marnus.tierLabel == "All-Run Three");

    assert(ge.nextBall() == true);
    auto binga = ge.submitAnswer("Binga");
    assert(binga.status == "VALID");
    assert(binga.canonicalName == "Brett Lee");
  }

  {
    auto ge = makeSingleQuestionEngine("q_ipl_orange_cap");
    auto mrCricket = ge.submitAnswer("Mr Cricket");
    assert(mrCricket.status == "VALID");
    assert(mrCricket.canonicalName == "Michael Hussey");
    assert(mrCricket.runs == 6);
    assert(mrCricket.tierLabel == "Out of the Park");
  }

  {
    auto ge = makeSingleQuestionEngine("q_100_tests");
    auto pujji = ge.submitAnswer("Pujji");
    assert(pujji.status == "VALID");
    assert(pujji.canonicalName == "Cheteshwar Pujara");
    assert(pujji.runs == 4);
  }

  std::cout << "[PASS] Multi-stage entity resolution, typos, fan slang & guards\n";
}

void testStateMachineOverLifecycle(const std::string& entitiesJson,
                                   const std::string& questionsJson,
                                   const std::string& dailyOversJson) {
  GameEngine engine;
  assert(engine.init(entitiesJson, questionsJson, dailyOversJson));
  engine.startEndlessNets(42, "medium");

  auto snap = engine.getGameState();
  assert(snap.mode == "ENDLESS_NETS");
  assert(snap.difficulty == "medium");
  assert(snap.timeLimitSeconds == 25);
  assert(snap.seed == 42u);
  assert(!snap.isOverComplete);
  assert(snap.questionIds.size() == 6);

  // Complete all 6 balls via mix of timeout, skip, and missed-sixer inspection
  for (int i = 0; i < 6; ++i) {
    auto gems = engine.getMissedSixers(i);
    assert(gems.size() >= 2);
    auto hint = engine.getDrsHint(i);
    assert(hint.size() >= 12);
    auto res = (i % 2 == 0) ? engine.recordTimeout() : engine.recordSkip();
    assert(res.runs == 0);
    assert(res.tierLabel == "Clean Bowled");
    assert(res.animationType == "0");
    bool hasMore = engine.nextBall();
    assert(hasMore == (i < 5));
  }
  assert(engine.getDrsHint(-1).empty());
  assert(engine.getDrsHint(6).empty());

  snap = engine.getGameState();
  assert(snap.isOverComplete);
  assert(snap.totalRuns == 0);
  assert(snap.results.size() == 6);
  assert(snap.rankTitle == "Tailender");
  assert(snap.shareText.find("Krillion") == std::string::npos);
  assert(snap.shareText.find("SIXER: Endless Nets") != std::string::npos);

  // Test restoreDailyOver persistence
  GameEngine restored;
  assert(restored.init(entitiesJson, questionsJson, dailyOversJson));
  restored.startDailyOver(2026, 12, 7);
  const auto dailyQ0 = restored.getGameState().questionIds[0];
  nlohmann::json saved = nlohmann::json::array({
      {
          {"questionId", dailyQ0},
          {"runs", 6},
          {"entityId", "belinda_clark"},
          {"canonicalName", "Belinda Clark"},
          {"fact", "Sample fact."},
          {"autoCorrectedFrom", ""},
          {"reason", "answered"},
      },
  });
  assert(restored.restoreDailyOver(2026, 12, 7, saved.dump()));
  auto rSnap = restored.getGameState();
  assert(rSnap.results.size() == 1);
  assert(rSnap.totalRuns == 6);
  assert(rSnap.currentBallIndex == 1);
  assert(!rSnap.isOverComplete);

  std::cout << "[PASS] 6-ball over lifecycle, DRS hints, missed sixers & state restoration\n";
}

void testDifficultyModesAndSeedDeterminism(const std::string& entitiesJson,
                                           const std::string& questionsJson,
                                           const std::string& dailyOversJson) {
  auto allQuestions = nlohmann::json::parse(questionsJson);
  std::unordered_map<std::string, std::string> diffMap;
  for (const auto& q : allQuestions) {
    diffMap[q.at("id").get<std::string>()] = q.at("difficulty").get<std::string>();
  }

  GameEngine easyEng;
  GameEngine hardEng;
  assert(easyEng.init(entitiesJson, questionsJson, dailyOversJson));
  assert(hardEng.init(entitiesJson, questionsJson, dailyOversJson));

  // Verify difficulty pool filtering and time limits
  easyEng.startEndlessNets(10101u, "easy");
  auto easySnap = easyEng.getGameState();
  assert(easySnap.difficulty == "easy");
  assert(easySnap.timeLimitSeconds == 30);
  assert(easySnap.questionIds.size() == 6);
  for (const auto& qId : easySnap.questionIds) {
    assert(diffMap[qId] == "easy");
  }

  hardEng.startEndlessNets(10101u, "hard");
  auto hardSnap = hardEng.getGameState();
  assert(hardSnap.difficulty == "hard");
  assert(hardSnap.timeLimitSeconds == 15);
  assert(hardSnap.questionIds.size() == 6);
  for (const auto& qId : hardSnap.questionIds) {
    assert(diffMap[qId] == "hard");
  }

  // Deterministic seeded matches regardless of prior engine history
  GameEngine host;
  GameEngine challenger;
  assert(host.init(entitiesJson, questionsJson, dailyOversJson));
  assert(challenger.init(entitiesJson, questionsJson, dailyOversJson));

  host.startDailyOver(2026, 12, 7);
  challenger.startEndlessNets(99999u, "easy");

  host.startEndlessNets(777888u, "hard");
  challenger.startEndlessNets(777888u, "hard");
  assert(host.getGameState().questionIds == challenger.getGameState().questionIds);

  // Verify category filter packs and curated date enumeration
  {
    auto curatedDates = host.getCuratedDailyDates();
    assert(curatedDates.size() >= 30);
    assert(std::is_sorted(curatedDates.begin(), curatedDates.end()));

    std::unordered_map<std::string, std::string> catMap;
    for (const auto& q : allQuestions) {
      catMap[q.at("id").get<std::string>()] = q.at("category").get<std::string>();
    }

    GameEngine catEng;
    assert(catEng.init(entitiesJson, questionsJson, dailyOversJson));
    catEng.startEndlessNetsFiltered(424242u, "hard", "Coaches");
    auto catSnap = catEng.getGameState();
    assert(catSnap.categoryFilter == "Coaches");
    assert(catSnap.questionIds.size() == 6);
    for (const auto& qId : catSnap.questionIds) {
      assert(catMap[qId] == "Coaches");
    }

    catEng.startEndlessNetsFiltered(424242u, "medium", "Players");
    catSnap = catEng.getGameState();
    assert(catSnap.categoryFilter == "Players");
    assert(catSnap.questionIds.size() == 6);
    for (const auto& qId : catSnap.questionIds) {
      assert(catMap[qId] == "Players");
    }
  }

  // Verify difficulty-scaled BK-Tree fuzzy tolerances on controlled single-question pools
  auto pickQuestion = [&](const std::string& id) {
    for (const auto& q : allQuestions) {
      if (q.at("id") == id) return q;
    }
    assert(false && "Requested question missing");
    return nlohmann::json{};
  };

  auto makePool = [&](const std::string& qId, const std::string& difficulty) {
    nlohmann::json arr = nlohmann::json::array();
    auto base = pickQuestion(qId);
    for (int i = 0; i < 6; ++i) {
      auto copy = base;
      copy["id"] = qId + "_" + std::to_string(i);
      arr.push_back(std::move(copy));
    }
    GameEngine ge;
    assert(ge.init(entitiesJson, arr.dump(), "{}"));
    ge.startEndlessNets(12345u, difficulty);
    return ge;
  };

  // Easy generous tolerance: "dveilier" (8 chars, edit dist 3 from "devilliers") passes Easy, rejected by Medium/Hard
  {
    auto geEasy = makePool("q_wk_captains", "easy");
    auto geMed = makePool("q_wk_captains", "medium");
    auto geHard = makePool("q_wk_captains", "hard");

    auto hitEasy = geEasy.submitAnswer("dveilier");
    assert(hitEasy.status == "VALID");
    assert(hitEasy.canonicalName == "AB de Villiers");
    assert(hitEasy.wasAutoCorrected == true);

    assert(geMed.submitAnswer("dveilier").status == "NOT_FOUND");
    assert(geHard.submitAnswer("dveilier").status == "NOT_FOUND");
  }

  // Hard strict tolerance: "murlidaran" (dist 3 on 10+ chars) passes Medium, rejected by Hard (max 2 for 8+ chars)
  {
    auto geMed = makePool("q_500_test_wickets", "medium");
    auto geHard = makePool("q_500_test_wickets", "hard");

    assert(geMed.submitAnswer("murlidaran").status == "VALID");
    assert(geHard.submitAnswer("murlidaran").status == "NOT_FOUND");
    // Hard still accepts distance 2 for 8+ chars ("muralidaran" -> "muralitharan")
    assert(geHard.submitAnswer("muralidaran").status == "VALID");
  }

  std::cout << "[PASS] Difficulty filtering, BK-Tree scaling & seeded multiplayer determinism\n";
}

void testDrsAbandonAndAuditedPools(const std::string& entitiesJson,
                                   const std::string& questionsJson,
                                   const std::string& dailyOversJson) {
  auto allEntities = nlohmann::json::parse(entitiesJson);
  auto allQuestions = nlohmann::json::parse(questionsJson);
  std::unordered_map<std::string, std::string> canonicalById;
  for (const auto& e : allEntities) {
    canonicalById[e.at("id").get<std::string>()] = e.at("canonicalName").get<std::string>();
  }

  auto pickQuestion = [&](const std::string& id) {
    for (const auto& q : allQuestions) {
      if (q.at("id") == id) return q;
    }
    assert(false && "Requested audited question missing");
    return nlohmann::json{};
  };

  auto makePool = [&](const std::string& qId, const std::string& difficulty) {
    nlohmann::json arr = nlohmann::json::array();
    auto base = pickQuestion(qId);
    for (int i = 0; i < 6; ++i) {
      auto copy = base;
      copy["id"] = qId + "_" + std::to_string(i);
      arr.push_back(std::move(copy));
    }
    GameEngine ge;
    assert(ge.init(entitiesJson, arr.dump(), "{}"));
    ge.startEndlessNets(12345u, difficulty);
    return ge;
  };

  // 1. Audited closed pools sizes
  const auto ausWc = pickQuestion("q_aus_wc_winners");
  assert(ausWc.at("answers").size() >= 60);
  const auto ind07 = pickQuestion("q_indian_t20wc_2007");
  assert(ind07.at("answers").size() == 15);
  const auto odi200 = pickQuestion("q_odi_200");
  assert(odi200.at("answers").size() >= 13);
  const auto wc2024Teams = pickQuestion("q_mens_t20_wc_2024_teams");
  assert(wc2024Teams.at("answers").size() == 20);

  // Verify every squad member in q_aus_wc_winners resolves cleanly on fresh engines & Wayne Phillips is excluded
  for (auto it = ausWc.at("answers").begin(); it != ausWc.at("answers").end(); ++it) {
    auto ge = makePool("q_aus_wc_winners", "medium");
    const std::string name = canonicalById.at(it.key());
    auto sub = ge.submitAnswer(name);
    assert(sub.status == "VALID");
    assert(sub.entityId == it.key());
  }
  {
    auto ge = makePool("q_aus_wc_winners", "medium");
    auto phillips = ge.submitAnswer("Wayne Phillips");
    assert(phillips.status != "VALID");
    auto unknown = ge.submitAnswer("Zzz Not A Cricketer");
    assert(unknown.status == "NOT_FOUND");
    assert(unknown.message.find("Not in our scorebook yet") != std::string::npos);
  }

  // 2. DRS usage caps a 6-run pick at 4 runs, marks usedDrs, and appends '*' to shareText
  {
    const auto q0 = allQuestions.at(0);
    std::string sixName;
    for (auto it = q0.at("answers").begin(); it != q0.at("answers").end(); ++it) {
      if (it.value().at("runs").get<int>() == 6) {
        sixName = canonicalById.at(it.key());
        break;
      }
    }
    assert(!sixName.empty());

    auto geDrs = makePool(q0.at("id").get<std::string>(), "medium");
    geDrs.markDrsUsedOnCurrentBall();
    auto capped = geDrs.submitAnswer(sixName);
    assert(capped.status == "VALID");
    assert(capped.runs == 4);
    assert(capped.tierLabel == "Vintage Cut");
    assert(capped.message.find("DRS capped at 4") != std::string::npos);

    auto snap = geDrs.getGameState();
    assert(snap.results.size() == 1);
    assert(snap.results[0].runs == 4);
    assert(snap.results[0].usedDrs == true);
    assert(snap.shareText.find('*') != std::string::npos);
  }

  // 3. Abandoning mid-over settles unbowled balls as abandoned wickets & restore preserves usedDrs
  {
    GameEngine ge;
    assert(ge.init(entitiesJson, questionsJson, dailyOversJson));
    ge.startDailyOver(2026, 12, 8);
    ge.markDrsUsedOnCurrentBall();
    ge.recordTimeout();
    assert(ge.nextBall() == true);

    ge.abandonOver();
    auto snap = ge.getGameState();
    assert(snap.results.size() == 6);
    assert(snap.isOverComplete == true);
    assert(snap.results[0].usedDrs == true);
    assert(snap.results[0].reason == "timeout");
    for (int i = 1; i < 6; ++i) {
      assert(snap.results[i].runs == 0);
      assert(snap.results[i].reason == "abandoned");
    }

    nlohmann::json savedArr = nlohmann::json::array();
    for (const auto& r : snap.results) {
      savedArr.push_back({
          {"questionId", r.questionId},
          {"runs", r.runs},
          {"entityId", r.entityId},
          {"canonicalName", r.canonicalName},
          {"fact", r.fact},
          {"reason", r.reason},
          {"usedDrs", r.usedDrs},
      });
    }
    GameEngine restored;
    assert(restored.init(entitiesJson, questionsJson, dailyOversJson));
    assert(restored.restoreDailyOver(2026, 12, 8, savedArr.dump()));
    auto rSnap = restored.getGameState();
    assert(rSnap.isOverComplete == true);
    assert(rSnap.results[0].usedDrs == true);
    assert(rSnap.results[5].reason == "abandoned");
  }

  std::cout << "[PASS] Audited pools, DRS max-4 cap & mid-over abandon settlement\n";
}

void testCryptoAndEncryptedInit(const std::string* entitiesJson,
                                const std::string* questionsJson,
                                const std::string* dailyOversJson) {
  // 1. Multi-block (>64 bytes) ChaCha20 round-trip with explicit key and nonce
  std::array<uint8_t, 32> key{};
  for (std::size_t i = 0; i < key.size(); ++i) key[i] = static_cast<uint8_t>(i * 7 + 3);
  std::array<uint8_t, 12> nonce = {0x10, 0x20, 0x30, 0x40, 0x50, 0x60,
                                   0x70, 0x80, 0x90, 0xa0, 0xb0, 0xc0};

  const std::string samplePlain =
      "{\"entities\":[{\"id\":\"belinda_clark\",\"canonicalName\":\"Belinda Clark\"}],"
      "\"questions\":[{\"id\":\"q_demo\",\"prompt\":\"Demo cricket trivia prompt?\"}]}";

  std::string cipher(samplePlain.size(), '\0');
  chacha20Xor(key, nonce, 1u, reinterpret_cast<const uint8_t*>(samplePlain.data()),
              reinterpret_cast<uint8_t*>(cipher.data()), samplePlain.size());
  assert(cipher != samplePlain);
  assert(cipher.find("Belinda Clark") == std::string::npos);

  std::string packed = "SXR1";
  packed.append(reinterpret_cast<const char*>(nonce.data()), nonce.size());
  packed.append(cipher);

  std::string decrypted;
  assert(decryptPackedPayloadWithKey(key, reinterpret_cast<const uint8_t*>(packed.data()),
                                     packed.size(), decrypted));
  assert(decrypted == samplePlain);

  // 2. Invalid magic header & truncated payload rejection
  std::string badMagic = packed;
  badMagic[0] = 'B';
  badMagic[1] = 'A';
  badMagic[2] = 'D';
  std::string ignored;
  assert(!decryptPackedPayloadWithKey(key, reinterpret_cast<const uint8_t*>(badMagic.data()),
                                      badMagic.size(), ignored));
  assert(!decryptPackedPayloadWithKey(key, reinterpret_cast<const uint8_t*>(packed.data()), 15,
                                      ignored));

  GameEngine badEngine;
  assert(!badEngine.initEncrypted(badMagic));
  assert(!badEngine.initEncrypted("SXR1short"));

  // 3. Verify secureZero scrubs memory buffer
  std::string sensitive = "Belinda Clark secret JSON";
  secureZero(sensitive.data(), sensitive.size());
  for (unsigned char ch : sensitive) {
    assert(ch == 0);
  }

  // 4. When local public/data/sixer.dat + data_key.generated.hpp exist, verify full encrypted init
  if (entitiesJson && questionsJson && dailyOversJson &&
      std::filesystem::exists("public/data/sixer.dat")) {
    const std::string datBlob = readFile("public/data/sixer.dat");
    assert(datBlob.size() > 16);
    assert(datBlob.substr(0, 4) == "SXR1");
    assert(datBlob.find("Belinda Clark") == std::string::npos);
    assert(datBlob.find("Kochi Tuskers") == std::string::npos);

    GameEngine encEngine;
    assert(encEngine.initEncrypted(datBlob));
    assert(encEngine.entityCount() >= 400);
    assert(encEngine.questionCount() >= 200);
    encEngine.startDailyOver(2026, 12, 7);
    auto snap = encEngine.getGameState();
    assert(snap.questionIds.size() == 6);
    auto belinda = encEngine.submitAnswer("Belinda Clark");
    assert(belinda.status == "VALID");
    assert(belinda.runs == 6);
    assert(belinda.canonicalName == "Belinda Clark");
  }

  std::cout << "[PASS] ChaCha20 round-trip decryption, invalid-header rejection & secure wipe\n";
}

}  // namespace

int main() {
  testNormalizer();
  testDamerauAndBKTree();

  const bool hasLocalData = std::filesystem::exists("data-src/entities.json") &&
                            std::filesystem::exists("data-src/questions.json") &&
                            std::filesystem::exists("data-src/daily_overs.json");

  if (hasLocalData) {
    const std::string entitiesJson = readFile("data-src/entities.json");
    const std::string questionsJson = readFile("data-src/questions.json");
    const std::string dailyOversJson = readFile("data-src/daily_overs.json");

    testDailyDeterminismAndTiers(entitiesJson, questionsJson, dailyOversJson);
    testResolutionPipeline(entitiesJson, questionsJson);
    testStateMachineOverLifecycle(entitiesJson, questionsJson, dailyOversJson);
    testDifficultyModesAndSeedDeterminism(entitiesJson, questionsJson, dailyOversJson);
    testDrsAbandonAndAuditedPools(entitiesJson, questionsJson, dailyOversJson);
    testCryptoAndEncryptedInit(&entitiesJson, &questionsJson, &dailyOversJson);
  } else {
    // CI fallback when local data-src/ is intentionally gitignored
    assert(std::filesystem::exists("data-src.example/entities.json"));
    assert(std::filesystem::exists("data-src.example/questions.json"));
    assert(std::filesystem::exists("data-src.example/daily_overs.json"));
    testCryptoAndEncryptedInit(nullptr, nullptr, nullptr);
  }

  std::cout << "All C++20 engine tests passed!\n";
  return 0;
}
