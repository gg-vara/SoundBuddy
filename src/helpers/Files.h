// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#pragma once

#include <filesystem>
#include <string_view>

namespace files {

// writes "content" as the whole of "file", creating its folder. Written aside, then renamed over the previous file :
// an interrupted write never leaves a truncated file
bool replace(const std::filesystem::path& file, std::string_view content);

}  // namespace files
