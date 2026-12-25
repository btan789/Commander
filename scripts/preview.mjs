// Copies the interface, on sample data, to dist/preview as a plain web page.
import fs from 'node:fs';
fs.rmSync('dist/preview', { recursive: true, force: true });
fs.cpSync('src/renderer', 'dist/preview', { recursive: true });
const f = 'dist/preview/index.html';
fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '').replace('<title>Commander</title>',
  '<title>Commander preview</title>\n<meta name="claude:search" content="Interactive preview of Commander, a Mac command center on sample data. Scroll or drag to turn an orbit of systems around a 24-hour ring; whatever reaches the top opens in the middle. Black and white star map with a touch of ruby.">'));
