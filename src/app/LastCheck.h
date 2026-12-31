// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#pragma once

#include <filesystem>
#include <optional>

#include "src/app/PageMessages.h"

// What the last check of the library found, kept from a launch to the next beside the report of the tracks left out
namespace ui::last_check {

// nothing if there was none, or if its report is gone
std::optional<page::Library> load(const std::filesystem::path& file, const std::filesystem::path& report);

bool save(const std::filesystem::path& file, const page::Library& library);

}  // namespace ui::last_check
