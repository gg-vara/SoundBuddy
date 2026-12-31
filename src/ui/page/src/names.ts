// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The applications a text may name : where the music comes from, where it goes, and this one between them
import { createSignal } from 'solid-js';
import type { PageData } from './state';

export type NameKind = 'source' | 'platform' | 'app';

export interface Name {
  text: string;
  kind: NameKind;
}

export const [names, setNames] = createSignal<Name[]>([], {
  equals: (a, b) => a.length === b.length && a.every((name, index) => name.text === b[index]?.text),
});

export const namesOf = ({ app, sources }: Pick<PageData, 'app' | 'sources'>): Name[] => [
  { text: app.name, kind: 'app' },
  { text: app.platformName, kind: 'platform' },
  ...sources.map(({ name }) => ({ text: name, kind: 'source' }) as const),
];

// "text" cut around the names in it, whole words only : a name comes as itself, the rest as strings
export function splitNames(text: string, known: Name[]): (string | Name)[] {
  const parts: (string | Name)[] = [];
  let rest = text;
  while (rest) {
    const found = known
      .filter(({ text: name }) => name)
      .map(name => ({ name, at: indexOfWord(rest, name.text) }))
      .filter(({ at }) => at >= 0)
      .sort((a, b) => a.at - b.at || b.name.text.length - a.name.text.length)[0];
    if (!found) return [...parts, rest];
    if (found.at > 0) parts.push(rest.slice(0, found.at));
    parts.push(found.name);
    rest = rest.slice(found.at + found.name.text.length);
  }
  return parts;
}

function indexOfWord(text: string, word: string): number {
  const isLetter = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (!isLetter(text[at - 1]) && !isLetter(text[at + word.length])) return at;
  }
  return -1;
}
