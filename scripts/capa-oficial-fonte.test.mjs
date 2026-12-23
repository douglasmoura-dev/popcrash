import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capaDaFonteOficial } from './official-art.mjs';
import { siteOficialDeEmpresa } from './padrao-editorial.mjs';

const html = '<head><meta property="og:title" content="Expanding the Worlds of Halo and Warcraft with Skydance">'
  + '<meta property="og:image" content="https://news.xbox.com/en-us/wp-content/uploads/sites/2/2026/12/Skydance-Hero.jpg?w=1920&amp;h=1080"></head>';

test('site oficial de empresa: só empresa/estúdio, nunca veículo nem distribuidor de comunicado', () => {
  assert.equal(siteOficialDeEmpresa('https://news.xbox.com/en-us/2026/12/18/x/'), true);
  assert.equal(siteOficialDeEmpresa('https://blog.br.playstation.com/2026/12/11/y/'), true);
  assert.equal(siteOficialDeEmpresa('https://www.ign.com/articles/z'), false);
  assert.equal(siteOficialDeEmpresa('https://www.prnewswire.com/news-releases/a.html'), false);
  assert.equal(siteOficialDeEmpresa('nada'), false);
});

test('capa oficial da fonte: og:image da notícia com crédito de divulgação', () => {
  const c = capaDaFonteOficial('https://news.xbox.com/en-us/2026/12/18/expanding/', html);
  assert.equal(c.cover_url, 'https://news.xbox.com/en-us/wp-content/uploads/sites/2/2026/12/Skydance-Hero.jpg?w=1920&h=1080');
  assert.match(c.cover_credit, /^Expanding the Worlds of Halo and Warcraft with Skydance \(divulgação \/ news\.xbox\.com\)$/);
  assert.equal(c.cover_source_url, 'https://news.xbox.com/en-us/2026/12/18/expanding/');
});

test('capa oficial da fonte: veículo, sem og:image ou imagem http não viram capa', () => {
  assert.equal(capaDaFonteOficial('https://www.polygon.com/x', html), null);
  assert.equal(capaDaFonteOficial('https://news.xbox.com/x', '<head></head>'), null);
  assert.equal(capaDaFonteOficial('https://news.xbox.com/x', '<meta property="og:image" content="http://news.xbox.com/a.jpg">'), null);
});
