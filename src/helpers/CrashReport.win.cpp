// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#ifdef _WIN32

#include "CrashReport.h"

#include <windows.h>
#include <dbghelp.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cstddef>
#include <cstdio>
#include <cstdlib>
#include <cwchar>
#include <exception>
#include <filesystem>
#include <fstream>
#include <ios>
#include <iterator>
#include <set>
#include <sstream>
#include <string>
#include <string_view>
#include <system_error>
#include <thread>

#include "src/helpers/Platform.h"
#include "src/logs/Logs.h"
#include "version.h"

namespace crash {

namespace {

// crashes kept : their report and minidump
constexpr std::size_t keptCrashes = 5;
constexpr int maxFrames = 64;

// a report not yet written to the log, which the next start does
constexpr std::wstring_view newReportSuffix = L".new.txt";

// a report, written in a buffer of its own : a crash may come from a corrupted heap
class Report {
 public:
    // as it is : not a format, which could only be a literal along with what it formats
    void add(const char* text) { add("%s", text); }

    template <typename... Args>
    void add(const char* format, Args... args) {
        if (_length + 1 >= _text.size()) return;
        const auto written = std::snprintf(_text.data() + _length, _text.size() - _length, format, args...);
        if (written > 0) _length = std::min(_text.size() - 1, _length + static_cast<std::size_t>(written));
    }

    const char* data() const { return _text.data(); }
    std::size_t size() const { return _length; }

 private:
    std::array<char, std::size_t { 16 } * 1024> _text {};
    std::size_t _length = 0;
};

// prepared at install, outside of any stack : the handler, called by Windows, has no other way to reach it
struct State {
    std::array<wchar_t, MAX_PATH> directory {};
    std::atomic_flag crashing = ATOMIC_FLAG_INIT;  // only the first crashing thread reports
    Report report;
};

State state;  // NOLINT(cppcoreguidelines-avoid-non-const-global-variables) : see State

// "SoundBuddy.exe+0x45b2e" : the offset in its module, the same whatever the address it was loaded at
void addFrame(DWORD64 address) {
    auto& report = state.report;
    HMODULE module = nullptr;
    std::array<wchar_t, MAX_PATH> path {};
    const auto flags = GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT;
    // the module is looked up by an address in it, passed as its name
    const auto* const inModule = reinterpret_cast<LPCWSTR>(address);  // NOLINT(performance-no-int-to-ptr)

    if (GetModuleHandleExW(flags, inModule, &module) == 0 || GetModuleFileNameW(module, path.data(), MAX_PATH) == 0) {
        report.add("  0x%llx\n", static_cast<unsigned long long>(address));
        return;
    }

    const wchar_t* name = std::wcsrchr(path.data(), L'\\');
    name = name != nullptr ? name + 1 : path.data();
    report.add("  %ls+0x%llx\n", name, static_cast<unsigned long long>(address - reinterpret_cast<DWORD64>(module)));
}

// from where it crashed, through the unwind tables of each module (.pdata)
void addStack(CONTEXT context) {
    state.report.add("stack :\n");
#if defined(__x86_64__) || defined(_M_X64)
    for (int i = 0; i < maxFrames && context.Rip != 0; ++i) {
        addFrame(context.Rip);

        DWORD64 imageBase = 0;
        auto* const function = RtlLookupFunctionEntry(context.Rip, &imageBase, nullptr);
        if (function == nullptr) {
            // a function without frame : its return address is on top of the stack
            context.Rip = *reinterpret_cast<const DWORD64*>(context.Rsp);  // NOLINT(performance-no-int-to-ptr)
            context.Rsp += sizeof(DWORD64);
        } else {
            void* handlerData = nullptr;
            DWORD64 establisherFrame = 0;
            RtlVirtualUnwind(UNW_FLAG_NHANDLER, imageBase, context.Rip, function, &context, &handlerData, &establisherFrame, nullptr);
        }
    }
#endif
}

void addThread() {
    PWSTR name = nullptr;
    if (SUCCEEDED(GetThreadDescription(GetCurrentThread(), &name)) && name != nullptr && *name != L'\0') {
        state.report.add("thread : %lu \"%ls\"\n", GetCurrentThreadId(), name);
    } else {
        state.report.add("thread : %lu\n", GetCurrentThreadId());
    }
    if (name != nullptr) LocalFree(name);
}

// what an access violation tried, from its first parameter
const char* accessOf(ULONG_PTR operation) {
    if (operation == 0) return "reading";
    if (operation == 1) return "writing";
    return "executing";
}

void addException(const EXCEPTION_RECORD& exception) {
    state.report.add("exception : 0x%08lX, at :\n", exception.ExceptionCode);
    addFrame(reinterpret_cast<DWORD64>(exception.ExceptionAddress));

    if (exception.ExceptionCode == EXCEPTION_ACCESS_VIOLATION && exception.NumberParameters >= 2) {
        state.report.add(
            "access violation, %s 0x%llx\n", accessOf(exception.ExceptionInformation[0]),
            static_cast<unsigned long long>(exception.ExceptionInformation[1])
        );
    }
}

void writeFile(const std::wstring& path, const char* data, std::size_t size) {
    auto* const file = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) return;
    DWORD written = 0;
    WriteFile(file, data, static_cast<DWORD>(size), &written, nullptr);
    CloseHandle(file);
}

void writeMinidump(const std::wstring& path, EXCEPTION_POINTERS* exception) {
    auto* const file = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) return;

