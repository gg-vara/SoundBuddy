// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#include "ShoutPayload.h"

#include <yyjson.h>

#include <string>
#include <string_view>
#include <utility>

#include "src/helpers/Hash.h"
#include "src/helpers/Json.h"
#include "src/helpers/Platform.h"
#include "src/helpers/Timestamps.h"

namespace {

void addString(yyjson_mut_doc* doc, yyjson_mut_val* object, const char* key, const std::string& value) {
    yyjson_mut_obj_add_strncpy(doc, object, key, value.data(), value.size());
}

}  // namespace

std::string ShoutPayload::hasChangedHash() const {
    return std::to_string(static_cast<int>(playing)) + name + album + artist + std::to_string(positionMs) +
           (playedDate >= skippedDate ? playedDate : skippedDate) +
           // still at the same position a while later : visitors saw it move on. To the second, as events may come in bursts
           (playing ? readAt.substr(0, std::string_view { "2011-10-08T07:07:09" }.size()) : std::string {});
}

std::string ShoutPayload::getFileHash() const {
    //
    if (fileLocation.empty()) {
        return {};
    }

    //
    return hash::md5File(platform::fromUtf8(fileLocation));
}

ShoutJSONParsingResult ShoutPayload::toJSON() const {
    auto audioFileHash = getFileHash();
    const auto isEmptyShout = audioFileHash.empty();

    const auto doc = json::create();
    auto* const obj = yyjson_mut_obj(doc.get());
    yyjson_mut_doc_set_root(doc.get(), obj);

    // Important ! we should not use local time, only UTC+0 !
    // From when the position was read, as hashing the file above takes a while
    const auto date = readAt.empty() ? timestamps::utcISO() : readAt;
    yyjson_mut_obj_add_strncpy(doc.get(), obj, "date", date.data(), date.size());

    if (!isEmptyShout) {
        addString(doc.get(), obj, "name", name);
        addString(doc.get(), obj, "album", album);
        addString(doc.get(), obj, "artist", artist);
        addString(doc.get(), obj, "genre", genre);
        yyjson_mut_obj_add_int(doc.get(), obj, "duration", duration);
        yyjson_mut_obj_add_int(doc.get(), obj, "playerPositionMS", positionMs);
        yyjson_mut_obj_add_bool(doc.get(), obj, "playerState", playing);
        yyjson_mut_obj_add_int(doc.get(), obj, "year", year);
        addString(doc.get(), obj, "md5", audioFileHash);
    }

    return { .json = json::write(doc), .audioFileHash = std::move(audioFileHash), .isEmpty = isEmptyShout };
}
