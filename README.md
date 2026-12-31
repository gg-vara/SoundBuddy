<div align="center">
  <img width="128" height="128" alt="SoundBuddy's icon" src="resources/icons/svg/app.svg" />
</div>

# SoundBuddy

[![CodeFactor](https://www.codefactor.io/repository/github/gg-vara/soundbuddy/badge)](https://www.codefactor.io/repository/github/gg-vara/soundbuddy)
[![Codacy Badge](https://app.codacy.com/project/badge/Grade/b569eb64104e42589fd8825098562243)](https://app.codacy.com/gh/gg-vara/SoundBuddy/dashboard)
![GitHub Actions Workflow Status](https://img.shields.io/github/actions/workflow/status/gg-vara/SoundBuddy/ci.yml)
![GitHub Release](https://img.shields.io/github/v/release/gg-vara/SoundBuddy)

SoundBuddy is a small desktop app that feeds your [SoundVitrine](https://github.com/gg-vara/SoundVitrine) from iTunes. **It's the backstage of your vitrine** !

- Checks your library, tells which tracks are incomplete, then publishes the others online ⚡
- Shares what you are listening to, live, for the visitors of your vitrine 🎧

<div align="center">
  <img width="820" height="700" alt="SoundBuddy's window : albums to fix on a shelf, and the tracks of one of them" src="docs/screenshots/to-fix.png" />
</div>

## About

[SoundVitrine](https://github.com/gg-vara/SoundVitrine) shows a music library online, but the library itself lives on a computer, in iTunes. SoundBuddy is what stands between the two : it reads the library where it is, and sends its metadata (titles, artists, albums, genres...). Your music files never leave your computer.

A vitrine is only as tidy as its library : a track without an album artist or a year has no proper place in it. SoundBuddy therefore shows what is missing before sending anything, album by album, so that you can fix it in iTunes.

## Features Tour

- Check your library without sending it : how many tracks are ready, and which ones are incomplete
- Browse your albums on a shelf, by missing detail for those to fix, by genre or lately added for those ready
- Send the tracks that are ready, whether or not the others are fixed
- Share what you play as you play it : track changes, pauses, and the position within the track
- Log in through your browser : SoundBuddy never sees your password
- Stays out of the way, in the notification area (or the menu bar on macOS)
- Updates itself from this repository's releases
- Light and dark themes, French and English, both following your system

## Installing

> [!NOTE]
> You need an account on a SoundVitrine, yours or someone else's : see [how to host one](https://github.com/gg-vara/SoundVitrine#hosting--deploying).

### Windows

On Windows 10 or newer, download `SoundBuddy-X.Y.Z-win-Setup-unsigned.exe` from the [latest release](https://github.com/gg-vara/SoundBuddy/releases/latest), and run it. The `Portable` archive does without installing.

The installer is not code-signed yet, so Windows SmartScreen may block it ("Windows protected your PC") : choose **More info**, then **Run anyway**.

### macOS

SoundBuddy also targets macOS 13.3 (Ventura) or newer, with the Music app. It is built and tested by the CI, but no package is published yet : you have to [build it yourself](CONTRIBUTING.md#macos-llvmclang).

### First steps

1. In the preferences of iTunes, tab **Advanced**, tick the sharing of the library's XML file with other applications : that file is what SoundBuddy reads
2. Open SoundBuddy, and log in to your SoundVitrine
3. Check your library, fix what you want to, then send it
4. Choose **Share what I play** at the bottom of the window whenever you want your visitors to listen along

## Technologies used

- Application, in C++20 :
    - [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) on Windows and WKWebView on macOS, through [webview](https://github.com/webview/webview), to show the interface with what the system already has
    - [ItunesLibraryParser](https://github.com/gg-vara/ItunesLibraryParser) to read the library, and [yyjson](https://github.com/ibireme/yyjson)
    - [Velopack](https://velopack.io) for the installer and the updates
    - [CMake](https://cmake.org), LLVM's Clang and clang-tidy to build and check it
- Interface, in [TypeScript](https://www.typescriptlang.org/), built by [Vite](https://vite.dev/) and [Bun](https://bun.sh/) :
    - [Solid](https://www.solidjs.com/), and [XState](https://stately.ai/docs/xstate) for its states
    - [Lucide](https://lucide.dev/) for the icons, and [Biome](https://biomejs.dev/) for lint and format

## Building and contributing

[CONTRIBUTING.md](CONTRIBUTING.md) tells how to build SoundBuddy, run its tests, translate it and release it. What changed in each version is in the [changelog](CHANGELOG.md).

## Screenshots

<div align="center">
  <b>Albums ready to be sent, while sharing what is played</b>
  <br/><br/>
  <img width="820" height="700" alt="The albums ready, by genre, in the dark theme, with the track being played at the bottom" src="docs/screenshots/ready-listening.png" />
  <hr/>
  <b>Small windows</b>
  <br/><br/>
  <img width="420" height="700" alt="The same window, narrow" src="docs/screenshots/small.png" />
</div>

<div align="center"><i>The library shown is made up.</i></div>

## License
    SoundBuddy
    Small companion app that feeds SoundVitrine with ITunes / Music library metadata
    Copyright (C) 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    Any graphical or audio resources available within the source code may
    use a different license and copyright : please refer to their metadata
    for further details. Resources without explicit references to a
    different license and copyright still refer to this GPL.
