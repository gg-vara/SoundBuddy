// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// The tracks left out or exported, as albums on a shelf : pure functions, tested in tests/shelf.test.ts
import type { TracksReport } from './state';

type Track = TracksReport[number];

export interface Album {
  key: string; // title and album artist : "Greatest Hits" is many albums
  title: string; // empty for the tracks without an album
  artist: string; // of the album, empty when none of its tracks tells it
  missing: string[]; // columns blank in at least one track
  tracks: Track[];
}

// an album on the shelf, or on its way out of it
export interface Shelved {
  album: Album;
  leaving: boolean;
}

// told to help finding the track, but never missed (see ItunesLibraryParser, src/config/TracksScan.hpp)
const optionalColumns = ['Artist'];

const missingColumns = (track: Track) => Object.keys(track).filter(column => !track[column] && !optionalColumns.includes(column));

// albums with the most tracks first
export function toAlbums(report: TracksReport): Album[] {
  // the artists of each title : tracks without one belong with the others of their album, when there is no doubt
  const artists = new Map<string, Set<string>>();
  for (const track of report) {
    const known = artists.get(track.Album ?? '') ?? new Set();
    if (track['Album Artist']) known.add(track['Album Artist']);
    artists.set(track.Album ?? '', known);
  }

  const albums = new Map<string, Album>();
  for (const track of report) {
    const title = track.Album ?? '';
    const known = artists.get(title) ?? new Set();
    // no title, no album : those tracks stand together
    const artist = title === '' ? '' : track['Album Artist'] || (known.size === 1 ? ([...known][0] ?? '') : '');
    const key = `${title}\n${artist}`;
    const album = albums.get(key) ?? { key, title, artist, missing: [], tracks: [] };
    album.tracks.push(track);
    for (const column of missingColumns(track)) if (!album.missing.includes(column)) album.missing.push(column);
    albums.set(key, album);
  }
  return [...albums.values()].sort((a, b) => b.tracks.length - a.tracks.length);
}

// column => tracks where it is blank, the most frequent first
export function countMissing(report: TracksReport): [string, number][] {
  const counts = new Map<string, number>();
  for (const track of report) for (const column of missingColumns(track)) counts.set(column, (counts.get(column) ?? 0) + 1);
  return [...counts].sort(([, a], [, b]) => b - a);
}

// as the platform writes them : "rock" is "Rock"
export const genreOf = (track: Track) => (track.Genre ?? '').replace(/(^|\s)([a-z])/g, (_, space, letter) => space + letter.toUpperCase());

// genre => tracks of it, the most frequent first
export function countGenres(report: TracksReport): [string, number][] {
  const counts = new Map<string, number>();
  for (const track of report) counts.set(genreOf(track), (counts.get(genreOf(track)) ?? 0) + 1);
  return [...counts].sort(([, a], [, b]) => b - a);
}

// letters only, whatever their case and accents
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// those with "searched" in their name : the ones starting with it first, each in the order given
export function genresNamed(genres: readonly [string, number][], searched: string): [string, number][] {
  const wanted = plain(searched);
  const found = genres.filter(([genre]) => plain(genre).includes(wanted));
  const starts = ([genre]: [string, number]) => plain(genre).startsWith(wanted);
  return [...found.filter(starts), ...found.filter(entry => !starts(entry))];
}

// when the last of its tracks was added : ISO dates, which sort as text
export const addedAt = (album: Album) =>
  album.tracks
    .map(track => track['Date Added'] ?? '')
    .sort()
    .at(-1) ?? '';

// "since" is an ISO date too
export const isNewSince = (album: Album, since: string) => addedAt(album) >= since;

export function lastAddedFirst(albums: readonly Album[]): Album[] {
  const dates = new Map(albums.map(album => [album.key, addedAt(album)]));
  const dateOf = (album: Album) => dates.get(album.key) ?? '';
  return [...albums].sort((a, b) => (dateOf(a) === dateOf(b) ? 0 : dateOf(a) < dateOf(b) ? 1 : -1));
}

// "1998", or "1959–2024", or nothing
export function yearsOf(report: TracksReport): string {
  let [first, last] = [Number.POSITIVE_INFINITY, 0];
  for (const track of report) {
    const year = Number(track.Year);
    if (!(year > 0)) continue;
    first = Math.min(first, year);
    last = Math.max(last, year);
  }
  if (last === 0) return '';
  return first === last ? String(last) : `${first}–${last}`;
}

// thicker with more tracks, within what a title and a click need, and what a shelf can take
export function spineWidth(tracks: number): number {
  return Math.max(24, Math.min(60, Math.round(16 + 3.4 * Math.sqrt(tracks))));
}

// the albums of "next", with those of "previous" it no longer has still at their place, leaving
export function withLeaving(previous: readonly Album[], next: readonly Album[]): Shelved[] {
  const staying = new Set(next.map(album => album.key));
  const shelved = next.map(album => ({ album, leaving: false }));

  let after = -1; // where the last album staying stands
  for (const album of previous) {
    if (staying.has(album.key)) {
      after = shelved.findIndex(({ album: other }) => other.key === album.key);
    } else {
      shelved.splice(++after, 0, { album, leaving: true });
    }
  }
  return shelved;
}

// the album a pressed key goes to, among those shown, or nothing for another key
export function albumAt(albums: readonly Album[], current: Album, key: string): Album | undefined {
  const at = albums.findIndex(album => album.key === current.key);
  const last = albums.length - 1;
  const targets: Record<string, number> = {
    ArrowLeft: at - 1,
    ArrowRight: at + 1,
    PageUp: Math.max(0, at - 10),
    PageDown: Math.min(last, at + 10),
    Home: 0,
    End: last,
  };
  return albums[targets[key] ?? -1];
}

// the next album whose title starts with what is being typed, going round
export function albumNamed(albums: readonly Album[], current: Album, typed: string): Album | undefined {
  const at = albums.findIndex(album => album.key === current.key);
  // another letter of the same word may keep the album found, a new word goes on
  const from = typed.length > 1 ? at : at + 1;
  const wanted = typed.toLocaleLowerCase();
  return [...albums.slice(from), ...albums.slice(0, from)].find(album => album.title.toLocaleLowerCase().startsWith(wanted));
}
