// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#include "ShoutWatcher.h"

#include "src/helpers/Platform.h"
#include "src/i18n/Translations.h"
#include "src/workers/base/Message.h"
#include "src/workers/base/Wait.h"

#include <chrono>
#include <windows.h>

#include <stop_token>
#include <string>

#include "src/workers/shout/ShoutPayload.h"
#include "win/MusicSession.h"

//
bool ShoutWatcher::_waitForAvailableSession(const std::stop_token& stop) {
    using namespace std::chrono_literals;
    const auto windowName = platform::widen(platform::musicAppName());

    while (!stop.stop_requested()) {
        // search for music app...
        auto* windowHandler = FindWindowW(nullptr, windowName.c_str());

        // if not found, wait and retry
        if (!windowHandler) {
            workers::waitFor(stop, 1s);
            continue;
        }

        // Music App found, store the associated PID
        DWORD currentProcessID = 0;
        const auto success = GetWindowThreadProcessId(windowHandler, &currentProcessID);

        // if cannot fetch, wait and retry
        if (success == 0) {
            workers::waitFor(stop, 1s);
            continue;
        }

        // if has already been ran and iTunes is still the same instance, do not proceed, since it means that the window is shutting down
        // right now.
        if (_previousProcessID != 0 && _previousProcessID == currentProcessID) {
            workers::waitFor(stop, 1s);
            continue;
        }

        // store process ID
        _previousProcessID = currentProcessID;

        //
        return !stop.stop_requested();
    };

    //
    return false;
}

// the session with iTunes runs in a process of its own (see music_session) : a crash of SoundBuddy leaves iTunes cleanly
// unsubscribed, and one of the session does not take SoundBuddy down
void ShoutWatcher::_execWatchSession(const std::stop_token& stop) {
    const auto musicApp = platform::musicAppName();

    _say(i18n::format(i18n::tr("Connecting to %1 ..."), { musicApp }));
    _say(std::string { i18n::tr("Initializing communication...") });

    music_session::run(
        stop, {
                  .onListening = [this, &musicApp] { _say(i18n::format(i18n::tr("Listening to %1 !"), { musicApp })); },
                  .onPayload = [this](const ShoutPayload& payload) { _processPayload(payload); },
                  .onError = [this](const std::string& why) { _say(why, workers::MessageKind::Issue); },
              }
    );
}
