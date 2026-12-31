// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Texts of the page, translated by the application (src/i18n/*.inc) : t() only takes the texts listed here
import { createSignal } from 'solid-js';

export const texts = [
  '%1 connectivity',
  '%1 must share its library as XML first: Preferences > Advanced.',
  '%1 stayed behind, for want of the details below.',
  '%1 tracks are online',
  '%1 tracks are ready',
  "%1 tracks can't go yet",
  '%1 tracks, missing: %2',
  "1 track can't go yet",
  '1 track, missing: %1',
  'About %1',
  'Access upload data folder',
  'Albums with something missing',
  'Automation',
  'Build',
  'Cancel',
  'Check again',
  'Check for updates',
  'Check my library',
  'Checking stays on this computer. Nothing is sent.',
  'Close',
  'Congratulations, your latest export was flawless !',
  'Connect through the browser',
  'Data folder',
  'Debug',
  'Disconnect',
  'Error while checking updates',
  'Finish logging in, in the browser.',
  'Fix them in %1, or send the other %2 now.',
  'Host URL',
  'Launch %1 at system boot',
  "Let's see what's in your %1",
  'Library',
  'License',
  'Log in to send',
  'Logged in as "%1".',
  'Missing',
  'Missing !',
  'More',
  'My %1',
  'No album',
  'No messages yet',
  'No warnings found',
  'No.',
  'Not a single detail missing. Bon appétit!',
  'Not sharing what you play',
  'Nothing playing',
  'Open %1',
  'Open the browser again',
  'Preferences',
  'Production',
  'Quit',
  'Read latest upload warnings report',
  'Searching for updates...',
  'Send %1 tracks',
  'Share what I play',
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
  'album',
  'album artist',
  'and %1 smaller ones',
  'blank',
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
