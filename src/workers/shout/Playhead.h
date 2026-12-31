// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#pragma once

#include <chrono>
#include <cstdlib>
#include <string>
#include <utility>

// Where a visitor sees the track, from the last shout : its position when read, moving on since if playing.
// The music app may tell a wrong position while it changes track, and says nothing when the user jumps within one
class Playhead {
 public:
    // the clock shouts are dated with, which visitors count from
    using TimePoint = std::chrono::system_clock::time_point;

    struct Position {
        std::wstring location;  // of the track's file, empty if unknown
        int positionMs = 0;
        TimePoint readAt;
    };

    void shouted(Position position, bool playing) {
        _shouted = std::move(position);
        _playing = playing;
    }

    // whether "actual" is another track, or too far from what visitors see
    bool isOff(const Position& actual) const {
        if (actual.location.empty()) return false;
        if (actual.location != _shouted.location) return true;

        const auto elapsed = std::chrono::duration_cast<std::chrono::milliseconds>(actual.readAt - _shouted.readAt).count();
        const auto seen = _shouted.positionMs + (_playing ? elapsed : 0);
        return std::abs(actual.positionMs - seen) > toleranceMs;
    }

 private:
    // positions are read at each second or so, and the music app may round them
    static constexpr long long toleranceMs = 2000;

    Position _shouted;
    bool _playing = false;
};
