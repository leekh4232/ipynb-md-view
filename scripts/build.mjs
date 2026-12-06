// Bundles the renderer (src/render.ts, shared with NotePDF) and its libraries
// into one ES module the viewer page imports.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/render.ts'],
  bundle: true,
  format: 'esm',
  target: 'chrome110',
  minify: true,
  legalComments: 'none',
  outfile: 'extension/vendor/render.js',
});
console.log('built extension/vendor/render.js');
