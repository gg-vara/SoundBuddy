// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#ifdef _WIN32

#include "MusicSession.h"

#include <windows.h>
#include <combaseapi.h>
#include <yyjson.h>

#include <array>
#include <atomic>
#include <cstddef>
#include <exception>
#include <format>
#include <memory>
#include <stop_token>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include "iTunesCOMClient.h"
#include "iTunesSession.h"
#include "src/helpers/CrashReport.h"
#include "src/helpers/Json.h"
#include "src/helpers/Platform.h"
#include "src/helpers/Timestamps.h"
#include "src/logs/Logs.h"
#include "src/workers/shout/ShoutPayload.h"

namespace music_session {

namespace {

// a session asked to stop unsubscribes at once : past this, it is stuck in a call to iTunes
constexpr DWORD quitTimeoutMs = 5000;

// exit codes of an unhandled exception (NTSTATUS errors), rather than the session's own
constexpr DWORD crashExitCodes = 0xC0000000;

using Handle = std::unique_ptr<void, decltype(&CloseHandle)>;

Handle owned(HANDLE handle) {
    return { handle, &CloseHandle };
}

// closed once, by whichever thread gets there first : a stop, or the end of the session
class SharedHandle {
 public:
    explicit SharedHandle(HANDLE handle) :
        _handle(handle) {}
    ~SharedHandle() { close(); }
    SharedHandle(const SharedHandle&) = delete;
    void operator=(const SharedHandle&) = delete;

    void close() {
        if (auto* const handle = _handle.exchange(nullptr)) CloseHandle(handle);
    }

 private:
    std::atomic<HANDLE> _handle;
};

std::wstring inQuotes(const std::wstring& argument) {
    return L"\"" + argument + L"\"";
}

// this executable, keeping to the data folder it was told
std::wstring defaultCommandLine() {
    std::wstring path(std::size_t { 32 } * 1024, L'\0');
    path.resize(GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size())));

    auto line = inQuotes(path) + L" --music-session";
    if (platform::isIsolated()) line += L" --data-dir " + inQuotes(platform::dataDirectory().wstring());
    return line;
}

std::string typedLine(std::string_view type, std::string_view text = {}) {
    const auto doc = json::create();
    auto* const root = yyjson_mut_obj(doc.get());
    yyjson_mut_doc_set_root(doc.get(), root);
    yyjson_mut_obj_add_strncpy(doc.get(), root, "type", type.data(), type.size());
    if (!text.empty()) yyjson_mut_obj_add_strncpy(doc.get(), root, "text", text.data(), text.size());
    return json::write(doc);
}

ShoutPayload payloadOf(yyjson_val* root) {
    const auto text = [root](const char* name) { return std::string { json::string(yyjson_obj_get(root, name)) }; };
    const auto number = [root](const char* name) { return static_cast<int>(json::integer(yyjson_obj_get(root, name))); };

    return ShoutPayload {
        .playing = json::boolean(yyjson_obj_get(root, "playing")),
        .positionMs = number("positionMs"),
        .duration = number("duration"),
        .year = number("year"),
        .fileLocation = text("fileLocation"),
        .name = text("name"),
        .album = text("album"),
        .artist = text("artist"),
        .genre = text("genre"),
        .skippedDate = text("skippedDate"),
        .playedDate = text("playedDate"),
        .readAt = text("readAt"),
    };
}

void dispatch(std::string_view line, const Events& events) {
    const auto doc = json::parse(line);
    auto* const root = json::root(doc);
    const auto type = json::string(yyjson_obj_get(root, "type"));

    if (type == "listening") {
        if (events.onListening) events.onListening();
    } else if (type == "payload") {
        if (events.onPayload) events.onPayload(payloadOf(root));
    } else if (type == "error") {
        if (events.onError) events.onError(std::string { json::string(yyjson_obj_get(root, "text")) });
    } else {
        logs::warning("MusicSession", "Unknown line from the session : {}", line);
    }
}

