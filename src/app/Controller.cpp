// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#include "Controller.h"

#include <yyjson.h>

#include <cassert>
#include <chrono>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <format>
#include <filesystem>
#include <fstream>
#include <ios>
#include <iterator>
#include <memory>
#include <stop_token>
#include <string>
#include <string_view>
#include <utility>

#include "src/helpers/CrashReport.h"
#include "src/app/AppThread.h"
#include "src/helpers/Json.h"
#include "src/helpers/Platform.h"
#include "src/i18n/Translations.h"
#include "src/logs/Logs.h"
#include "src/net/BrowserLogin.h"
#include "src/net/HttpClient.h"
#include "src/settings/AppSettings.h"
#include "src/settings/Settings.h"
#include "src/app/LastCheck.h"
#include "src/app/PageMessages.h"
#include "src/app/Post.h"
#include "src/workers/base/Message.h"
#include "src/workers/feeder/FeederThread.h"
#include "src/workers/heartbeat/HeartbeatThread.h"
#include "src/workers/shout/ShoutUploader.h"
#include "version.h"

namespace ui {

namespace {

// as many messages as a tab keeps
constexpr std::size_t maxLogEntries = 100;

#ifdef _DEBUG
constexpr bool isDebugBuild = true;
#else
constexpr bool isDebugBuild = false;
#endif

#ifdef _WIN32
constexpr std::string_view systemName = "Windows";
#else
constexpr std::string_view systemName = "macOS";
#endif

#if defined(__aarch64__) || defined(_M_ARM64)
constexpr std::string_view architecture = "arm64";
#else
constexpr std::string_view architecture = "x64";
#endif

std::int64_t now() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
}

// [name, argument] of a page call
struct PageCall {
    json::Document doc;
    std::string_view name;
    yyjson_val* argument;
};

PageCall parseCall(std::string_view request) {
    auto doc = json::parse(request);
    auto* const arguments = json::root(doc);
    const auto name = json::string(yyjson_arr_get(arguments, 0));
    auto* const argument = yyjson_arr_get(arguments, 1);
    return { .doc = std::move(doc), .name = name, .argument = argument };
}

// content of a file of the library export : an array of tracks, each an object of texts. Empty if it is not
std::string tracksOf(const std::filesystem::path& file) {
    std::ifstream stream { file, std::ios::binary };
    const std::string content { std::istreambuf_iterator<char>(stream), std::istreambuf_iterator<char>() };
    return yyjson_is_arr(json::root(json::parse(content))) ? content : "[]";
}

}  // namespace

Controller::Controller(Shell& shell) :
    _shell(shell),
    _library(last_check::load(AppSettings::getLastCheckFilePath(), AppSettings::getFeedWarningFilePath())) {
    _startSession();
    _runHeartbeat();
    checkForUpdates();

    if (_appSettings.values().autoRunShout) _runShouts();

    _sendTrayState();
}

Controller::~Controller() {
    _browserLogin.reset();
    // the watcher stops first, as it feeds the uploader
    _shoutWorker.reset();
    _shoutUploader.reset();
    _feederWorker.reset();
    _heartbeatWorker.reset();
}

//
// Page calls
//

std::string Controller::query(std::string_view request) {
    assert(AppThread::isCurrent());

    const auto call = parseCall(request);

    const auto query = page::query(call.name);
    if (!query) {
        logs::warning("UI", "Unknown page query \"{}\"", call.name);
        return "null";
    }

    switch (*query) {
        case page::Query::Ready:
            return _state(call.argument);

        // the latest library export : what was left out of it, and what it has
        case page::Query::Warnings:
            return tracksOf(AppSettings::getFeedWarningFilePath());

        case page::Query::Exported:
            return tracksOf(AppSettings::getFeedOutputFilePath(AppSettings::FeedFormat::Json));
    }

    return "null";
}

