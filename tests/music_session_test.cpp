// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The session with iTunes in a process of its own (music_session::run), against tests/support/fake_music_session.cpp :
//   music_session_test <fake_music_session.exe>
// Above all, a session ends cleanly when SoundBuddy is killed : where the real one unsubscribes from iTunes, the fake writes a marker

#include <windows.h>

#include <chrono>
#include <cstddef>
#include <cstdio>
#include <filesystem>
#include <mutex>
#include <span>
#include <stop_token>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include "Check.h"
#include "src/workers/shout/ShoutPayload.h"
#include "src/workers/shout/win/MusicSession.h"

using namespace std::chrono_literals;

namespace {

// what a session told
struct Told {
    std::mutex mutex;
    bool listening = false;
    std::vector<ShoutPayload> payloads;
    std::vector<std::string> errors;

    music_session::Events events() {
        return {
            .onListening =
                [this] {
                    const std::scoped_lock lock { mutex };
                    listening = true;
                },
            .onPayload =
                [this](const ShoutPayload& payload) {
                    const std::scoped_lock lock { mutex };
                    payloads.push_back(payload);
                },
            .onError =
                [this](const std::string& why) {
                    const std::scoped_lock lock { mutex };
                    errors.push_back(why);
                },
        };
    }

    std::size_t payloadCount() {
        const std::scoped_lock lock { mutex };
        return payloads.size();
    }
};

std::wstring command(const std::filesystem::path& fake, std::string_view mode, const std::filesystem::path& marker = {}) {
    auto line = L"\"" + fake.wstring() + L"\" " + std::wstring { mode.begin(), mode.end() };
    if (!marker.empty()) line += L" \"" + marker.wstring() + L"\"";
    return line;
}

bool waitFor(const std::filesystem::path& file, std::chrono::milliseconds timeout) {
    for (const auto until = std::chrono::steady_clock::now() + timeout; std::chrono::steady_clock::now() < until;) {
        if (std::filesystem::exists(file)) return true;
        std::this_thread::sleep_for(20ms);
    }
    return std::filesystem::exists(file);
}

// started as a process of its own, killed by the test : what SoundBuddy crashing is to its session
int runAsParent(const std::filesystem::path& fake, const std::filesystem::path& marker) {
    Told told;
    music_session::run(std::stop_token {}, told.events(), command(fake, "play", marker));
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    const auto arguments = std::span(argv, static_cast<std::size_t>(argc));
    if (arguments.size() == 4 && std::string_view { arguments[1] } == "--as-parent") return runAsParent(arguments[2], arguments[3]);
    if (arguments.size() != 2) {
        std::printf("usage : %s <fake_music_session.exe>\n", arguments[0]);
        return 1;
    }

    const std::filesystem::path fake = arguments[1];
    const auto folder = std::filesystem::temp_directory_path() / "soundbuddy-music-session-test";
    std::filesystem::remove_all(folder);
    std::filesystem::create_directories(folder);

    // what the session tells, until a stop ends it : it then sees its input closed
    {
        const auto marker = folder / "stopped";
        Told told;
        std::stop_source stop;
        std::jthread session { [&] { music_session::run(stop.get_token(), told.events(), command(fake, "play", marker)); } };

        for (int i = 0; i < 250 && told.payloadCount() == 0; ++i) std::this_thread::sleep_for(20ms);
        CHECK(told.listening, "listening");
        CHECK(told.payloadCount() == 1, "a payload");
        if (told.payloadCount() == 1) {
            const auto& payload = told.payloads.front();
            CHECK(payload.playing && payload.positionMs == 1200 && payload.duration == 215 && payload.year == 1977, "its numbers");
            CHECK(payload.name == "Heroes" && payload.artist == "David Bowie" && payload.album.empty(), "its texts");
            CHECK(payload.readAt == "2026-03-01T10:00:00.250Z", "when its position was read");
        }

        const auto start = std::chrono::steady_clock::now();
        stop.request_stop();
        session.join();
        CHECK(std::chrono::steady_clock::now() - start < 2s, "a stop ends it quickly");
        CHECK(waitFor(marker, 2s), "the session saw its input closed (where it unsubscribes from iTunes)");
        CHECK(told.errors.empty(), "no error");
    }

    // SoundBuddy killed : Windows closes its end of the pipe, the session sees it the same way
    {
        const auto marker = folder / "orphaned";
        std::wstring parent(std::size_t { 32 } * 1024, L'\0');
        parent.resize(GetModuleFileNameW(nullptr, parent.data(), static_cast<DWORD>(parent.size())));
        auto line = L"\"" + parent + L"\" --as-parent \"" + fake.wstring() + L"\" \"" + marker.wstring() + L"\"";

        STARTUPINFOW startup { .cb = sizeof(STARTUPINFOW) };
        PROCESS_INFORMATION process {};
        const auto started =
            CreateProcessW(nullptr, line.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &startup, &process) != 0;
        CHECK(started, "a parent started");

        if (started) {
            // its session running, then killed as a crash would
            std::this_thread::sleep_for(500ms);
            TerminateProcess(process.hProcess, 3);
            WaitForSingleObject(process.hProcess, INFINITE);
            CloseHandle(process.hThread);
            CloseHandle(process.hProcess);

            CHECK(waitFor(marker, 3s), "its parent killed, the session saw its input closed");
        }
    }

    // a session that cannot start tells why
    {
        Told told;
        music_session::run(std::stop_token {}, told.events(), command(fake, "error"));
        CHECK(!told.listening && told.errors.size() == 1 && told.errors.front() == "Cannot connect to iTunes", "why it cannot start");
    }

    // a session that crashes is told as such, SoundBuddy going on
    {
        Told told;
        music_session::run(std::stop_token {}, told.events(), command(fake, "crash"));
        CHECK(told.listening, "crashing : it had started");
        CHECK(told.errors.size() == 1 && told.errors.front().find("crashed") != std::string::npos, "crashing : told");
    }

    // a program that is not there
    {
        Told told;
        music_session::run(std::stop_token {}, told.events(), command(folder / "missing.exe", "play"));
        CHECK(told.errors.size() == 1, "nothing to start : told");
    }

    std::filesystem::remove_all(folder);
    return check::summary();
}
