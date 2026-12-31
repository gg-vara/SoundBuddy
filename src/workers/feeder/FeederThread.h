// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#pragma once

#include <atomic>
#include <cstddef>
#include <functional>
#include <stop_token>
#include <string>
#include <thread>

#include "src/settings/AppSettings.h"
#include "src/workers/base/Message.h"

// Exports the music library (JSON), then uploads it to the platform (compressed) if asked to, on its own thread
class FeederThread {
 public:
    // checking stays on this computer
    enum class Goal { Check, Send };

    // what the export found
    struct LibraryCounts {
        std::size_t tracks = 0;   // exported
        std::size_t leftOut = 0;  // missing metadata
    };

    // called on the feeder's thread
    struct Callbacks {
        workers::MessageSink onMessage;
        std::function<void(const LibraryCounts&)> onFilesGenerated;  // library export and warnings written
        std::function<void()> onSending;                             // the upload starts
        std::function<void()> onSent;                                // the platform has the library
        std::function<void(const std::string& why)> onFailed;        // translated, also told as a message
        std::function<void()> onFinished;
    };

    // starts right away
    FeederThread(AppSettings::ConnectivityInfos connectivityInfos, Goal goal, Callbacks callbacks);

    // stops : an upload in progress is aborted, a library export in progress finishes first
    ~FeederThread();

    bool isRunning() const;

 private:
    const AppSettings::ConnectivityInfos _connectivityInfos;
    const Goal _goal;
    const Callbacks _callbacks;
    std::atomic<bool> _running { true };

    // declared last : started once the members it uses are initialized, stopped and joined first
    std::jthread _worker;

    void _run(const std::stop_token& stop);
    void _feed(const std::stop_token& stop);
    void _say(std::string text, workers::MessageKind kind = workers::MessageKind::Standard);
};
