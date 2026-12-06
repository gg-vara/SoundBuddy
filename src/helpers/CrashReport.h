// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#pragma once

#include <filesystem>
#include <string_view>

// What a crash leaves for its diagnosis, in a folder of its own : a report (the exception, the thread, the stack as module+offset
// pairs, which scripts/symbolize-crash.sh reads back as functions and lines) and a minidump.
// Windows only : macOS writes its own crash reports (Console, ~/Library/Logs/DiagnosticReports)
namespace crash {

// the reports previous runs left there, written to the log : only the latest few crashes are kept
void logPreviousReports(const std::filesystem::path& directory);

// from now on, a crash or std::terminate writes there
void install(const std::filesystem::path& directory);

// names the calling thread, as crash reports, debuggers and profilers show it
void nameThread(std::string_view name);

// for tests (--simulate-crash) : an access violation, in a thread named "simulated crash"
[[noreturn]] void simulate();

}  // namespace crash
