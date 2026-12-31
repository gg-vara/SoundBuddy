// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Playhead : when what visitors see of the track has to be corrected

#include <chrono>

#include "Check.h"
#include "src/workers/shout/Playhead.h"

int main() {
    using namespace std::chrono_literals;
    const Playhead::TimePoint start { 1'000'000s };

    Playhead playhead;
    CHECK(!playhead.isOff({ .location = L"", .positionMs = 5000, .readAt = start }), "no track : nothing to correct");
    CHECK(playhead.isOff({ .location = L"a", .positionMs = 0, .readAt = start }), "a track never shouted");

    playhead.shouted({ .location = L"a", .positionMs = 1000, .readAt = start }, /*playing=*/true);
    CHECK(!playhead.isOff({ .location = L"a", .positionMs = 61'000, .readAt = start + 60s }), "playing on");
    CHECK(!playhead.isOff({ .location = L"a", .positionMs = 60'000, .readAt = start + 60s }), "a rounded position");
    CHECK(playhead.isOff({ .location = L"a", .positionMs = 90'000, .readAt = start + 60s }), "jumped forward");
    CHECK(playhead.isOff({ .location = L"a", .positionMs = 0, .readAt = start + 60s }), "jumped back");
    CHECK(playhead.isOff({ .location = L"b", .positionMs = 61'000, .readAt = start + 60s }), "another track");

    // the position of the previous track, told with the next one
    playhead.shouted({ .location = L"b", .positionMs = 215'000, .readAt = start }, /*playing=*/true);
    CHECK(playhead.isOff({ .location = L"b", .positionMs = 1000, .readAt = start + 1s }), "wrong from the start");
    playhead.shouted({ .location = L"b", .positionMs = 1000, .readAt = start + 1s }, /*playing=*/true);
    CHECK(!playhead.isOff({ .location = L"b", .positionMs = 2000, .readAt = start + 2s }), "corrected once");

    playhead.shouted({ .location = L"b", .positionMs = 5000, .readAt = start }, /*playing=*/false);
    CHECK(!playhead.isOff({ .location = L"b", .positionMs = 5000, .readAt = start + 60s }), "paused : it stays");

    return check::summary();
}
