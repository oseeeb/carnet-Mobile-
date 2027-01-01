import { defineConfig } from 'vite';
import paquet from './package.json' with { type: 'json' };

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(process.env.VERSION_APP ?? paquet.version) },
  // WebView Android 84+ et iOS 16+.
  build: { target: ['chrome84', 'safari16'], cssTarget: ['chrome84', 'safari16'], assetsInlineLimit: 0 },
  test: { include: ['tests/*.test.ts'] },
} as never);
