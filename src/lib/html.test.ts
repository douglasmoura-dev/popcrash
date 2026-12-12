import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanHtml, safeUrl } from './html.ts';

test('safeUrl aceita só http(s) e capas locais', () => {
  assert.equal(safeUrl('https://upload.wikimedia.org/a.jpg'), 'https://upload.wikimedia.org/a.jpg');
  assert.equal(safeUrl('/covers/0f8fad5b-d9cb-469f-a165-70867728950e.png'), '/covers/0f8fad5b-d9cb-469f-a165-70867728950e.png');
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:image/png;base64,AA', 'vbscript:x', '/covers/../etc/passwd', '//evil.com/x', '', null, 42]) {
    assert.equal(safeUrl(bad), null, String(bad));
  }
});

test('cleanHtml remove scripts, atributos e handlers', () => {
  const out = cleanHtml('<p onclick="x()">oi<script>alert(1)</script><a href="javascript:x">l</a><img src=x onerror=y></p><iframe></iframe>');
  assert.equal(out, '<p>oil</p>');
});