void Controller::command(std::string_view request) {
    assert(AppThread::isCurrent());

    const auto call = parseCall(request);

    const auto command = page::command(call.name);
    if (!command) {
        logs::warning("UI", "Unknown page command \"{}\"", call.name);
        return;
    }

    switch (*command) {
        case page::Command::RunShouts:
            _runShouts();
            break;
        case page::Command::StopShouts:
            _stopShouts();
            break;
        case page::Command::CheckLibrary:
            _runFeeder(FeederThread::Goal::Check);
            break;
        case page::Command::RunFeeder:
            _runFeeder(FeederThread::Goal::Send);
            break;
        case page::Command::SetAutoRunShout:
            _setAutoRunShout(json::boolean(call.argument));
            break;
        case page::Command::SetRunAtStartup:
            _setRunAtStartup(json::boolean(call.argument));
            break;
        case page::Command::Connect:
            _connect(std::string { json::string(call.argument) });
            break;
        case page::Command::CancelLogin:
            _cancelLogin();
            break;
        case page::Command::Disconnect:
            _disconnect();
            break;
        case page::Command::OpenPlatform:
            openPlatform();
            break;
        case page::Command::OpenDataFolder:
            openDataFolder();
            break;
        case page::Command::CheckUpdates:
            checkForUpdates();
            break;
        case page::Command::OpenRepository:
            _openInBrowser(APP_UPDATES_REPOSITORY_URL);
            break;
        case page::Command::Quit:
            requestQuit();
            break;
    }
}

std::string Controller::_state(yyjson_val* translationKeys) {
    page::State state {
        .app = {
            .name = APP_NAME,
            .version = APP_CURRENT_VERSION,
            .platformName = DEST_PLATFORM_PRODUCT_NAME,
            .language = std::string { i18n::languageCode() },
            .debug = isDebugBuild,
            .system = std::format("{} ({})", systemName, architecture),
            .copyright = APP_COPYRIGHT,
            .repositoryUrl = APP_UPDATES_REPOSITORY_URL,
            .dataFolder = platform::toUtf8(platform::dataDirectory()),
        },
        .translations = {},
        // the only one for now : read by FeederThread, watched by ShoutWatcher
        .sources = { { .id = "itunes", .name = std::string { platform::musicAppName() }, .library = true, .listening = true } },
        .status = _status,
        .shout = _shoutTab.shown,
        .feeder = _feederTab.shown,
        .nowPlaying = _nowPlaying,
        .settings = _shownSettings(),
        .canOpenPlatform = _canOpenPlatform(),
        .library = _library,
        .libraryRun = _libraryRun,
        .searchingUpdates = _searchingUpdates,
        .updateResult = _updateResult,
        .login = _login,
    };

    // texts of the page, in the user interface language
    std::size_t index = 0;
    std::size_t count = 0;
    yyjson_val* key = nullptr;
    yyjson_arr_foreach(translationKeys, index, count, key) {
        const auto source = json::string(key);
        state.translations.emplace_back(source, i18n::tr(source));
    }

    return page::state(state);
}

settings::Settings Controller::_shownSettings() const {
    auto shown = _appSettings.values();
    shown.runAtStartup = shown.runAtStartup || platform::isLaunchingAtStartup();
    return shown;
}

//
// Native menus
//

void Controller::openPlatform() {
    const auto platformHomeUrl = _appSettings.getConnectivityInfos().getPlaformHomeUrl();
    if (platformHomeUrl.empty()) {
        _shell.tell(
            i18n::format(i18n::tr("Cannot access %1 plaform"), { DEST_PLATFORM_PRODUCT_NAME }),
            i18n::format(
                i18n::tr("%1 Plaform URL is not valid. Please check Preferences connectivity parameters."), { DEST_PLATFORM_PRODUCT_NAME }
            ),
            Severity::Error
        );
        return;
    }

    _openInBrowser(platformHomeUrl);
}

void Controller::openDataFolder() {
    _tellOpened(page::OpenedIn::Folder, platform::openPath(platform::dataDirectory()));
}

void Controller::_openInBrowser(const std::string& url) {
    _tellOpened(page::OpenedIn::Browser, platform::openUrl(url));
}

void Controller::_tellOpened(page::OpenedIn target, bool opened) {
    using Outcome = page::OpenOutcome;
    auto outcome = opened ? Outcome::Opened : Outcome::Failed;
    if (platform::isIsolated()) outcome = Outcome::Isolated;
    _shell.sendToPage(page::openedEvent(target, outcome));
}

