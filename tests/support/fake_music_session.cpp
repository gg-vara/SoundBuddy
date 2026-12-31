// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Stands in for SoundBuddy.exe --music-session in tests/music_session_test.cpp, without iTunes :
//   fake_music_session play <marker>   listening, one payload, then waits for its input to close and writes <marker> (where the
//                                      real session unsubscribes from iTunes)
//   fake_music_session error           tells why it cannot start
//   fake_music_session crash           listening, then crashes

#include <windows.h>

#include <array>
#include <cstddef>
#include <fstream>
#include <span>
#include <string>
#include <string_view>

#include "src/workers/shout/ShoutPayload.h"
#include "src/workers/shout/win/MusicSession.h"

namespace {

void writeLine(std::string line) {
    line += '\n';
    DWORD written = 0;
    WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), line.data(), static_cast<DWORD>(line.size()), &written, nullptr);
}

}  // namespace

int main(int argc, char** argv) {
    const auto arguments = std::span(argv, static_cast<std::size_t>(argc));
    const std::string_view mode = arguments.size() > 1 ? arguments[1] : "";

    if (mode == "error") {
        writeLine(music_session::errorLine("Cannot connect to iTunes"));
        return 1;
    }

    writeLine(music_session::listeningLine());

    if (mode == "crash") {
        SetErrorMode(SEM_NOGPFAULTERRORBOX);
        RaiseException(EXCEPTION_ACCESS_VIOLATION, 0, 0, nullptr);
    }

    writeLine(
        music_session::payloadLine(
            ShoutPayload { .playing = true,
                           .positionMs = 1200,
                           .duration = 215,
                           .year = 1977,
                           .name = "Heroes",
                           .artist = "David Bowie",
                           .readAt = "2026-03-01T10:00:00.250Z" }
        )
    );

    std::array<char, 64> buffer {};
    DWORD read = 0;
    while (ReadFile(GetStdHandle(STD_INPUT_HANDLE), buffer.data(), static_cast<DWORD>(buffer.size()), &read, nullptr) != 0 && read > 0) {
    }

    if (arguments.size() > 2) std::ofstream { arguments[2] };
    return 0;
}
