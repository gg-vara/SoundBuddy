// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, test } from 'bun:test';
import {
  type Album,
  albumAt,
  albumNamed,
  countGenres,
  countMissing,
  genresNamed,
  lastAddedFirst,
  spineWidth,
  toAlbums,
  withLeaving,
  yearsOf,
} from '../src/shelf';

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
    expect(spineWidth(1)).toBeGreaterThanOrEqual(24);
    expect(spineWidth(5000)).toBe(60);
  });

  test('albums of the same title are told apart by their artist, and keep their tracks without one', () => {
    const track = (artist: string, album = 'Greatest Hits') => ({ Album: album, 'Album Artist': artist, Year: '' });
    expect(toAlbums([track('A'), track('B'), track('B')]).map(album => [album.artist, album.tracks.length])).toEqual([
      ['B', 2],
      ['A', 1],
    ]);
    expect(toAlbums([track('A'), track('')])).toHaveLength(1);
    expect(toAlbums([track('A', ''), track('B', '')])).toHaveLength(1);
  });

  test('the last added albums first, as the latest of their tracks', () => {
    const track = (album: string, added: string) => ({ Album: album, 'Date Added': added });
    const albums = toAlbums([
      track('Old', '2020-01-01T00:00:00Z'),
      track('Completed', '2019-01-01T00:00:00Z'),
      track('Completed', '2026-01-01T00:00:00Z'),
      track('Recent', '2025-01-01T00:00:00Z'),
    ]);
    expect(lastAddedFirst(albums).map(album => album.title)).toEqual(['Completed', 'Recent', 'Old']);
  });

  test('genres are counted as the platform writes them, and years told as a range', () => {
    const track = (genre: string, year: string) => ({ Genre: genre, Year: year });
    const report = [track('hip hop', '1994'), track('Rock', '1959'), track('Hip Hop', '2024')];
    expect(countGenres(report)).toEqual([
      ['Hip Hop', 2],
      ['Rock', 1],
    ]);
    expect([yearsOf(report), yearsOf(report.slice(0, 1)), yearsOf([])]).toEqual(['1959–2024', '1994', '']);
  });

  test('genres are searched whatever the case and accents, those starting so first', () => {
    const genres: [string, number][] = [
      ['Trip Hop', 9],
      ['Hip Hop', 5],
      ['Variété Française', 3],
      ['Hop', 1],
    ];
    expect(genresNamed(genres, 'HOP').map(([genre]) => genre)).toEqual(['Hop', 'Trip Hop', 'Hip Hop']);
    expect(genresNamed(genres, ' francaise').map(([genre]) => genre)).toEqual(['Variété Française']);
    expect(genresNamed(genres, '')).toEqual(genres);
    expect(genresNamed(genres, 'polka')).toEqual([]);
  });

  test('the artist of a track is never missing', () => {
    const track = { Album: 'Alone', Artist: '', Year: '' };
    expect(countMissing([track])).toEqual([['Year', 1]]);
    expect(toAlbums([track])[0]?.missing).toEqual(['Year']);
  });

  const named = (...titles: string[]): Album[] => titles.map(title => ({ key: title, title, artist: '', missing: [], tracks: [] }));

  test('albums which are gone leave from where they stood', () => {
    const shelved = withLeaving(named('a', 'b', 'c', 'd'), named('a', 'c', 'e'));
    expect(shelved.map(({ album, leaving }) => (leaving ? `(${album.title})` : album.title))).toEqual(['a', '(b)', 'c', '(d)', 'e']);
    expect(withLeaving(named('a', 'b'), []).every(({ leaving }) => leaving)).toBe(true);
  });

  test('keys move along the shelf, within it', () => {
    const albums = named(...'abcdefghijklmnop');
    const at = (from: number, key: string) => albumAt(albums, albums[from] as Album, key)?.title;
    expect([at(0, 'ArrowRight'), at(0, 'ArrowLeft'), at(3, 'End'), at(3, 'Home')]).toEqual(['b', undefined, 'p', 'a']);
    expect([at(2, 'PageUp'), at(2, 'PageDown'), at(12, 'PageDown'), at(2, 'x')]).toEqual(['a', 'm', 'p', undefined]);
  });

  test('typing goes to the next title starting so', () => {
    const albums = named('Night Bus', 'Demo', 'Northern', 'Nobody');
    const at = (from: number, typed: string) => albumNamed(albums, albums[from] as Album, typed)?.title;
    expect([at(0, 'n'), at(2, 'n'), at(3, 'n'), at(2, 'no'), at(0, 'z')]).toEqual([
      'Northern',
      'Nobody',
      'Night Bus',
      'Northern',
      undefined,
    ]);
  });
});
