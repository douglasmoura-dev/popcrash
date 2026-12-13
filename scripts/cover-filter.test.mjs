import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weakCoverName } from './cover-filter.mjs';

test('recusa ícone, logo, linha do tempo e gráfico', () => {
  for (const n of [
    'File:Google_Hangouts_Meet_icon_(2017-2020).png',
    'File:Microsoft_Solitaire_Collection_icon.png',
    'File:Harry_Potter_-_books_and_films_timeline.png',
    'File:Netflix_logo.svg.png',
    'File:Nubank_logo_2021.png',
    'File:Brazil_map.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/a/b/Some_Chart.png',
  ]) assert.equal(weakCoverName(n), true, n);
});

test('aceita foto comum', () => {
  for (const n of [
    'File:Voyager_1_entering_heliosheath_region.jpg',
    'File:Samsung_galaxy_young.jpg',
    'File:Parx_e_Bruna_Surfistinha.jpg',
    'File:Iconic_view_of_Rio.jpg',
    'File:Mapache.jpg',
  ]) assert.equal(weakCoverName(n), false, n);
});
