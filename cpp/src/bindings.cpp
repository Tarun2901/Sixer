#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <cstdint>
#include <string>

#include "crypto.hpp"
#include "game_engine.hpp"

using namespace emscripten;

namespace {

bool initEncryptedFromUint8Array(sixer::GameEngine& engine, const val& bytes) {
  if (bytes.isUndefined() || bytes.isNull()) return false;
  const unsigned len = bytes["byteLength"].as<unsigned>();
  if (len < sixer::kPackedMinBlobBytes) return false;

  std::string blob(len, '\0');
  val memoryView(typed_memory_view(len, reinterpret_cast<const uint8_t*>(blob.data())));
  memoryView.call<void>("set", bytes);

  const bool ok = engine.initEncrypted(blob);
  sixer::secureZero(blob.data(), blob.size());
  return ok;
}

}  // namespace

EMSCRIPTEN_BINDINGS(sixer_engine) {
  value_object<sixer::BallResult>("BallResult")
      .field("ballIndex", &sixer::BallResult::ballIndex)
      .field("questionId", &sixer::BallResult::questionId)
      .field("prompt", &sixer::BallResult::prompt)
      .field("category", &sixer::BallResult::category)
      .field("runs", &sixer::BallResult::runs)
      .field("tierLabel", &sixer::BallResult::tierLabel)
      .field("entityId", &sixer::BallResult::entityId)
      .field("canonicalName", &sixer::BallResult::canonicalName)
      .field("fact", &sixer::BallResult::fact)
      .field("autoCorrectedFrom", &sixer::BallResult::autoCorrectedFrom)
      .field("reason", &sixer::BallResult::reason)
      .field("usedDrs", &sixer::BallResult::usedDrs);

  value_object<sixer::AmbiguousCandidate>("AmbiguousCandidate")
      .field("entityId", &sixer::AmbiguousCandidate::entityId)
      .field("canonicalName", &sixer::AmbiguousCandidate::canonicalName);

  value_object<sixer::SubmissionResult>("SubmissionResult")
      .field("status", &sixer::SubmissionResult::status)
      .field("runs", &sixer::SubmissionResult::runs)
      .field("tierLabel", &sixer::SubmissionResult::tierLabel)
      .field("entityId", &sixer::SubmissionResult::entityId)
      .field("canonicalName", &sixer::SubmissionResult::canonicalName)
      .field("matchedInput", &sixer::SubmissionResult::matchedInput)
      .field("wasAutoCorrected", &sixer::SubmissionResult::wasAutoCorrected)
      .field("fact", &sixer::SubmissionResult::fact)
      .field("animationType", &sixer::SubmissionResult::animationType)
      .field("message", &sixer::SubmissionResult::message)
      .field("candidates", &sixer::SubmissionResult::candidates);

  value_object<sixer::MissedSixer>("MissedSixer")
      .field("entityId", &sixer::MissedSixer::entityId)
      .field("canonicalName", &sixer::MissedSixer::canonicalName)
      .field("fact", &sixer::MissedSixer::fact);

  value_object<sixer::GameStateSnapshot>("GameStateSnapshot")
      .field("mode", &sixer::GameStateSnapshot::mode)
      .field("difficulty", &sixer::GameStateSnapshot::difficulty)
      .field("categoryFilter", &sixer::GameStateSnapshot::categoryFilter)
      .field("timeLimitSeconds", &sixer::GameStateSnapshot::timeLimitSeconds)
      .field("seed", &sixer::GameStateSnapshot::seed)
      .field("dateKey", &sixer::GameStateSnapshot::dateKey)
      .field("overNumber", &sixer::GameStateSnapshot::overNumber)
      .field("currentBallIndex", &sixer::GameStateSnapshot::currentBallIndex)
      .field("totalRuns", &sixer::GameStateSnapshot::totalRuns)
      .field("isOverComplete", &sixer::GameStateSnapshot::isOverComplete)
      .field("currentQuestionId", &sixer::GameStateSnapshot::currentQuestionId)
      .field("currentPrompt", &sixer::GameStateSnapshot::currentPrompt)
      .field("currentCategory", &sixer::GameStateSnapshot::currentCategory)
      .field("questionIds", &sixer::GameStateSnapshot::questionIds)
      .field("results", &sixer::GameStateSnapshot::results)
      .field("rankTitle", &sixer::GameStateSnapshot::rankTitle)
      .field("rankSubtitle", &sixer::GameStateSnapshot::rankSubtitle)
      .field("shareText", &sixer::GameStateSnapshot::shareText);

  register_vector<std::string>("StringList");
  register_vector<sixer::AmbiguousCandidate>("AmbiguousCandidateList");
  register_vector<sixer::BallResult>("BallResultList");
  register_vector<sixer::MissedSixer>("MissedSixerList");

  class_<sixer::GameEngine>("GameEngine")
      .constructor<>()
      .function("initEncrypted", &initEncryptedFromUint8Array)
      .function("startDailyOver", &sixer::GameEngine::startDailyOver)
      .function("restoreDailyOver", &sixer::GameEngine::restoreDailyOver)
      .function("startEndlessNets", &sixer::GameEngine::startEndlessNets)
      .function("startEndlessNetsFiltered", &sixer::GameEngine::startEndlessNetsFiltered)
      .function("restoreEndlessOver", &sixer::GameEngine::restoreEndlessOver)
      .function("submitAnswer", &sixer::GameEngine::submitAnswer)
      .function("recordTimeout", &sixer::GameEngine::recordTimeout)
      .function("recordSkip", &sixer::GameEngine::recordSkip)
      .function("markDrsUsedOnCurrentBall", &sixer::GameEngine::markDrsUsedOnCurrentBall)
      .function("abandonOver", &sixer::GameEngine::abandonOver)
      .function("nextBall", &sixer::GameEngine::nextBall)
      .function("getGameState", &sixer::GameEngine::getGameState)
      .function("getCuratedDailyDates", &sixer::GameEngine::getCuratedDailyDates)
      .function("getMissedSixers", &sixer::GameEngine::getMissedSixers)
      .function("getDrsHint", &sixer::GameEngine::getDrsHint)
      .function("getShareText", &sixer::GameEngine::getShareText)
      .function("entityCount", &sixer::GameEngine::entityCount)
      .function("questionCount", &sixer::GameEngine::questionCount)
      .function("bkTreeSize", &sixer::GameEngine::bkTreeSize);
}
