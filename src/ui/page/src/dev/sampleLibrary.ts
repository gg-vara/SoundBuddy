// SPDX-FileCopyrightText: 2018-2026 Guillaume Vara <guillaume.vara@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

// Made-up tracks left out, to fill the shelf : the columns are those of ItunesLibraryParser (src/config/TracksScan.hpp)
import type { TracksReport } from '../state';

const columns = { a: 'Album Artist', t: 'Track Number', y: 'Year', g: 'Genre' } as const;
type Blank = keyof typeof columns;

// title, tracks, what is blank, year, genre
const albums: [string, number, string, string, string][] = [
  ['Summer Mix 2014', 42, 'a', '2014', 'Pop'],
  ['Harbour Lights Live', 38, 'ay', '2006', 'Rock'],
  ['Kitchen Radio', 33, 'a', '2009', 'Pop'],
  ['Demo Tapes', 31, 't', '1998', 'Indie'],
  ['Night Bus Home', 29, 'a', '2011', 'Electronic'],
  ['Old Sessions, Vol. 2', 27, 'gy', '1983', 'Jazz'],
  ['Wedding Party', 26, 'a', '2016', 'Dance'],
  ['Northern Brass', 24, 't', '1987', 'Jazz'],
  ['Rips from Tom', 23, 'agy', '2004', 'Rock'],
  ['Seven Small Rooms', 22, 'a', '2003', 'Ambient'],
  ['The Long Weekend', 21, 'y', '2010', 'Folk'],
  ['B-Sides and Extras', 20, 't', '2001', 'Rock'],
  ['Cassette 04', 19, 'ay', '1991', 'Punk'],
  ['Slow Traffic', 18, 'a', '2012', 'Trip hop'],
  ['Garden Recordings', 17, 'g', '2018', 'Folk'],
  ['Festival Set', 17, 'a', '2015', 'House'],
  ['Paper Planets', 16, 'a', '2008', 'Indie'],
  ['', 16, 'agty', '2000', 'Pop'],
  ['Glass Orchestra', 15, 't', '1994', 'Classical'],
  ['Coastline', 15, 'a', '2010', 'Pop'],
  ['Rainy Day Tape', 14, 'y', '1999', 'Folk'],
  ['Basement Dub', 14, 'a', '1999', 'Dub'],
  ['Two Left Shoes', 13, 'a', '2005', 'Ska'],
  ['First Snow', 12, 't', '2013', 'Piano'],
  ['Motel Songs', 12, 'a', '2007', 'Country'],
  ['Last Orders', 11, 'a', '2002', 'Rock'],
  ['Echo Park', 10, 'a', '2017', 'Indie'],
  ['Tin Roof', 9, 'a', '1996', 'Blues'],
  ['Paper Moon', 6, 'g', '1975', 'Soul'],
  ['Window Seat', 3, 'y', '2019', 'Pop'],
  ['One Take', 1, 't', '2020', 'Jazz'],
];

const words = [
  'Overture',
  'Half the Way',
  'Lanterns',
  'Open Water',
  'Postcards',
  'Blue Hour',
  'Nobody Home',
  'Second Floor',
  'Tides',
  'Goodnight Now',
];

const singers = ['The Lodgers', 'Mina Roe', 'Tall Order', 'Clement Ash'];

export const sampleReport: TracksReport = albums.flatMap(([album, tracks, blanks, year, genre], shelf) =>
  Array.from({ length: tracks }, (_, index) => {
    const track: Record<string, string> = {
      'Track ID': String(shelf * 100 + index + 1),
      'Disc Number': '1',
      'Track Number': String(index + 1),
      Year: year,
      'Date Added': '2020-01-01T00:00:00Z',
      Name: words[(shelf * 3 + index) % words.length] ?? '',
      'Album Artist': 'The Lodgers',
      Album: album,
      Genre: genre,
      Artist: singers[(shelf + index) % singers.length] ?? '',
    };
    for (const blank of blanks) track[columns[blank as Blank]] = '';
    return track;
  }),
);

const firsts = ['Silver', 'Northern', 'Quiet', 'Electric', 'Paper', 'Golden', 'Distant', 'Velvet', 'Hollow', 'Second', 'Crooked', 'Winter'];
const seconds = ['Harbour', 'Lights', 'Garden', 'Machines', 'Parade', 'Letters', 'Rivers', 'Season', 'Signals', 'Kitchen', 'Mountain'];
const genres = [
  'Rock',
  'Electronic',
  'Jazz',
  'Rock',
  'Pop',
  'Hip hop',
  'Rock',
  'Folk',
  'Electronic',
  'Classical',
  'Soul',
  'Rock',
  'Trip hop',
  'Reggae',
  'Pop',
  'Bossa nova',
  'Variété française',
  'Ambient',
  'Blues',
  'Metal',
];

// as many albums as titles, twelve tracks each on average
export const sampleExport: TracksReport = Array.from({ length: 990 }, (_, album) =>
  Array.from({ length: 1 + ((album * 7) % 23) }, (_, index) => ({
    'Track ID': String(100_000 + album * 100 + index),
    'Disc Number': '1',
    'Track Number': String(index + 1),
    Year: String(1959 + ((album * 13) % 66)),
    'Date Added': new Date(Date.UTC(2026, 11, 20) - album * 5 * 86_400_000).toISOString(),
    Name: words[(album + index) % words.length] ?? '',
    'Album Artist': `${firsts[(album * 5) % firsts.length]} ${seconds[(album * 3) % 7]}`,
    Album: `${firsts[album % firsts.length]} ${seconds[album % seconds.length]}${album < 132 ? '' : ` ${Math.floor(album / 132) + 1}`}`,
    Genre: genres[album % genres.length] ?? '',
  })),
).flat();