    MINIDUMP_EXCEPTION_INFORMATION information { .ThreadId = GetCurrentThreadId(),
                                                 .ExceptionPointers = exception,
                                                 .ClientPointers = FALSE };

    // threads, their stacks, and the memory their pointers reach : enough to read the variables of a crash, at a few MB.
    // MINIDUMP_TYPE is a set of flags
    // NOLINTNEXTLINE(clang-analyzer-optin.core.EnumCastOutOfRange)
    const auto type = static_cast<MINIDUMP_TYPE>(MiniDumpWithThreadInfo | MiniDumpWithIndirectlyReferencedMemory);
    MiniDumpWriteDump(
        GetCurrentProcess(), GetCurrentProcessId(), file, type, exception != nullptr ? &information : nullptr, nullptr, nullptr
    );
    CloseHandle(file);
}

// "exception" is null on std::terminate, "what" telling why
void writeReport(EXCEPTION_POINTERS* exception, const char* what) {
    SYSTEMTIME now {};
    GetLocalTime(&now);

    std::array<wchar_t, MAX_PATH> name {};
    std::swprintf(
        name.data(), name.size(), L"%ls\\crash-%04u%02u%02u-%02u%02u%02u", state.directory.data(), now.wYear, now.wMonth, now.wDay,
        now.wHour, now.wMinute, now.wSecond
    );
    const std::wstring base { name.data() };

    auto& report = state.report;
    report.add("%s %s crashed\n", APP_NAME, APP_CURRENT_VERSION);
    if (what != nullptr) report.add("%s\n", what);
    addThread();

    if (exception != nullptr) {
        addException(*exception->ExceptionRecord);
        addStack(*exception->ContextRecord);
    } else {
        CONTEXT context {};
        RtlCaptureContext(&context);
        addStack(context);
    }

    // the report first : the minidump may fail where the report did not
    writeFile(base + std::wstring { newReportSuffix }, report.data(), report.size());
    writeMinidump(base + L".dmp", exception);
}

LONG WINAPI onUnhandledException(EXCEPTION_POINTERS* exception) {
    if (!state.crashing.test_and_set()) writeReport(exception, nullptr);

    // Windows still records it (Event Viewer, Windows Error Reporting)
    return EXCEPTION_CONTINUE_SEARCH;
}

[[noreturn]] void onTerminate() {
    if (!state.crashing.test_and_set()) {
        std::string what = "std::terminate";
        try {
            if (const auto current = std::current_exception()) std::rethrow_exception(current);
        } catch (const std::exception& e) {
            what += std::string { ", uncaught exception : " } + e.what();
        } catch (...) {
            what += ", uncaught exception";
        }
        writeReport(nullptr, what.c_str());
    }
    std::abort();
}

std::string readFile(const std::filesystem::path& path) {
    const std::ifstream file { path, std::ios::binary };
    std::ostringstream content;
    content << file.rdbuf();
    return content.str();
}

// the reports the previous runs left, into the log, which tells them to whoever reads it
void logNewReports(const std::filesystem::path& directory) {
    std::error_code error;
    for (const auto& entry : std::filesystem::directory_iterator { directory, error }) {
        const auto name = entry.path().filename().wstring();
        if (!name.ends_with(newReportSuffix)) continue;

        logs::error("Crash", "A previous run crashed ({}) :\n{}", platform::narrow(name), readFile(entry.path()));

        auto logged = entry.path();
        logged.replace_filename(name.substr(0, name.size() - newReportSuffix.size()) + L".txt");
        std::filesystem::rename(entry.path(), logged, error);
    }
}

// only the latest crashes : their names sort as their dates
void prune(const std::filesystem::path& directory) {
    std::error_code error;
    std::set<std::wstring> crashes;
    for (const auto& entry : std::filesystem::directory_iterator { directory, error }) {
        const auto name = entry.path().filename().wstring();
        if (name.starts_with(L"crash-")) crashes.insert(name.substr(0, name.find(L'.')));
    }

    if (crashes.size() <= keptCrashes) return;

    auto last = crashes.begin();
    std::advance(last, crashes.size() - keptCrashes);
    for (auto crash = crashes.begin(); crash != last; ++crash) {
        for (const auto* const extension : { L".txt", L".new.txt", L".dmp" }) {
            std::filesystem::remove(directory / (*crash + extension), error);
        }
    }
}

}  // namespace

void logPreviousReports(const std::filesystem::path& directory) {
    logNewReports(directory);
    prune(directory);
}

void install(const std::filesystem::path& directory) {
    std::error_code error;
    std::filesystem::create_directories(directory, error);

    const auto path = directory.wstring();
    if (path.size() >= state.directory.size()) {
        logs::warning("Crash", "Crash reports are not written : {} is too long a path", platform::narrow(path));
        return;
    }
    std::ranges::copy(path, state.directory.begin());

    SetUnhandledExceptionFilter(&onUnhandledException);
    std::set_terminate(&onTerminate);
}

void nameThread(std::string_view name) {
    SetThreadDescription(GetCurrentThread(), platform::widen(name).c_str());
}

void simulate() {
    // no "stopped working" dialog : a test waits for the process to end
    SetErrorMode(GetErrorMode() | SEM_NOGPFAULTERRORBOX);

    std::thread { [] {
        nameThread("simulated crash");
        RaiseException(EXCEPTION_ACCESS_VIOLATION, 0, 0, nullptr);
    } }.join();

    std::abort();
}

}  // namespace crash

#endif
