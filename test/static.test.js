import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const html = read('index.html');

test('every local asset referenced by index.html exists', () => {
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]).filter((r) => !/^https?:/.test(r));
  assert.ok(refs.length >= 4);
  for (const r of refs) assert.ok(existsSync(new URL(r, root)), `missing ${r}`);
});

test('no runtime hotlinks: scripts, styles and images are all local', () => {
  assert.doesNotMatch(html, /(?:src|<link[^>]*href)="https?:/);
  for (const f of ['style.css', 'app.js', 'engine.js']) assert.doesNotMatch(read(f), /https?:\/\//, f);
});

test('photo is bundled as an 1800x1200 JPEG', () => {
  const buf = readFileSync(new URL('assets/toronto-towers.jpg', root));
  assert.equal(buf.readUInt16BE(0), 0xffd8);
  let i = 2; // walk JPEG segments to the SOF header
  while (i < buf.length) {
    const marker = buf.readUInt16BE(i);
    if (marker >= 0xffc0 && marker <= 0xffc2) {
      assert.deepEqual([buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)], [1800, 1200]);
      return;
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  assert.fail('no SOF marker');
});

test('Pages files and credit are present', () => {
  assert.ok(existsSync(new URL('.nojekyll', root)));
  assert.ok(statSync(new URL('favicon.svg', root)).size > 0);
  for (const doc of [html, read('README.md')]) {
    assert.match(doc, /Sean Pollock \/ Unsplash/);
    assert.match(doc, /unsplash\.com\/photos\/low-angle-photo-of-high-rise-buildings-PhYq704ffdA/);
  }
  assert.match(read('README.md'), /unsplash\.com\/license/);
});

test('facade quad lies inside the photo', () => {
  const quad = JSON.parse(read('app.js').match(/const QUAD = (\[.*\]);/)[1]);
  assert.equal(quad.length, 4);
  for (const [x, y] of quad) assert.ok(x >= 0 && x <= 1800 && y >= 0 && y <= 1200);
});
