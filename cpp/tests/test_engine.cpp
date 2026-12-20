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
  const auto s3 = e3.getGameState();
  assert(s3.questionIds != s1.questionIds);
  // Exclude recent Daily question IDs across consecutive non-curated days
  for (const auto& id : s3.questionIds) {
    assert(std::find(s1.questionIds.begin(), s1.questionIds.end(), id) == s1.questionIds.end());
  }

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
    assert(wrong.message ==
           "Virat Kohli isn't in our list for this prompt — try another or report it!");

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

  // Complete all 6 balls via mix of timeout, skip, and post-settlement missed-sixer inspection
  for (int i = 0; i < 6; ++i) {
    // Anti-leak: future & active-unbowled balls must never expose missed sixers or un-triggered hints
    assert(engine.getMissedSixers(i).empty());
    assert(engine.getDrsHint(i).empty());
    if (i + 1 < 6) {
      assert(engine.getMissedSixers(i + 1).empty());
      assert(engine.getDrsHint(i + 1).empty());
    }
    if (i == 0) {
      engine.markDrsUsedOnCurrentBall();
      auto hint = engine.getDrsHint(i);
      assert(hint.size() >= 12);
    }
    auto res = (i % 2 == 0) ? engine.recordTimeout() : engine.recordSkip();
    assert(res.runs == 0);
    assert(res.tierLabel == "Clean Bowled");
    assert(res.animationType == "0");
    if (i % 2 == 1) {
      assert(res.message == "Left Delivery (Wicket): Clean Bowled!");
    }
    auto gems = engine.getMissedSixers(i);
    assert(gems.size() >= 2);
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

  // Forged restore payloads must be rejected cleanly and reset to 0/36
  {
    GameEngine tampered;
    assert(tampered.init(entitiesJson, questionsJson, dailyOversJson));

    // (a) Forged 99/36 runs
    nlohmann::json forgedRuns = saved;
    forgedRuns[0]["runs"] = 99;
    assert(!tampered.restoreDailyOver(2026, 12, 7, forgedRuns.dump()));
    assert(tampered.getGameState().totalRuns == 0);
    assert(tampered.getGameState().results.empty());

    // (b) Forged runs = 6 bypassing DRS cap of 4
    nlohmann::json forgedDrs = saved;
    forgedDrs[0]["usedDrs"] = true;
    assert(!tampered.restoreDailyOver(2026, 12, 7, forgedDrs.dump()));
    assert(tampered.getGameState().totalRuns == 0);

    // (c) Forged wrong questionId / swapped prompt
    nlohmann::json forgedQid = saved;
    forgedQid[0]["questionId"] = "q_ipl_franchises";
    assert(!tampered.restoreDailyOver(2026, 12, 7, forgedQid.dump()));

    // (d) Forged unknown entityId
    nlohmann::json forgedEnt = saved;
    forgedEnt[0]["entityId"] = "forged_ghost_player";
    assert(!tampered.restoreDailyOver(2026, 12, 7, forgedEnt.dump()));

    // (e) Duplicate entityId across two balls
    const auto dailyQ1 = tampered.getGameState().questionIds.empty()
                             ? ""
                             : restored.getGameState().questionIds[1];
    nlohmann::json dupEnt = nlohmann::json::array({
        {{"questionId", dailyQ0}, {"runs", 6}, {"entityId", "belinda_clark"}, {"reason", "answered"}},
        {{"questionId", dailyQ1}, {"runs", 6}, {"entityId", "belinda_clark"}, {"reason", "answered"}},
    });
    assert(!tampered.restoreDailyOver(2026, 12, 7, dupEnt.dump()));

    // (f) Malformed JSON types must not abort Wasm
    assert(!tampered.restoreDailyOver(2026, 12, 7, "[{\"runs\":\"99\"}]"));
    assert(!tampered.restoreDailyOver(2026, 12, 7, "not json"));
  }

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

void testFuzzyGuardAndInitials(const std::string* entitiesJson,
                               const std::string* questionsJson) {
  // 1. Self-contained synthetic tests (always run, including CI without data-src/)
  {
    const nlohmann::json synEntities = nlohmann::json::array({
        {{"id", "alyssa_healy"},
         {"canonicalName", "Alyssa Healy"},
         {"type", "player"},
         {"aliases", {"Midge Healy"}}},
        {{"id", "ian_healy"},
         {"canonicalName", "Ian Healy"},
         {"type", "player"},
         {"aliases", {"IA Healy"}}},
        {{"id", "sarah_taylor"},
         {"canonicalName", "Sarah Taylor"},
         {"type", "player"},
         {"aliases", nlohmann::json::array()}},
        {{"id", "stafanie_taylor"},
         {"canonicalName", "Stafanie Taylor"},
         {"type", "player"},
         {"aliases", nlohmann::json::array()}},
        {{"id", "zaheer_khan"},
         {"canonicalName", "Zaheer Khan"},
         {"type", "player"},
         {"aliases", {"Zak"}}},
        {{"id", "zahir_khan"},
         {"canonicalName", "Zahir Khan"},
         {"type", "player"},
         {"aliases", nlohmann::json::array()}},
        {{"id", "don_bradman"},
         {"canonicalName", "Sir Don Bradman"},
         {"type", "player"},
         {"aliases", {"Bradman", "Don Bradman"}}},
        {{"id", "ab_de_villiers"},
         {"canonicalName", "AB de Villiers"},
         {"type", "player"},
         {"aliases", {"de Villiers", "A.B. de Villiers"}}},
        {{"id", "muttiah_muralitharan"},
         {"canonicalName", "Muttiah Muralitharan"},
         {"type", "player"},
         {"aliases", {"Muralitharan"}}},
        {{"id", "rahul_dravid"},
         {"canonicalName", "Rahul Dravid"},
         {"type", "coach"},
         {"aliases", {"The Wall"}}},
        {{"id", "virat_kohli"},
         {"canonicalName", "Virat Kohli"},
         {"type", "player"},
         {"aliases", {"Kohli"}}},
        {{"id", "trent_bridge"},
         {"canonicalName", "Trent Bridge"},
         {"type", "ground"},
         {"aliases", {"Nottingham"}}},
        {{"id", "kochi_tuskers"},
         {"canonicalName", "Kochi Tuskers Kerala"},
         {"type", "team"},
         {"aliases", {"Kochi Tuskers"}}},
    });

    auto makeSynQuestions = [&](const std::string& category, const nlohmann::json& answers) {
      nlohmann::json arr = nlohmann::json::array();
      for (int i = 0; i < 6; ++i) {
        arr.push_back({
            {"id", "q_syn_" + std::to_string(i)},
            {"prompt", "Synthetic prompt"},
            {"category", category},
            {"difficulty", "easy"},
            {"answers", answers},
        });
      }
      return arr;
    };

    // (a) Initial+surname & exact-global precedence & Player+Coach shared CLASS_PERSON
    {
      const nlohmann::json personAnswers = {
          {"alyssa_healy", {{"runs", 6}, {"fact", "Alyssa fact."}}},
          {"ian_healy", {{"runs", 3}, {"fact", "Ian fact."}}},
          {"sarah_taylor", {{"runs", 4}, {"fact", "Sarah fact."}}},
          {"stafanie_taylor", {{"runs", 4}, {"fact", "Stafanie fact."}}},
          {"zaheer_khan", {{"runs", 2}, {"fact", "Zaheer fact."}}},
          {"don_bradman", {{"runs", 1}, {"fact", "Don fact."}}},
          {"ab_de_villiers", {{"runs", 2}, {"fact", "ABD fact."}}},
          {"muttiah_muralitharan", {{"runs", 1}, {"fact", "Murali fact."}}},
          {"rahul_dravid", {{"runs", 3}, {"fact", "Dravid fact."}}},
      };
      GameEngine ge;
      assert(ge.init(synEntities.dump(),
                     makeSynQuestions("Players", personAnswers).dump(),
                     "{}"));
      ge.startEndlessNets(111u, "easy");

      // Exact global match beats fuzzy match ("Zahir Khan" != "Zaheer Khan")
      auto zahir = ge.submitAnswer("Zahir Khan");
      assert(zahir.status == "WRONG_FOR_PROMPT");
      assert(zahir.canonicalName == "Zahir Khan");
      assert(zahir.message ==
             "Zahir Khan isn't in our list for this prompt — try another or report it!");

      // "Xyzq Wraman" returns NOT_FOUND rather than guessing Sir Don Bradman
      assert(ge.submitAnswer("Xyzq Wraman").status == "NOT_FOUND");
      assert(ge.submitAnswer("WV Raman").status == "NOT_FOUND");
      assert(ge.submitAnswer("Geoff Lawson").status == "NOT_FOUND");
      // Cross-class fuzzy blocked on Person prompt
      assert(ge.submitAnswer("Trent Bridg").status == "NOT_FOUND");
      assert(ge.submitAnswer("Kochie Tuskers").status == "NOT_FOUND");

      // "Healy" stays AMBIGUOUS while "A. Healy" resolves cleanly to Alyssa Healy
      auto healyAmbig = ge.submitAnswer("Healy");
      assert(healyAmbig.status == "AMBIGUOUS");
      assert(healyAmbig.candidates.size() == 2);

      auto aHealy = ge.submitAnswer("A. Healy");
      assert(aHealy.status == "VALID");
      assert(aHealy.canonicalName == "Alyssa Healy");
      assert(aHealy.wasAutoCorrected == false);

      // "S. Taylor" narrows to the 2 S. Taylors as AMBIGUOUS
      assert(ge.nextBall() == true);
      auto sTaylor = ge.submitAnswer("S. Taylor");
      assert(sTaylor.status == "AMBIGUOUS");
      assert(sTaylor.candidates.size() == 2);

      // "dveilier" -> AB de Villiers, "muralidaran" -> Muttiah Muralitharan
      auto abd = ge.submitAnswer("dveilier");
      assert(abd.status == "VALID");
      assert(abd.canonicalName == "AB de Villiers");
      assert(abd.wasAutoCorrected == true);

      assert(ge.nextBall() == true);
      auto murali = ge.submitAnswer("muralidaran");
      assert(murali.status == "VALID");
      assert(murali.canonicalName == "Muttiah Muralitharan");
      assert(murali.wasAutoCorrected == true);

      // Coach-typed entity ("Rahul Dravid") works on Player prompt (shared CLASS_PERSON)
      assert(ge.nextBall() == true);
      auto dravid = ge.submitAnswer("R. Dravid");
      assert(dravid.status == "VALID");
      assert(dravid.canonicalName == "Rahul Dravid");

      // Leave wording check
      assert(ge.nextBall() == true);
      auto left = ge.recordSkip();
      assert(left.status == "VALID");
      assert(left.runs == 0);
      assert(left.message == "Left Delivery (Wicket): Clean Bowled!");
    }

    // (b) "A. Healy" when ONLY Ian Healy ("IA Healy") is in pool must NOT fuzzy-hit Ian Healy
    {
      const nlohmann::json ianOnlyAnswers = {
          {"ian_healy", {{"runs", 6}, {"fact", "Ian fact."}}},
      };
      GameEngine ge;
      assert(ge.init(synEntities.dump(),
                     makeSynQuestions("Players", ianOnlyAnswers).dump(),
                     "{}"));
      ge.startEndlessNets(222u, "easy");

      auto aHealy = ge.submitAnswer("A. Healy");
      assert(aHealy.status == "WRONG_FOR_PROMPT");
      assert(aHealy.canonicalName == "Alyssa Healy");
      assert(aHealy.message ==
             "Alyssa Healy isn't in our list for this prompt — try another or report it!");

      // DRS max-4 cap on a 6-run pick
      ge.markDrsUsedOnCurrentBall();
      auto ian = ge.submitAnswer("I. Healy");
      assert(ian.status == "VALID");
      assert(ian.canonicalName == "Ian Healy");
      assert(ian.runs == 4);
      assert(ian.tierLabel == "Vintage Cut");
    }

    // (c) Ground prompt blocks Person/Team fuzzy and surname matching, while keeping "Trent Bridg"
    {
      const nlohmann::json groundAnswers = {
          {"trent_bridge", {{"runs", 6}, {"fact", "Trent Bridge fact."}}},
      };
      GameEngine ge;
      assert(ge.init(synEntities.dump(),
                     makeSynQuestions("Grounds", groundAnswers).dump(),
                     "{}"));
      ge.startEndlessNets(333u, "easy");

      assert(ge.submitAnswer("Kholi").status == "NOT_FOUND");
      assert(ge.submitAnswer("muralidaran").status == "NOT_FOUND");
      assert(ge.submitAnswer("Healy").status == "NOT_FOUND");
      assert(ge.submitAnswer("A. Healy").status == "NOT_FOUND");
      assert(ge.submitAnswer("Kochie Tuskers").status == "NOT_FOUND");

      // Exact global Person still reports WRONG_FOR_PROMPT cleanly
      auto exactPerson = ge.submitAnswer("Virat Kohli");
      assert(exactPerson.status == "WRONG_FOR_PROMPT");
      assert(exactPerson.canonicalName == "Virat Kohli");

      auto trent = ge.submitAnswer("Trent Bridg");
      assert(trent.status == "VALID");
      assert(trent.canonicalName == "Trent Bridge");
      assert(trent.wasAutoCorrected == true);
    }

    // (d) Team prompt allows "Kochie Tuskers" -> "Kochi Tuskers Kerala", blocks Person fuzzy
    {
      const nlohmann::json teamAnswers = {
          {"kochi_tuskers", {{"runs", 6}, {"fact", "KTK fact."}}},
      };
      GameEngine ge;
      assert(ge.init(synEntities.dump(),
                     makeSynQuestions("Teams", teamAnswers).dump(),
                     "{}"));
      ge.startEndlessNets(444u, "easy");

      assert(ge.submitAnswer("muralidaran").status == "NOT_FOUND");
      auto ktk = ge.submitAnswer("Kochie Tuskers");
      assert(ktk.status == "VALID");
      assert(ktk.canonicalName == "Kochi Tuskers Kerala");
      assert(ktk.wasAutoCorrected == true);
    }
  }

  // 2. Full data-src assertions when local data-src/ is available
  if (entitiesJson && questionsJson) {
    auto allQuestions = nlohmann::json::parse(*questionsJson);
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
      assert(ge.init(*entitiesJson, arr.dump(), "{}"));
      ge.startEndlessNets(12345u, difficulty);
      return ge;
    };

    // Real data: "A. Healy" -> Alyssa Healy, "Healy" -> AMBIGUOUS, "dveilier" -> AB de Villiers
    {
      auto ge = makePool("q_wk_captains", "easy");
      auto ambig = ge.submitAnswer("Healy");
      assert(ambig.status == "AMBIGUOUS");
      assert(ambig.candidates.size() == 2);

      auto aHealy = ge.submitAnswer("A. Healy");
      assert(aHealy.status == "VALID");
      assert(aHealy.canonicalName == "Alyssa Healy");

      assert(ge.nextBall() == true);
      auto abd = ge.submitAnswer("dveilier");
      assert(abd.status == "VALID");
      assert(abd.canonicalName == "AB de Villiers");
    }

    // Real data: Ian Healy valid, Alyssa Healy NOT valid -> "A. Healy" must NOT hit Ian Healy
    {
      auto ge = makePool("q_test_wk_150_plus", "easy");
      auto aHealy = ge.submitAnswer("A. Healy");
      assert(aHealy.status == "WRONG_FOR_PROMPT");
      assert(aHealy.canonicalName == "Alyssa Healy");

      auto iHealy = ge.submitAnswer("I. Healy");
      assert(iHealy.status == "VALID");
      assert(iHealy.canonicalName == "Ian Healy");
    }

    // Real data: Exact global "Zahir Khan" beats fuzzy "Zaheer Khan"
    {
      auto ge = makePool("q_wc_30_wickets", "easy");
      auto zahir = ge.submitAnswer("Zahir Khan");
      assert(zahir.status == "WRONG_FOR_PROMPT");
      assert(zahir.canonicalName == "Zahir Khan");
    }

    // Real data: Exact known non-members resolve to themselves (never false fuzzy matches),
    // unknown spellings stay NOT_FOUND, and D. Bradman works
    {
      auto ge = makePool("q_test_300", "easy");
      assert(ge.submitAnswer("Xyzq Wraman").status == "NOT_FOUND");
      auto raman = ge.submitAnswer("WV Raman");
      assert(raman.status == "WRONG_FOR_PROMPT");
      assert(raman.canonicalName == "WV Raman");
      auto lawson = ge.submitAnswer("Geoff Lawson");
      assert(lawson.status == "WRONG_FOR_PROMPT");
      assert(lawson.canonicalName == "Geoff Lawson");
      auto robin = ge.submitAnswer("Robin Singh");
      assert(robin.status == "WRONG_FOR_PROMPT");
      assert(robin.canonicalName == "Robin Singh");

      auto bradman = ge.submitAnswer("D. Bradman");
      assert(bradman.status == "VALID");
      assert(bradman.canonicalName == "Sir Don Bradman");
    }

    // Real data: Coach entity Rahul Dravid accepted on Players prompt & Ground blocks Person fuzzy
    {
      auto gePlayers = makePool("q_test_10k", "easy");
      auto dravid = gePlayers.submitAnswer("R. Dravid");
      assert(dravid.status == "VALID");
      assert(dravid.canonicalName == "Rahul Dravid");

      auto geGround = makePool("q_ashes_venues", "easy");
      assert(geGround.submitAnswer("Kholi").status == "NOT_FOUND");
      assert(geGround.submitAnswer("Sharma").status == "NOT_FOUND");
      auto cazalys = geGround.submitAnswer("Cazaly's Stadium");
      assert(cazalys.status == "WRONG_FOR_PROMPT");
      assert(cazalys.canonicalName == "Cazaly's Stadium");
      auto robinOnGround = geGround.submitAnswer("Robin Singh");
      assert(robinOnGround.status == "WRONG_FOR_PROMPT");
      assert(robinOnGround.canonicalName == "Robin Singh");
      auto trent = geGround.submitAnswer("Trent Bridg");
      assert(trent.status == "VALID");
      assert(trent.canonicalName == "Trent Bridge");
    }

    // Real data: Muralitharan, Kochi Tuskers, and DRS max-4 cap on a 6-run pick
    {
      auto geMurali = makePool("q_500_test_wickets", "easy");
      auto murali = geMurali.submitAnswer("muralidaran");
      assert(murali.status == "VALID");
      assert(murali.canonicalName == "Muttiah Muralitharan");

      assert(geMurali.nextBall() == true);
      geMurali.markDrsUsedOnCurrentBall();
      auto walsh = geMurali.submitAnswer("Courtney Walsh");
      assert(walsh.status == "VALID");
      assert(walsh.runs == 4);
      assert(walsh.tierLabel == "Vintage Cut");

      auto geTeam = makePool("q_ipl_franchises", "easy");
      auto ktk = geTeam.submitAnswer("Kochie Tuskers");
      assert(ktk.status == "VALID");
      assert(ktk.canonicalName == "Kochi Tuskers Kerala");
    }

    // Real data (gitignored): load every v1/v2 P0-1 & P0-2 regression pair from data-src/regression_pairs.json
    if (std::filesystem::exists("data-src/regression_pairs.json")) {
      const auto regDoc = nlohmann::json::parse(readFile("data-src/regression_pairs.json"));
      std::size_t acceptChecks = 0;
      for (const auto& entry : regDoc.at("accept_cases")) {
        const std::string qid = entry.at("questionId").get<std::string>();
        for (const auto& ans : entry.at("answers")) {
          auto ge = makePool(qid, "easy");
          auto res = ge.submitAnswer(ans.get<std::string>());
          assert(res.status == "VALID");
          ++acceptChecks;
        }
      }
      assert(acceptChecks >= 40);

      for (const auto& entry : regDoc.at("non_member_exact_cases")) {
        const std::string qid = entry.at("questionId").get<std::string>();
        const std::string input = entry.at("input").get<std::string>();
        const std::string expectedStatus = entry.at("expectedStatus").get<std::string>();
        const std::string expectedCanonical = entry.at("expectedCanonical").get<std::string>();
        auto ge = makePool(qid, "easy");
        auto res = ge.submitAnswer(input);
        assert(res.status == expectedStatus);
        if (!expectedCanonical.empty()) {
          assert(res.canonicalName == expectedCanonical);
        }
      }
    }
  }

  std::cout << "[PASS] Fuzzy guards, initial+surname, global exact precedence & class isolation\n";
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

  const std::string packed = packSxr2PayloadWithKey(
      key, nonce, reinterpret_cast<const uint8_t*>(samplePlain.data()), samplePlain.size(), false);
  assert(packed.size() == kPackedMinBlobBytes + samplePlain.size());
  assert(packed.find("Belinda Clark") == std::string::npos);

  std::string decrypted;
  assert(decryptPackedPayloadWithKey(key, reinterpret_cast<const uint8_t*>(packed.data()),
                                     packed.size(), decrypted));
  assert(decrypted == samplePlain);

  // 2. Invalid magic header, wrong version & truncated payload rejection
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
  assert(!badEngine.initEncrypted("SXR2short"));

  // 3. Verify secureZero scrubs memory buffer
  std::string sensitive = "Belinda Clark secret JSON";
  secureZero(sensitive.data(), sensitive.size());
  for (unsigned char ch : sensitive) {
    assert(ch == 0);
  }

  // 4. When local public/data/sixer.dat + data_key.generated.hpp exist, verify full SXR2 encrypted+gzipped init
  if (entitiesJson && questionsJson && dailyOversJson &&
      std::filesystem::exists("public/data/sixer.dat")) {
    const std::string datBlob = readFile("public/data/sixer.dat");
    assert(datBlob.size() > kPackedMinBlobBytes);
    assert(datBlob[0] == 'S' && datBlob[1] == 'X' && datBlob[2] == 'R' &&
           static_cast<uint8_t>(datBlob[3]) == kPackedFormatVersion);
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

    // Integrity check: bit flip in encrypted blob must fail HMAC verification before decrypting
    std::string tamperedBlob = datBlob;
    tamperedBlob[tamperedBlob.size() - 1] ^= 0x01;
    GameEngine tamperedEngine;
    assert(!tamperedEngine.initEncrypted(tamperedBlob));
  }

  // 5. Independent SXR2 + RFC 1952 GZIP + HMAC + Key-ID test using synthetic test key (works in CI too!)
  {
    const std::array<uint8_t, 32> testKey = {
        0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, 0x80, 0x11, 0x21, 0x31, 0x41, 0x51, 0x61, 0x71, 0x81,
        0x12, 0x22, 0x32, 0x42, 0x52, 0x62, 0x72, 0x82, 0x13, 0x23, 0x33, 0x43, 0x53, 0x63, 0x73, 0x83};
    const std::array<uint8_t, 12> testNonce = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12};
    // Valid gzip stream of '{"hello":"sixer"}' generated with RFC 1952 header + DEFLATE + CRC32 + ISIZE
    const std::array<uint8_t, 37> gzipHello = {
        0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x13, 0xab, 0x56, 0xca,
        0x48, 0xcd, 0xc9, 0xc9, 0x57, 0xb2, 0x52, 0x2a, 0xce, 0xac, 0x48, 0x2d, 0x52,
        0xaa, 0x05, 0x00, 0x36, 0x0e, 0x0c, 0xd5, 0x11, 0x00, 0x00, 0x00};
    std::string plainCheck;
    assert(gunzipData(gzipHello.data(), gzipHello.size(), plainCheck));
    assert(plainCheck == "{\"hello\":\"sixer\"}");

    const std::string packedGz = packSxr2PayloadWithKey(
        testKey, testNonce, gzipHello.data(), gzipHello.size(), true);
    std::string decodedGz;
    assert(decryptPackedPayloadWithKey(
        testKey, reinterpret_cast<const uint8_t*>(packedGz.data()), packedGz.size(), decodedGz));
    assert(decodedGz == "{\"hello\":\"sixer\"}");

    // Wrong key ID rejection
    auto wrongKey = testKey;
    wrongKey[0] ^= 0xff;
    std::string decodedWrong;
    assert(!decryptPackedPayloadWithKey(
        wrongKey, reinterpret_cast<const uint8_t*>(packedGz.data()), packedGz.size(), decodedWrong));

    // Wrong version byte rejection
    std::string badVer = packedGz;
    badVer[3] = 0x01;
    assert(!decryptPackedPayloadWithKey(
        testKey, reinterpret_cast<const uint8_t*>(badVer.data()), badVer.size(), decodedWrong));

    // Corrupted HMAC tag rejection
    std::string badHmac = packedGz;
    badHmac[kPackedHeaderBytes + 5] ^= 0x40;
    assert(!decryptPackedPayloadWithKey(
        testKey, reinterpret_cast<const uint8_t*>(badHmac.data()), badHmac.size(), decodedWrong));
  }

  std::cout << "[PASS] SXR2 ChaCha20+HMAC+GZIP decryption, key-id/version/tamper rejection & secure wipe\n";
}

