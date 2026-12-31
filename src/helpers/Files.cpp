// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#include "Files.h"

#include <filesystem>
#include <fstream>
#include <ios>
#include <string_view>
#include <system_error>

namespace files {

bool replace(const std::filesystem::path& file, std::string_view content) {
    std::error_code error;
    std::filesystem::create_directories(file.parent_path(), error);
    if (error) return false;

    auto temporary = file;
    temporary += ".tmp";

    std::ofstream stream { temporary, std::ios::binary | std::ios::trunc };
    stream.write(content.data(), static_cast<std::streamsize>(content.size()));
    stream.close();

    if (stream) std::filesystem::rename(temporary, file, error);
    if (!stream || error) {
        std::filesystem::remove(temporary, error);
        return false;
    }

    return true;
}

}  // namespace files