// what is played, as SoundBuddy shouts it
ShoutPayload payloadOf(const iTunesCOMClient::Snapshot& snapshot) {
    const auto& track = snapshot.track;

    // no current track, shout empty
    if (!track.exists) return ShoutPayload {};

    return ShoutPayload {
        .playing = snapshot.playing,
        .positionMs = snapshot.position.positionMs,
        .duration = track.duration,
        .year = track.year,
        .fileLocation = platform::narrow(snapshot.position.location),
        .name = platform::narrow(track.name),
        .album = platform::narrow(track.album),
        .artist = platform::narrow(track.artist),
        .genre = platform::narrow(track.genre),
        .skippedDate = platform::narrow(track.skippedDate),
        .playedDate = platform::narrow(track.playedDate),
        .readAt = timestamps::utcISO(snapshot.position.readAt),
    };
}

void writeLine(std::string line) {
    line += '\n';
    DWORD written = 0;
    WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), line.data(), static_cast<DWORD>(line.size()), &written, nullptr);
}

}  // namespace

std::string listeningLine() {
    return typedLine("listening");
}

std::string errorLine(std::string_view why) {
    return typedLine("error", why);
}

std::string payloadLine(const ShoutPayload& payload) {
    const auto doc = json::create();
    auto* const root = yyjson_mut_obj(doc.get());
    yyjson_mut_doc_set_root(doc.get(), root);

    const auto text = [&doc, root](const char* name, const std::string& value) {
        yyjson_mut_obj_add_strncpy(doc.get(), root, name, value.data(), value.size());
    };

    yyjson_mut_obj_add_str(doc.get(), root, "type", "payload");
    yyjson_mut_obj_add_bool(doc.get(), root, "playing", payload.playing);
    yyjson_mut_obj_add_int(doc.get(), root, "positionMs", payload.positionMs);
    yyjson_mut_obj_add_int(doc.get(), root, "duration", payload.duration);
    yyjson_mut_obj_add_int(doc.get(), root, "year", payload.year);
    text("fileLocation", payload.fileLocation);
    text("name", payload.name);
    text("album", payload.album);
    text("artist", payload.artist);
    text("genre", payload.genre);
    text("skippedDate", payload.skippedDate);
    text("playedDate", payload.playedDate);
    text("readAt", payload.readAt);

    return json::write(doc);
}