void testPhase4HardeningAndFailSoftRestore() {
  const std::string entitiesJson = R"json([
    {"id": "p1", "canonicalName": "Player One", "type": "player", "aliases": []},
    {"id": "p2", "canonicalName": "Player Two", "type": "player", "aliases": []},
    {"id": "p_removed", "canonicalName": "Removed Former Player", "type": "player", "aliases": []},
    {"id": "p1", "canonicalName": "Duplicate Should Skip", "type": "player", "aliases": []},
    {"id": "bad_type", "canonicalName": "Invalid Type", "type": "wizard", "aliases": []}
  ])json";
  const std::string questionsJson = R"json([
    {"id": "q1", "prompt": "Question 1", "category": "Players", "difficulty": "medium", "answers": {
      "p1": {"runs": 4, "fact": "Updated tier to 4 runs."},
      "p2": {"runs": 6, "fact": "Valid 6-run tier."},
      "bad_tier": {"runs": 5, "fact": "Invalid tier 5 must be pruned."},
      "orphan_ent": {"runs": 6, "fact": "Orphan entity must be pruned."}
    }},
    {"id": "q2", "prompt": "Question 2", "category": "Players", "difficulty": "medium", "answers": {"p1": {"runs": 1, "fact": "Fact 2."}}},
    {"id": "q3", "prompt": "Question 3", "category": "Players", "difficulty": "medium", "answers": {"p2": {"runs": 2, "fact": "Fact 3."}}},
    {"id": "q4", "prompt": "Question 4", "category": "Players", "difficulty": "medium", "answers": {"p1": {"runs": 3, "fact": "Fact 4."}}},
    {"id": "q5", "prompt": "Question 5", "category": "Players", "difficulty": "medium", "answers": {"p2": {"runs": 4, "fact": "Fact 5."}}},
    {"id": "q6", "prompt": "Question 6", "category": "Players", "difficulty": "medium", "answers": {"p1": {"runs": 6, "fact": "Fact 6."}}},
    {"id": "q1", "prompt": "Duplicate Q1", "category": "Players", "difficulty": "medium", "answers": {"p1": {"runs": 1, "fact": "Dup."}}}
  ])json";
  const std::string dailyJson = R"({"2026-12-18": ["q1", "q2", "q3", "q4", "q5", "q6"]})";

  GameEngine eng;
  assert(eng.init(entitiesJson, questionsJson, dailyJson));
  assert(eng.entityCount() == 3);
  assert(eng.questionCount() == 6);

  // Re-tiered in-pool entity restores with authoritative tier; out-of-pool entities cannot mint 36/36
  const std::string savedRetiered = R"json([
    {"questionId": "q1", "reason": "answered", "entityId": "p1", "runs": 6, "usedDrs": false}
  ])json";
  assert(eng.restoreDailyOver(2026, 12, 18, savedRetiered));
  auto restoredSnap = eng.getGameState();
  assert(restoredSnap.results.size() == 1);
  assert(restoredSnap.results[0].runs == 4);  // Authoritative re-tiered value adopted!

  // Endless restore symmetry works too
  assert(eng.restoreEndlessOver(999u, "medium", "all", R"json([{"reason": "timeout", "runs": 0}])json"));
  assert(eng.getGameState().results.size() == 1);

  // Out-of-pool entity (even if globally valid!) MUST be rejected -> forged 36/36 cannot restore
  assert(!eng.restoreDailyOver(
      2026, 12, 18,
      R"json([{"questionId": "q2", "reason": "answered", "entityId": "p_removed", "runs": 6}])json"));
  assert(eng.getGameState().totalRuns == 0);
  assert(eng.getGameState().results.empty());

  nlohmann::json forged36 = nlohmann::json::array({
      {{"questionId", "q1"}, {"reason", "answered"}, {"entityId", "p_removed"}, {"runs", 6}},
      {{"questionId", "q2"}, {"reason", "answered"}, {"entityId", "p1"}, {"runs", 6}},
      {{"questionId", "q3"}, {"reason", "answered"}, {"entityId", "p2"}, {"runs", 6}},
      {{"questionId", "q4"}, {"reason", "answered"}, {"entityId", "p1"}, {"runs", 6}},
      {{"questionId", "q5"}, {"reason", "answered"}, {"entityId", "p2"}, {"runs", 6}},
      {{"questionId", "q6"}, {"reason", "answered"}, {"entityId", "p_removed"}, {"runs", 6}},
  });
  assert(!eng.restoreDailyOver(2026, 12, 18, forged36.dump()));
  assert(eng.getGameState().totalRuns == 0);
  assert(eng.getGameState().results.empty());

  // Forged runs: 99 or nonexistent entity MUST still fail
  assert(!eng.restoreDailyOver(2026, 12, 18, R"json([{"questionId": "q1", "reason": "answered", "entityId": "p1", "runs": 99}])json"));
  assert(!eng.restoreDailyOver(2026, 12, 18, R"json([{"questionId": "q1", "reason": "answered", "entityId": "forged_fake_id", "runs": 6}])json"));

  // Future ball hint & missed sixers blocked strictly
  eng.startDailyOver(2026, 12, 18);
  assert(eng.getDrsHint(0).empty());  // Must invoke DRS first!
  assert(eng.getDrsHint(1).empty());
  assert(eng.getMissedSixers(0).empty());

  std::cout << "[PASS] Phase 4 JSON type guards, unique IDs, fail-soft restore & anti-leak\n";
}