std::string Controller::versionLabel() {
    return std::string { APP_NAME " " APP_CURRENT_VERSION } + (isDebugBuild ? " (Debug)" : "");
}

void Controller::checkForUpdates() {
    _searchingUpdates = true;
    _sendUpdate();

    _updateChecker.check([this](const UpdateChecker::CheckResults& results) { post([this, results] { _onUpdateChecked(results); }); });
}

void Controller::requestQuit() {
    assert(AppThread::isCurrent());

    // already asking
    if (_quitting) return;
    _quitting = true;

    if (_shoutWorker && _shoutWorker->isRunning()) {
        if (!_shell.ask(
                i18n::tr("Shout worker running !"), i18n::tr("Shout worker is actually running : Are you sure you want to exit ?"),
                Answer::No
            )) {
            _quitting = false;
            return;
        }

        // makes sure to wait for the watcher to end : limits COM app retention on Windows
        _stopShouts();
    }

    // stops the heartbeat, aborting its request in progress if any
    _heartbeatWorker.reset();

    _shell.quit(EXIT_SUCCESS);
}

bool Controller::_canOpenPlatform() const {
    return !_appSettings.getConnectivityInfos().getPlaformHomeUrl().empty();
}

//
// Workers
//

workers::MessageSink Controller::_messageSink(Tab tab) {
    return [this, tab](const workers::Message& message) { post([this, tab, message] { _log(tab, message); }); };
}

void Controller::_runHeartbeat() {
    // the previous heartbeat stops first
    _heartbeatWorker.reset();

    _heartbeatWorker = std::make_unique<HeartbeatThread>(_appSettings.getConnectivityInfos(), [this](const heartbeat::Status& status) {
        post([this, status] {
            _status = status;

            _shell.sendToPage(page::statusEvent(status));

            // while checking, the last answer stands : the heartbeat would otherwise make the dot blink
            if (status.connectivity == heartbeat::Connectivity::Checking) return;

            switch (status.connectivity) {
                case heartbeat::Connectivity::Connected:
                    _trayDot = TrayState::Dot::Ok;
                    break;
                // nothing is wrong
                case heartbeat::Connectivity::LoggedOut:
                    _trayDot = TrayState::Dot::None;
                    break;
                default:
                    _trayDot = TrayState::Dot::Issue;
                    break;
            }
            _sendTrayState();
        });
    });
}

void Controller::_runShouts() {
    _stopShouts();

    const auto run = _runStarted(Tab::Shout);

    _shoutUploader = std::make_unique<ShoutUploader>(_appSettings.getConnectivityInfos(), _messageSink(Tab::Shout));

    // the watcher always stops before the uploader is destroyed : it hands shouts over directly
    _shoutWorker = std::make_unique<ShoutWatcher>(ShoutWatcher::Callbacks {
        .onMessage = _messageSink(Tab::Shout),
        .onShout =
            [this, uploader = _shoutUploader.get()](std::string shoutAsJson) {
                uploader->upload(shoutAsJson);
                post([this, shout = std::move(shoutAsJson)] {
                    _nowPlaying = shout;
                    _shell.sendToPage(page::nowPlayingEvent(shout));
                });
            },
        .onFinished = [this, run] { post([this, run] { _runFinished(Tab::Shout, run); }); },
    });
}

void Controller::_stopShouts() {
    // the watcher stops first, as it feeds the uploader
    _shoutWorker.reset();

    // the last shout ("nothing playing") gets a chance to be uploaded
    if (_shoutUploader) {
        _shoutUploader->waitForDrain(std::chrono::seconds { 1 });
        _shoutUploader.reset();
    }
}

