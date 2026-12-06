// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#ifdef __APPLE__

#include "CrashReport.h"

#include <pthread.h>

#include <cstdlib>
#include <filesystem>
#include <string>
#include <string_view>

namespace crash {

// macOS writes its own crash reports
void logPreviousReports(const std::filesystem::path& /*directory*/) {}
void install(const std::filesystem::path& /*directory*/) {}

void nameThread(std::string_view name) {
    pthread_setname_np(std::string { name }.c_str());
}

void simulate() {
    std::abort();
}

}  // namespace crash

#endif
