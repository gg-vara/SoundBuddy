#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

# Reads a crash report back as functions and lines : the report of <data folder>/crashes/, or the log it was copied to.
#   scripts/msys2.sh scripts/symbolize-crash.sh <report> [<symbols>]
#
# <symbols> : the debug info of the build that crashed. By default, the one attached to the GitHub release of the version the
# report names (SoundBuddy-<version>-win-x64.debug, see .github/workflows/package.yml), downloaded once with gh.
# Debug builds keep theirs next to the executable (SoundBuddy.exe.debug).

set -euo pipefail

if [ $# -lt 1 ] || [ $# -gt 2 ]; then
    echo "usage : $0 <report> [<symbols>]" >&2
    exit 2
fi

report="$1"
symbols="${2:-}"

# "SoundBuddy 0.15.1 crashed" : the last report of the file, when it holds several (a log)
version="$(sed -nE 's/^SoundBuddy ([0-9]+\.[0-9]+\.[0-9]+) crashed$/\1/p' "$report" | tail -n 1)"

if [ -z "$symbols" ]; then
    if [ -z "$version" ]; then
        echo "No version in $report : give the symbols file" >&2
        exit 1
    fi

    name="SoundBuddy-$version-win-x64.debug"
    cache="${TMPDIR:-/tmp}/soundbuddy-symbols"
    symbols="$cache/$name"

    if [ ! -f "$symbols" ]; then
        mkdir -p "$cache"
        echo "Downloading $name from the v$version release..." >&2
        gh release download "v$version" --repo gg-vara/SoundBuddy --pattern "$name" --dir "$cache"
    fi
fi

# the addresses the symbols know, from where the executable would be loaded
base="$(llvm-objdump -p "$symbols" | sed -nE 's/^ImageBase[[:space:]]+([0-9a-fA-F]+)$/\1/p')"
if [ -z "$base" ]; then
    echo "No image base in $symbols" >&2
    exit 1
fi

# the report as it is, each frame of the executable followed by its functions (inlined ones first) and lines
while IFS= read -r line; do
    echo "$line"
    if [[ "$line" =~ SoundBuddy\.exe\+0x([0-9a-fA-F]+)$ ]]; then
        address="$(printf '0x%x' $((0x$base + 0x${BASH_REMATCH[1]})))"
        llvm-symbolizer --obj="$symbols" --demangle --inlining --relativenames "$address" | sed -e '/^$/d' -e 's/^/      /'
    fi
done < "$report"