void Controller::_runFeeder(FeederThread::Goal goal) {
    // the previous run stops first
    _feederWorker.reset();

    _feederGoal = goal;
    const auto run = _runStarted(Tab::Feeder);

    using Step = page::LibraryRun::Step;
    _setLibraryRun({ .step = Step::Reading, .failedStep = {}, .failure = {} });

    _feederWorker = std::make_unique<FeederThread>(
        _appSettings.getConnectivityInfos(), goal,
        FeederThread::Callbacks {
            .onMessage = _messageSink(Tab::Feeder),
            .onFilesGenerated =
                [this](const FeederThread::LibraryCounts& counts) {
                    post([this, counts] {
                        _library = page::Library { .tracks = counts.tracks, .leftOut = counts.leftOut, .sent = false, .checkedAt = now() };
                        _libraryChanged();
                    });
                },
            .onSending =
                [this, run] {
                    post([this, run] {
                        if (run != _feederTab.run) return;
                        _setLibraryRun({ .step = Step::Sending, .failedStep = {}, .failure = {} });
                    });
                },
            .onSent = [this] { post([this] { _setLibrarySent(/*sent=*/true); }); },
            .onFailed =
                [this, run](const std::string& why) {
                    post([this, run, why] {
                        if (run != _feederTab.run) return;
                        _setLibraryRun({ .step = {}, .failedStep = _libraryRun.step, .failure = why });
                    });
                },
            .onFinished =
                [this, run] {
                    post([this, run] {
                        if (run != _feederTab.run) return;
                        if (_libraryRun.step) _setLibraryRun({});
                        _runFinished(Tab::Feeder, run);
                    });
                },
        }
    );
}

//
// Settings
//

void Controller::_connect(std::string hostUrl) {
    // a login in progress gives way, and nothing it still tells counts
    _browserLogin.reset();
    const auto run = ++_loginRun;

    auto& settings = _appSettings.values();
    settings.platformHostUrl = std::move(hostUrl);
    settings.platformUsername.clear();
    _appSettings.save();

    // what was sent was to another account, or another address
    _setLibrarySent(/*sent=*/false);

    // a new session : a worker renewing the tokens of the previous one would use up those of the new one
    _startSession();
    _sendSettings();
    _onConnectivityChanged();

    _login = { .waiting = true, .url = {}, .error = {} };
    _sendLogin();

    _browserLogin = std::make_unique<net::BrowserLogin>(
        _appSettings.session(),
        net::BrowserLogin::Callbacks {
            .onUrl =
                [this, run](const std::string& url) {
                    post([this, run, url] {
                        if (run != _loginRun) return;
                        _login.url = url;
                        _sendLogin();
                        _openInBrowser(url);
                    });
                },
            .onLoggedIn = [this, run](const std::string& username) { post([this, run, username] { _loggedIn(run, username); }); },
            .onFailed = [this, run](const std::string& why) { post([this, run, why] { _loginFailed(run, why); }); },
        }
    );
}

void Controller::_loggedIn(int run, const std::string& username) {
    if (run != _loginRun) return;
    _browserLogin.reset();

    _appSettings.values().platformUsername = username;
    _appSettings.save();

    _login = {};
    _sendLogin();
    _sendSettings();
    _onConnectivityChanged();
}

void Controller::_loginFailed(int run, const std::string& why) {
    if (run != _loginRun) return;
    _browserLogin.reset();

    _login = { .waiting = false, .url = {}, .error = why };
    _sendLogin();
}

void Controller::_cancelLogin() {
    _browserLogin.reset();
    ++_loginRun;

    _login = {};
    _sendLogin();
}

void Controller::_disconnect() {
    _cancelLogin();

    _appSettings.values().platformUsername.clear();
    _appSettings.save();
    _setLibrarySent(/*sent=*/false);

    // forgotten at once, the platform being told meanwhile. The previous logout, if any, ends first
    _logout = std::jthread { [session = _appSettings.session()](const std::stop_token& stop) {
        crash::nameThread("logout");
        net::HttpClient client { APP_NAME "/" APP_CURRENT_VERSION };
        session->logout(client, stop);
    } };

    _sendSettings();
    _onConnectivityChanged();
}

void Controller::_startSession() {
    _appSettings.startSession();
}

void Controller::_setRunAtStartup(bool enabled) {
    platform::setLaunchingAtStartup(enabled);
    _appSettings.values().runAtStartup = enabled;
    _appSettings.save();
    _sendSettings();
}

