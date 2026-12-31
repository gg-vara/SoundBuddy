// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, test } from 'bun:test';
import { countMissing, spineWidth, toAlbums } from '../src/shelf';

const report = [
  { Name: 'One', Album: 'Small', Year: '' },
  { Name: 'Two', Album: 'Big', Year: '1999' },
  { Name: '', Album: 'Big', Year: '' },
  { Name: 'Four', Album: '', Year: '2001' },
  { Name: 'Five', Album: 'Big', Year: '' },
];

describe('shelf', () => {
  test('groups tracks by album, the biggest first, with all that is blank in them', () => {
    const albums = toAlbums(report);
    expect(albums.map(album => [album.title, album.tracks.length])).toEqual([
      ['Big', 3],
      ['Small', 1],
      ['', 1],
    ]);
    expect(albums[0]?.missing).toEqual(['Name', 'Year']);
    expect(albums[2]?.missing).toEqual(['Album']);
  });

  test('counts the tracks missing each detail', () => {
    expect(countMissing(report)).toEqual([
      ['Year', 3],
      ['Name', 1],
      ['Album', 1],
    ]);
    expect(countMissing([])).toEqual([]);
  });

  test('spines are readable, and never take the whole shelf', () => {
    expect(spineWidth(1)).toBeGreaterThanOrEqual(18);
    expect(spineWidth(5000)).toBe(60);
  });
});
