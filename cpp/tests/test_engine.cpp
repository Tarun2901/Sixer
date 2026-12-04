#include <cassert>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "../include/bk_tree.hpp"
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

void testDailyDeterminismAndTiers(const std::string& entitiesJson, const std::string& questionsJson) {
  GameEngine e1;
  GameEngine e2;
  assert(e1.init(entitiesJson, questionsJson));
  assert(e2.init(entitiesJson, questionsJson));
  assert(e1.entityCount() >= 100);
  assert(e1.questionCount() >= 21);
  assert(e1.bkTreeSize() > 200);

  e1.startDailyOver(2026, 12, 4);
  e2.startDailyOver(2026, 12, 4);
  const auto s1 = e1.getGameState();
  const auto s2 = e2.getGameState();
  assert(s1.mode == "DAILY_OVER");
  assert(s1.overNumber == 4);
  assert(s1.questionIds.size() == 6);
  assert(s1.questionIds == s2.questionIds);

  GameEngine e3;
  assert(e3.init(entitiesJson, questionsJson));
  e3.startDailyOver(2026, 12, 5);
  assert(e3.getGameState().questionIds != s1.questionIds);

  assert(tierLabelForRuns(0) == "Clean Bowled");
  assert(tierLabelForRuns(1) == "Tap & Run");
  assert(tierLabelForRuns(2) == "Quick Double");
  assert(tierLabelForRuns(3) == "All-Run Three");
  assert(tierLabelForRuns(4) == "Vintage Cut");
  assert(tierLabelForRuns(6) == "Out of the Park");
  std::cout << "[PASS] Deterministic daily seeding & cricket tier labels\n";
}

void testResolutionPipeline(const std::string& entitiesJson) {
  // Build a focused synthetic 6-question set covering specific scenarios deterministically
  auto allQuestions = nlohmann::json::parse(readFile("src/data/questions.json"));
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
  assert(engine.init(entitiesJson, testQs.dump()));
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
    assert(ge.init(entitiesJson, single.dump()));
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
    assert(kochie.runs == 6);
    assert(kochie.tierLabel == "Out of the Park");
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

void testStateMachineOverLifecycle(const std::string& entitiesJson, const std::string& questionsJson) {
  GameEngine engine;
  assert(engine.init(entitiesJson, questionsJson));
  engine.startEndlessNets(42);

  auto snap = engine.getGameState();
  assert(snap.mode == "ENDLESS_NETS");
  assert(!snap.isOverComplete);
  assert(snap.questionIds.size() == 6);

  // Complete all 6 balls via mix of timeout, skip, and missed-sixer inspection
  for (int i = 0; i < 6; ++i) {
    auto gems = engine.getMissedSixers(i);
    assert(gems.size() >= 2);
    auto res = (i % 2 == 0) ? engine.recordTimeout() : engine.recordSkip();
    assert(res.runs == 0);
    assert(res.tierLabel == "Clean Bowled");
    assert(res.animationType == "0");
    bool hasMore = engine.nextBall();
    assert(hasMore == (i < 5));
  }

  snap = engine.getGameState();
  assert(snap.isOverComplete);
  assert(snap.totalRuns == 0);
  assert(snap.results.size() == 6);
  assert(snap.rankTitle == "Tailender");
  assert(snap.shareText.find("Krillion") == std::string::npos);
  assert(snap.shareText.find("SIXER: Endless Nets") != std::string::npos);

  // Test restoreDailyOver persistence
  GameEngine restored;
  assert(restored.init(entitiesJson, questionsJson));
  restored.startDailyOver(2026, 12, 4);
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
  assert(restored.restoreDailyOver(2026, 12, 4, saved.dump()));
  auto rSnap = restored.getGameState();
  assert(rSnap.results.size() == 1);
  assert(rSnap.totalRuns == 6);
  assert(rSnap.currentBallIndex == 1);
  assert(!rSnap.isOverComplete);

  std::cout << "[PASS] 6-ball over lifecycle, missed sixers & state restoration\n";
}

}  // namespace

int main() {
  const std::string entitiesJson = readFile("src/data/entities.json");
  const std::string questionsJson = readFile("src/data/questions.json");

  testNormalizer();
  testDamerauAndBKTree();
  testDailyDeterminismAndTiers(entitiesJson, questionsJson);
  testResolutionPipeline(entitiesJson);
  testStateMachineOverLifecycle(entitiesJson, questionsJson);

  std::cout << "All C++20 engine tests passed!\n";
  return 0;
}
