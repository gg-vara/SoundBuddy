// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#ifdef _WIN32

#pragma once

#include <functional>
#include <stop_token>
#include <string>
#include <string_view>

#include "src/workers/shout/ShoutPayload.h"

// The session with iTunes (COM, see iTunesSession), in a process of its own : SoundBuddy.exe --music-session.
// When SoundBuddy ends, even by crashing, Windows closes its end of the pipe to the session's standard input : the session then
// unsubscribes from iTunes and quits, where a crash in-process left iTunes holding the dead subscription for minutes.
// The session tells what happens on its standard output, one JSON object per line
namespace music_session {

struct Events {
    std::function<void()> onListening;                   // subscribed to iTunes
    std::function<void(const ShoutPayload&)> onPayload;  // what is played, on every play / stop and jump
    std::function<void(const std::string&)> onError;     // why the session could not start, or go on
};

// parent side : runs "commandLine" (by default, this executable with --music-session) until its session ends, or a stop is
// requested on "stop", which ends it too. Blocking : events are called on the calling thread
void run(const std::stop_token& stop, const Events& events, std::wstring commandLine = {});

// child side, the --music-session process : its exit code
int serve();

// the lines the session writes
std::string listeningLine();
std::string payloadLine(const ShoutPayload& payload);
std::string errorLine(std::string_view why);

}  // namespace music_session

#endif
