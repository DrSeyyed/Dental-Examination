import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  server: {
    watch: {
      ignored: [
        '**/.tools/**',
        '**/data/**',
        '**/artifacts/**',
        '**/test-results/**',
        '**/output/**',
      ],
    },
  },
  plugins: [
    tailwindcss(),
    sveltekit({
      adapter: adapter(),
      preprocess: vitePreprocess(),
      csp: {
        mode: 'auto',
        directives: {
          'default-src': ['self'],
          'script-src': ['self'],
          'worker-src': ['self', 'blob:'],
          'style-src': ['self', 'unsafe-inline'],
          'connect-src': ['self'],
          'media-src': ['self', 'blob:'],
          'img-src': ['self', 'data:'],
          'object-src': ['none'],
          'frame-ancestors': ['none'],
          'base-uri': ['self'],
          'form-action': ['self'],
        },
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    env: {
      DATABASE_PATH: 'data/test.sqlite',
      AUDIO_STORAGE_PATH: 'data/test-recordings',
      NODE_ENV: 'test',
    },
  },
});
