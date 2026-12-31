// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Texts of the page, translated by the application (src/i18n/*.inc) : t() only takes the texts listed here
import { createSignal } from 'solid-js';

export const texts = [
  '%1 albums',
  '%1 connectivity',
  '%1 incomplete tracks stayed on this computer.',
  '%1 of %2 albums',
  '%1 tracks are incomplete',
  '%1 tracks are online',
  '%1 tracks are ready',
  '%1 tracks, missing: %2',
  '1 album',
  '1 incomplete track stayed on this computer.',
  '1 track is incomplete',
  '1 track, missing: %1',
  'About %1',
  'Access upload data folder',
  'Address',
  'Albums with something missing',
  'Automation',
  'Build',
  'Cancel',
  'Check again',
  'Check for updates',
  'Check my library',
  'Checked at %1',
  'Checked on %1',
  'Checking stays on this computer. Nothing is sent.',
  'Close',
  'Continue in the browser',
  'Copied',
  'Copy the album title',
  "Couldn't read your library",
  "Couldn't send your library",
  'Data folder',
  'Debug',
  'Disconnect',
  'Earlier albums',
  'Error while checking updates',
  'Finish logging in, in the browser.',
  'Fix them in %1, or log in to send the other %2.',
  'Fix them in %1, or send the other %2 now.',
  'Fix them in %1, then check again.',
  'Launch %1 at system boot',
  "Let's see what's in your %1",
  'Library',
  'License',
  'Log',
  'Log in to send',
  'Logged in as "%1".',
  'Looking for missing details.',
  'Missing',
  'More',
  'My %1',
  'Next albums',
  'No album',
  'No messages yet',
  'No.',
  'Not a single detail missing. Bon appétit!',
  'Not sharing what you play',
  'Nothing playing',
  'On their way to %1.',
  'Open %1',
  'Open the browser again',
  'Preferences',
  'Production',
  'Quit',
  'Reading your library',
  'Searching for updates...',
  'Send %1 tracks',
  'Sending %1 tracks',
  'Share what I play',
  'Show %1 more',
  'Show the log',
  'Source code',
  'Start sharing what I play at app launch',
  'Stop sharing',
  'System',
  'Up to date.',
  'Updates',
  'Updates are only available for installed versions of %1.',
  'Version',
  'Version %1 is ready : it will be installed at the next launch.',
  'What I play',
  'Where is your %1?',
  'You log in there, then come back here to send.',
  'album',
  'album artist',
  'artist',
  'blank',
  'by %1',
  'date added',
  'genre',
  'paused',
  'playing',
  'title',
  'track number',
  'year',
] as const;

export type Text = (typeof texts)[number];

const [translations, setTranslations] = createSignal<Record<string, string>>({});

export { setTranslations };

// "text" in the user interface language, with %1, %2... replaced by "args"
export function t(text: Text, ...args: (string | number)[]): string {
  return format(translations()[text] ?? text, args);
}

export function format(text: string, args: (string | number)[]): string {
  return text.replace(/%(\d)/g, (match, index: string) => String(args[Number(index) - 1] ?? match));
}