void run(const std::stop_token& stop, const Events& events, std::wstring commandLine) {
    const auto fail = [&events](const std::string& why) {
        if (events.onError) events.onError(why);
    };

    // the pipes, whose ends the session inherits
    SECURITY_ATTRIBUTES inheritable { .nLength = sizeof(SECURITY_ATTRIBUTES), .lpSecurityDescriptor = nullptr, .bInheritHandle = TRUE };
    HANDLE inputRead = nullptr;
    HANDLE inputWrite = nullptr;
    HANDLE outputRead = nullptr;
    HANDLE outputWrite = nullptr;
    if (CreatePipe(&inputRead, &inputWrite, &inheritable, 0) == 0) {
        fail(std::format("No pipe to the session (error {})", GetLastError()));
        return;
    }
    auto sessionInput = owned(inputRead);
    SharedHandle toSession { inputWrite };
    if (CreatePipe(&outputRead, &outputWrite, &inheritable, 0) == 0) {
        fail(std::format("No pipe from the session (error {})", GetLastError()));
        return;
    }
    const auto fromSession = owned(outputRead);
    auto sessionOutput = owned(outputWrite);
    SetHandleInformation(inputWrite, HANDLE_FLAG_INHERIT, 0);
    SetHandleInformation(outputRead, HANDLE_FLAG_INHERIT, 0);

    // only these two are inherited, even by a process another thread starts meanwhile : one keeping the session's input open would
    // keep the session alive
    SIZE_T size = 0;
    InitializeProcThreadAttributeList(nullptr, 1, 0, &size);
    std::vector<std::byte> attributesBuffer(size);
    auto* const attributes = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(attributesBuffer.data());
    InitializeProcThreadAttributeList(attributes, 1, 0, &size);
    std::array<HANDLE, 2> inherited { sessionInput.get(), sessionOutput.get() };
    UpdateProcThreadAttribute(
        attributes, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, static_cast<void*>(inherited.data()), sizeof(HANDLE) * inherited.size(), nullptr,
        nullptr
    );

    STARTUPINFOEXW startup {};
    startup.StartupInfo.cb = sizeof(startup);
    startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
    startup.StartupInfo.hStdInput = sessionInput.get();
    startup.StartupInfo.hStdOutput = sessionOutput.get();
    startup.lpAttributeList = attributes;

    if (commandLine.empty()) commandLine = defaultCommandLine();
    PROCESS_INFORMATION process {};
    const auto started = CreateProcessW(
        nullptr, commandLine.data(), nullptr, nullptr, TRUE, CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT, nullptr, nullptr,
        &startup.StartupInfo, &process
    );
    const auto startError = GetLastError();
    DeleteProcThreadAttributeList(attributes);

    // the session's ends : the pipes now end with the session
    sessionInput.reset();
    sessionOutput.reset();

    if (started == 0) {
        fail(std::format("Cannot start the session (error {})", startError));
        return;
    }
    const auto session = owned(process.hProcess);
    owned(process.hThread).reset();

    // this thread, whose read a stop cancels
    HANDLE self = nullptr;
    DuplicateHandle(GetCurrentProcess(), GetCurrentThread(), GetCurrentProcess(), &self, 0, FALSE, DUPLICATE_SAME_ACCESS);
    const auto selfHandle = owned(self);

    {
        // a stop closes the session's input, which ends it : the read in progress here gets cancelled, else it ends with the session
        const std::stop_callback onStop { stop, [&toSession, self] {
                                             toSession.close();
                                             CancelSynchronousIo(self);
                                         } };

        std::string pending;
        std::array<char, 4096> buffer {};
        DWORD read = 0;
        while (!stop.stop_requested() &&
               ReadFile(fromSession.get(), buffer.data(), static_cast<DWORD>(buffer.size()), &read, nullptr) != 0 && read > 0) {
            pending.append(buffer.data(), read);
            for (auto end = pending.find('\n'); end != std::string::npos; end = pending.find('\n')) {
                dispatch(std::string_view { pending }.substr(0, end), events);
                pending.erase(0, end + 1);
            }
        }
    }

    toSession.close();

    if (WaitForSingleObject(session.get(), quitTimeoutMs) == WAIT_TIMEOUT) {
        logs::warning("MusicSession", "The session did not end within {} ms, terminated", quitTimeoutMs);
        TerminateProcess(session.get(), 1);
        return;
    }

    DWORD exitCode = 0;
    GetExitCodeProcess(session.get(), &exitCode);
    if (exitCode >= crashExitCodes) fail(std::format("The session crashed (0x{:08X}) : see the crashes folder", exitCode));
}

int serve() {
    crash::install(platform::dataDirectory() / "crashes");
    crash::nameThread("music session");

    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

    // SoundBuddy closes its end of the input to stop the session, and so does Windows when SoundBuddy ends, even by crashing
    std::stop_source stopSource;
    std::thread { [stopSource]() mutable {
        crash::nameThread("music session input");
        std::array<char, 64> buffer {};
        DWORD read = 0;
        while (ReadFile(GetStdHandle(STD_INPUT_HANDLE), buffer.data(), static_cast<DWORD>(buffer.size()), &read, nullptr) != 0 &&
               read > 0) {
        }
        stopSource.request_stop();
    } }.detach();

    auto exitCode = 0;
    try {
        // destroyed before COM is : it unsubscribes from iTunes
        iTunesSession session;
        writeLine(listeningLine());
        session.run(stopSource.get_token(), [](const iTunesCOMClient::Snapshot& snapshot) { writeLine(payloadLine(payloadOf(snapshot))); });
    } catch (const std::exception& e) {
        writeLine(errorLine(e.what()));
        exitCode = 1;
    }

    CoUninitialize();
    return exitCode;
}

}  // namespace music_session

#endif