void Controller::_setAutoRunShout(bool enabled) {
    _appSettings.values().autoRunShout = enabled;
    _appSettings.save();
    _sendSettings();
}

void Controller::_onConnectivityChanged() {
    // workers restart with the new connectivity infos
    _runHeartbeat();
    if (_shoutWorker && _shoutWorker->isRunning()) _runShouts();
    if (_feederWorker && _feederWorker->isRunning()) _runFeeder(_feederGoal);
}

//
// Updates
//

void Controller::_onUpdateChecked(const UpdateChecker::CheckResults& results) {
    using Kind = page::UpdateResult::Kind;
    const auto kindOf = [](UpdateChecker::Result result) {
        switch (result) {
            case UpdateChecker::Result::NoUpdate:
                break;
            case UpdateChecker::Result::UpdateReady:
                return Kind::Ready;
            case UpdateChecker::Result::NotInstalled:
                return Kind::NotInstalled;
            case UpdateChecker::Result::Failed:
                return Kind::Failed;
        }
        return Kind::UpToDate;
    };

    // told by the About panel, as the check may not have been asked for
    _searchingUpdates = false;
    _updateResult = page::UpdateResult { .kind = kindOf(results.result), .version = results.version, .error = results.error };
    _sendUpdate();

    if (results.result != UpdateChecker::Result::UpdateReady) return;

    // update downloaded : if declined, it is applied on next launch anyway
    const auto accepted = _shell.ask(
        i18n::tr("Update available"),
        i18n::format(
            i18n::tr("%1 %2 is ready to be installed. Would you like to restart %1 now to install it ?"), { APP_NAME, results.version }
        ),
        Answer::Yes
    );

    if (accepted) {
        _updateChecker.applyUpdateOnExit();
        requestQuit();
    }
}

//
// State changes
//

void Controller::_log(Tab tab, const workers::Message& message) {
    auto& log = _tab(tab).shown.log;
    const page::LogEntry entry { .message = message, .time = now() };

    if (message.line == workers::LineMode::ReplaceLast && !log.empty()) {
        log.back() = entry;
    } else {
        log.push_back(entry);
        if (log.size() > maxLogEntries) log.pop_front();
    }

    _shell.sendToPage(page::logEvent(tab, entry));
}

int Controller::_runStarted(Tab tab) {
    auto& state = _tab(tab);
    state.shown.log.clear();
    state.shown.running = true;
    _shell.sendToPage(page::runEvent(tab, /*running=*/true));
    if (tab == Tab::Shout) _sendTrayState();

    return ++state.run;
}

void Controller::_runFinished(Tab tab, int run) {
    // a stopped run finishes after its replacement started
    auto& state = _tab(tab);
    if (run != state.run) return;
    state.shown.running = false;
    _shell.sendToPage(page::runEvent(tab, /*running=*/false));
    if (tab == Tab::Shout) _sendTrayState();
}

void Controller::_sendTrayState() {
    _shell.setTrayState({ .shouting = _shoutTab.shown.running, .canOpenPlatform = _canOpenPlatform(), .dot = _trayDot });
}

void Controller::_sendSettings() {
    _shell.sendToPage(page::settingsEvent(_shownSettings(), _canOpenPlatform()));
    _sendTrayState();
}

void Controller::_sendLogin() {
    _shell.sendToPage(page::loginEvent(_login));
}

void Controller::_libraryChanged() {
    if (!_library) return;
    if (!last_check::save(AppSettings::getLastCheckFilePath(), *_library)) logs::warning("UI", "The last check could not be kept");
    _shell.sendToPage(page::libraryEvent(*_library));
}

void Controller::_setLibrarySent(bool sent) {
    if (!_library || _library->sent == sent) return;
    _library->sent = sent;
    _libraryChanged();
}

void Controller::_setLibraryRun(page::LibraryRun run) {
    _libraryRun = std::move(run);
    _shell.sendToPage(page::libraryRunEvent(_libraryRun));
}

void Controller::_sendUpdate() {
    _shell.sendToPage(page::updateEvent(_searchingUpdates, _updateResult));
}

}  // namespace ui
