// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#include <stop_token>
#ifdef _WIN32

#include "iTunesSession.h"

iTunesSession::iTunesSession() :
    _client([this](iTunesCOMClient::Event event) {
        if (event == iTunesCOMClient::Event::AboutToQuit) {
            _quitting = true;
        } else {
            _playerStateChanged = true;
        }
    }) {}

void iTunesSession::run(const std::stop_token& stop, const OnSnapshot& onSnapshot) {
    // a stop wakes the wait for messages up, with an empty message to this thread
    const auto threadId = GetCurrentThreadId();
    const std::stop_callback wakeUp(stop, [threadId] { PostThreadMessageW(threadId, WM_NULL, 0, 0); });

    _tell(onSnapshot);

    auto nextPolling = GetTickCount64() + pollingIntervalMs;

    while (!stop.stop_requested() && !_quitting) {
        // events may also be delivered while calling iTunes, so they are checked on every iteration
        if (_playerStateChanged) {
            _playerStateChanged = false;
            _tell(onSnapshot);
            continue;
        }

        // wait for messages (which deliver events) or the next polling
        const auto now = GetTickCount64();
        const auto wait = static_cast<DWORD>(nextPolling > now ? nextPolling - now : 0);

        if (MsgWaitForMultipleObjectsEx(0, nullptr, wait, QS_ALLINPUT, MWMO_INPUTAVAILABLE) != WAIT_TIMEOUT) {
            _dispatchMessages();
            continue;
        }

        nextPolling = GetTickCount64() + pollingIntervalMs;

        if (_playhead.isOff(_client.playingPosition())) {
            _tell(onSnapshot);
        }
    }
}

void iTunesSession::_tell(const OnSnapshot& onSnapshot) {
    const auto snapshot = _client.snapshot();
    _playhead.shouted(snapshot.position, snapshot.playing);
    onSnapshot(snapshot);
}

void iTunesSession::_dispatchMessages() {
    MSG message;
    while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE) != 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
}

#endif