void testIndexTimeAliasVariants() {
  const std::string entitiesJson = R"json([
    {"id": "gayle", "canonicalName": "Christopher Henry Gayle", "type": "player", "aliases": ["Universe Boss"]},
    {"id": "kallis", "canonicalName": "Jacques Kallis", "type": "player", "aliases": ["Jacques Henry Kallis"]},
    {"id": "wanderers", "canonicalName": "Wanderers Stadium", "type": "ground", "city": "Johannesburg", "aliases": ["Wanderers"]},
    {"id": "old_colony", "canonicalName": "Old Colony Ground (Freetown)", "type": "ground", "city": "Freetown", "aliases": []},
    {"id": "metro", "canonicalName": "Metro Stadium", "type": "ground", "city": "Metro", "aliases": []},
    {"id": "smith_a", "canonicalName": "Alan George Smith", "type": "player", "aliases": []},
    {"id": "smith_b", "canonicalName": "Alan Robert Smith", "type": "player", "aliases": []}
  ])json";
  const std::string questionsJson = R"json([
    {
      "id": "q_players",
      "prompt": "Name a test player.",
      "category": "Players",
      "difficulty": "medium",
      "answers": {
        "gayle": {"runs": 6, "tierLabel": "Out of the Park", "fact": "Test fact for Gayle.", "hint": "Test hint for Gayle."},
        "kallis": {"runs": 4, "tierLabel": "Vintage Cut", "fact": "Test fact for Kallis.", "hint": "Test hint for Kallis."}
      }
    },
    {
      "id": "q_grounds",
      "prompt": "Name a test ground.",
      "category": "Grounds",
      "difficulty": "medium",
      "answers": {
        "wanderers": {"runs": 6, "tierLabel": "Out of the Park", "fact": "Test fact for Wanderers.", "hint": "Test hint for Wanderers."},
        "old_colony": {"runs": 4, "tierLabel": "Vintage Cut", "fact": "Test fact for Old Colony.", "hint": "Test hint for Old Colony."},
        "metro": {"runs": 1, "tierLabel": "Tap & Run", "fact": "Test fact for Metro.", "hint": "Test hint for Metro."}
      }
    },
    {
      "id": "q_smiths",
      "prompt": "Name a player.",
      "category": "Players",
      "difficulty": "medium",
      "answers": {
        "smith_a": {"runs": 1, "tierLabel": "Tap & Run", "fact": "Fact A.", "hint": ""},
        "smith_b": {"runs": 2, "tierLabel": "Quick Double", "fact": "Fact B.", "hint": ""}
      }
    },
    {"id": "q4", "prompt": "Name.", "category": "Players", "difficulty": "medium", "answers": {"gayle": {"runs": 1, "tierLabel": "Tap & Run", "fact": "Fact 4.", "hint": ""}}},
    {"id": "q5", "prompt": "Name.", "category": "Players", "difficulty": "medium", "answers": {"gayle": {"runs": 1, "tierLabel": "Tap & Run", "fact": "Fact 5.", "hint": ""}}},
    {"id": "q6", "prompt": "Name.", "category": "Players", "difficulty": "medium", "answers": {"gayle": {"runs": 1, "tierLabel": "Tap & Run", "fact": "Fact 6.", "hint": ""}}}
  ])json";
  const std::string dailyJson = R"({"2026-12-18": ["q_players", "q_grounds", "q_smiths", "q4", "q5", "q6"]})";

  GameEngine engine;
  assert(engine.init(entitiesJson, questionsJson, dailyJson));
  engine.startDailyOver(2026, 12, 18);

  // Ball 1 (q_players): drop-middle + two-initial variants without fuzzy distortion
  auto r1 = engine.submitAnswer("Christopher Gayle");
  assert(r1.status == "VALID");
  assert(r1.entityId == "gayle");
  assert(!r1.wasAutoCorrected);
  assert(engine.nextBall());

  // Ball 2 (q_grounds): venue + city and venue minus city (safe) and blocking generic remainder
  auto rBadGeneric = engine.submitAnswer("Stadium");
  assert(rBadGeneric.status == "NOT_FOUND");
  auto rWrongCat = engine.submitAnswer("Jacques Henry Kallis");
  assert(rWrongCat.status == "WRONG_FOR_PROMPT");
  assert(rWrongCat.entityId == "kallis");
  auto rWand = engine.submitAnswer("Wanderers Stadium Johannesburg");
  assert(rWand.status == "VALID");
  assert(rWand.entityId == "wanderers");
  assert(!rWand.wasAutoCorrected);
  assert(engine.nextBall());

  // Ball 3 (q_smiths): drop-middle collision "Alan Smith" must NOT blindly pick one player
  auto rColl = engine.submitAnswer("Alan Smith");
  assert(rColl.status != "VALID");
  auto rAlanA = engine.submitAnswer("Alan George Smith");
  assert(rAlanA.status == "VALID");
  assert(rAlanA.entityId == "smith_a");

  // Also test venue-minus-city & JH Kallis on fresh daily over
  engine.startDailyOver(2026, 12, 18);
  auto rKallisInitials = engine.submitAnswer("J. H. Kallis");
  assert(rKallisInitials.status == "VALID");
  assert(rKallisInitials.entityId == "kallis");
  assert(engine.nextBall());

  auto rMinusCity = engine.submitAnswer("Old Colony Ground");
  assert(rMinusCity.status == "VALID");
  assert(rMinusCity.entityId == "old_colony");
  assert(!rMinusCity.wasAutoCorrected);

  std::cout << "[PASS] Index-time alias variants (drop-middle, initials, venue+city, venue-city)\n";
}

