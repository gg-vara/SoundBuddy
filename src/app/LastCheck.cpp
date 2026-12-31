// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#include "LastCheck.h"

#include <yyjson.h>

#include <filesystem>
#include <fstream>
#include <ios>
#include <iterator>
#include <optional>
#include <string>
#include <system_error>

#include "src/app/PageMessages.h"
#include "src/helpers/Files.h"
#include "src/helpers/Json.h"

namespace ui::last_check {

namespace {

constexpr const char* tracks = "tracks";
constexpr const char* leftOut = "leftOut";
constexpr const char* sent = "sent";
constexpr const char* checkedAt = "checkedAt";

}  // namespace

std::optional<page::Library> load(const std::filesystem::path& file, const std::filesystem::path& report) {
    std::ifstream stream { file, std::ios::binary };
    if (!stream) return std::nullopt;
    const std::string content { std::istreambuf_iterator<char>(stream), std::istreambuf_iterator<char>() };

    const auto doc = json::parse(content);
    auto* const root = json::root(doc);
    for (const auto* const count : { tracks, leftOut, checkedAt }) {
        if (!yyjson_is_uint(yyjson_obj_get(root, count))) return std::nullopt;
    }

    const page::Library library {
        .tracks = yyjson_get_uint(yyjson_obj_get(root, tracks)),
        .leftOut = yyjson_get_uint(yyjson_obj_get(root, leftOut)),
        .sent = json::boolean(yyjson_obj_get(root, sent)),
        .checkedAt = json::integer(yyjson_obj_get(root, checkedAt)),
    };

    std::error_code error;
    if (library.leftOut > 0 && !std::filesystem::exists(report, error)) return std::nullopt;
    return library;
}

bool save(const std::filesystem::path& file, const page::Library& library) {
    const auto doc = json::create();
    if (!doc) return false;

    auto* const root = yyjson_mut_obj(doc.get());
    yyjson_mut_doc_set_root(doc.get(), root);
    yyjson_mut_obj_add_uint(doc.get(), root, tracks, library.tracks);
    yyjson_mut_obj_add_uint(doc.get(), root, leftOut, library.leftOut);
    yyjson_mut_obj_add_bool(doc.get(), root, sent, library.sent);
    yyjson_mut_obj_add_int(doc.get(), root, checkedAt, library.checkedAt);

    const auto text = json::write(doc);
    return !text.empty() && files::replace(file, text);
}

}  // namespace ui::last_check
