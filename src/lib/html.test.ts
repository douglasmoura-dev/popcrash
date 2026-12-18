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

test('cleanHtml mantém só link interno de matéria ou https', () => {
  assert.equal(cleanHtml('<p><a href="/posts/gta-6" class="x" onclick="y">a</a> <a href="/admin">b</a> <a href="http://x.com">c</a> <a href="https://x.com/a?b=1&c=2">d</a></p>'),
    '<p><a href="/posts/gta-6">a</a> b c <a href="https://x.com/a?b=1&amp;c=2">d</a></p>');
});