void testRegressionPairs(const std::string& entitiesJson,
                         const std::string& questionsJson,
                         const std::string& regressionJson) {
  const auto reg = nlohmann::json::parse(regressionJson);
  const auto qs = nlohmann::json::parse(questionsJson);
  std::unordered_map<std::string, nlohmann::json> qById;
  for (const auto& q : qs) {
    qById.emplace(q.at("id").get<std::string>(), q);
  }

  for (const auto& item : reg.at("accept_cases")) {
    const std::string qId = item.at("questionId").get<std::string>();
    const auto qIt = qById.find(qId);
    assert(qIt != qById.end() && "Missing regression questionId");

    nlohmann::json miniQs = nlohmann::json::array();
    miniQs.push_back(qIt->second);
    nlohmann::json ids = nlohmann::json::array();
    ids.push_back(qId);
    for (int i = 1; i < 6; ++i) {
      nlohmann::json filler = qIt->second;
      std::string fid = qId + "_pad_" + std::to_string(i);
      filler["id"] = fid;
      miniQs.push_back(filler);
      ids.push_back(fid);
    }
    nlohmann::json daily = nlohmann::json::object();
    daily["2026-12-18"] = ids;

    GameEngine eng;
    assert(eng.init(entitiesJson, miniQs.dump(), daily.dump()));
    for (const auto& ans : item.at("answers")) {
      eng.startDailyOver(2026, 12, 18);
      auto res = eng.submitAnswer(ans.get<std::string>());
      if (res.status != "VALID") {
        std::cerr << "REGRESSION ACCEPT FAILED: q=" << qId
                  << " input='" << ans.get<std::string>()
                  << "' status=" << res.status << " msg=" << res.message << "\n";
        assert(false);
      }
    }
  }

  for (const auto& item : reg.at("non_member_exact_cases")) {
    const std::string qId = item.at("questionId").get<std::string>();
    const auto qIt = qById.find(qId);
    assert(qIt != qById.end());

    nlohmann::json miniQs = nlohmann::json::array();
    miniQs.push_back(qIt->second);
    nlohmann::json ids = nlohmann::json::array();
    ids.push_back(qId);
    for (int i = 1; i < 6; ++i) {
      nlohmann::json filler = qIt->second;
      std::string fid = qId + "_pad_" + std::to_string(i);
      filler["id"] = fid;
      miniQs.push_back(filler);
      ids.push_back(fid);
    }
    nlohmann::json daily = nlohmann::json::object();
    daily["2026-12-18"] = ids;

    GameEngine eng;
    assert(eng.init(entitiesJson, miniQs.dump(), daily.dump()));
    eng.startDailyOver(2026, 12, 18);
    auto res = eng.submitAnswer(item.at("input").get<std::string>());
    assert(res.status == item.at("expectedStatus").get<std::string>());
    const std::string expCan = item.value("expectedCanonical", "");
    if (!expCan.empty()) {
      assert(res.canonicalName == expCan);
    }
  }

  std::cout << "[PASS] All v1-v3 P0 regression_pairs verified in C++ engine\n";
}

}  // namespace

int main() {
  testNormalizer();
  testDamerauAndBKTree();
  testIndexTimeAliasVariants();
  testPhase4HardeningAndFailSoftRestore();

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
    testFuzzyGuardAndInitials(&entitiesJson, &questionsJson);
    testCryptoAndEncryptedInit(&entitiesJson, &questionsJson, &dailyOversJson);
    if (std::filesystem::exists("data-src/regression_pairs.json")) {
      testRegressionPairs(entitiesJson, questionsJson, readFile("data-src/regression_pairs.json"));
    }
  } else {
    // CI fallback when local data-src/ is intentionally gitignored
    assert(std::filesystem::exists("data-src.example/entities.json"));
    assert(std::filesystem::exists("data-src.example/questions.json"));
    assert(std::filesystem::exists("data-src.example/daily_overs.json"));
    testFuzzyGuardAndInitials(nullptr, nullptr);
    testCryptoAndEncryptedInit(nullptr, nullptr, nullptr);
  }

  std::cout << "All C++20 engine tests passed!\n";
  return 0;
}
