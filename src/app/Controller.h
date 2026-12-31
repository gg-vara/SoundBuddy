// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

#pragma once

#include <yyjson.h>

#include <memory>
#include <thread>
#include <optional>
#include <string>
#include <string_view>

#include "src/net/BrowserLogin.h"
#include "src/settings/AppSettings.h"
#include "src/app/PageMessages.h"
#include "src/workers/base/Message.h"
#include "src/workers/base/UpdateChecker.h"
#include "src/workers/feeder/FeederThread.h"
#include "src/workers/heartbeat/HeartbeatThread.h"
#include "src/workers/shout/ShoutUploader.h"
#include "src/workers/shout/ShoutWatcher.h"

// User interface, independent of the platform : the page (src/ui/page) shows the state kept here,
// the native shell (window, tray or menu bar, dialogs : src/ui/win, src/ui/mac) hosts it
namespace ui {

enum class Severity { Information, Error };

enum class Answer { Yes, No };

// what the tray icon tells, as the page does
struct TrayState {
    // the dot of the connection with the platform : none until known
    enum class Dot { None, Ok, Issue };

    bool shouting = false;         // the circle behind the icon
    bool canOpenPlatform = false;  // the entry of its menu
    Dot dot = Dot::None;
};

// what the native shell offers : called from the application thread, it hands these over to the user interface thread
class Shell {
 public:
    virtual ~Shell() = default;

    // "event" (a JSON object with a "type") to the page, if one is loaded
    virtual void sendToPage(const std::string& event) = 0;

    virtual void setTrayState(TrayState state) = 0;

    // modal question, "byDefault" being focused : true if the user answers yes. Waits for it, unless the user interface is closing
    virtual bool ask(std::string_view title, std::string_view question, Answer byDefault) = 0;

    // modal message
    virtual void tell(std::string_view title, std::string_view text, Severity severity) = 0;

    // ends the user interface, and the process with "exitCode"
    virtual void quit(int exitCode) = 0;
};

// The application state and its workers, on the application thread (AppThread) : it may wait there, the window stays responsive
class Controller {
 public:
    // starts the heartbeat, the update check, and the shouts if set so
    explicit Controller(Shell& shell);

    // stops the workers
    ~Controller();

    Controller(const Controller&) = delete;
    void operator=(const Controller&) = delete;

    // page calls : "request" is the JSON array of the call's arguments, [name, argument]

    // answers right away, without side effects : returns JSON
    std::string query(std::string_view request);

    // acts : it may wait for workers or modal dialogs
    void command(std::string_view request);

    // native menus

    void openPlatform();
    void openDataFolder();
    void checkForUpdates();

    // asks first if shouts are running
    void requestQuit();

    // name and version, and the build type when it is not a production one : "SoundBuddy 1.0.0 (Debug)"
    static std::string versionLabel();

 private:
    using Tab = page::Tab;

    struct TabState {
        page::TabState shown;
        int run = 0;  // to ignore the end of a run replaced meanwhile
    };

    Shell& _shell;
    AppSettings _appSettings;

    TabState _shoutTab;
    TabState _feederTab;
    heartbeat::Status _status { .text = {}, .connectivity = heartbeat::Connectivity::Checking };
    std::string _nowPlaying;  // last shout, as JSON
    std::optional<page::Library> _library;  // as last checked, maybe by a previous launch
    page::LibraryRun _libraryRun;
    TrayState::Dot _trayDot = TrayState::Dot::None;
    bool _searchingUpdates = false;
    std::optional<page::UpdateResult> _updateResult;
    bool _quitting = false;
    page::Login _login;
    int _loginRun = 0;  // to ignore what a login replaced or cancelled meanwhile still tells

    // workers, stopped by the destructor : the watcher, which hands shouts to the uploader, stops first
    std::unique_ptr<HeartbeatThread> _heartbeatWorker;
    std::unique_ptr<FeederThread> _feederWorker;
    FeederThread::Goal _feederGoal = FeederThread::Goal::Check;  // of the last run
    std::unique_ptr<ShoutUploader> _shoutUploader;
    std::unique_ptr<ShoutWatcher> _shoutWorker;
    UpdateChecker _updateChecker;
    std::unique_ptr<net::BrowserLogin> _browserLogin;
    std::jthread _logout;  // tells the platform, without the user waiting for it

    TabState& _tab(Tab tab) { return tab == Tab::Shout ? _shoutTab : _feederTab; }

    // workers
    workers::MessageSink _messageSink(Tab tab);
    void _startSession();
    void _runHeartbeat();
    void _runShouts();
    void _stopShouts();
    void _runFeeder(FeederThread::Goal goal);

    // settings
    void _connect(std::string hostUrl);
    void _loggedIn(int run, const std::string& username);
    void _loginFailed(int run, const std::string& why);
    void _cancelLogin();
    void _disconnect();
    void _setRunAtStartup(bool enabled);
    void _setAutoRunShout(bool enabled);
    void _onConnectivityChanged();
    // as the page shows them : starting with the system also when set from outside the app
    settings::Settings _shownSettings() const;

    // updates
    void _onUpdateChecked(const UpdateChecker::CheckResults& results);

    bool _canOpenPlatform() const;
    void _sendTrayState();

    // state changes, sent to the page
    void _log(Tab tab, const workers::Message& message);
    int _runStarted(Tab tab);  // new log : returns the run number, for _runFinished()
    void _runFinished(Tab tab, int run);
    void _sendSettings();
    void _sendLogin();
    void _libraryChanged();  // told to the page, and kept for the next launch
    void _setLibrarySent(bool sent);
    void _setLibraryRun(page::LibraryRun run);
    void _sendUpdate();
    void _openInBrowser(const std::string& url);
    // the page tells, as the browser or the folder may come behind, or not at all
    void _tellOpened(page::OpenedIn target, bool opened);

    // JSON of the whole state, for a page just loaded, with the translations of "translationKeys"
    std::string _state(yyjson_val* translationKeys);
};

}  // namespace ui
