// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, test } from 'bun:test';
import { type Name, splitNames } from '../src/names';

const app: Name = { text: 'SoundBuddy', kind: 'app' };
const platform: Name = { text: 'SoundVitrine', kind: 'platform' };
const music: Name = { text: 'Music', kind: 'source' };
const known = [app, platform, music];

describe('splitNames', () => {
  test('names are found wherever they are', () => {
    expect(splitNames('Fix them in Music, or not.', known)).toEqual(['Fix them in ', music, ', or not.']);
    expect(splitNames('SoundBuddy sends to SoundVitrine', known)).toEqual([app, ' sends to ', platform]);
    expect(splitNames('Nothing here', known)).toEqual(['Nothing here']);
    expect(splitNames('', known)).toEqual([]);
  });

  test('only whole words, and never an empty name', () => {
    expect(splitNames('Musicians', known)).toEqual(['Musicians']);
    expect(splitNames('Musicians love Music', known)).toEqual(['Musicians love ', music]);
    expect(splitNames('text', [{ text: '', kind: 'source' }])).toEqual(['text']);
  });
});
