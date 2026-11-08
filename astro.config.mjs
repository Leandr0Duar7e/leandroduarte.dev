import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Astro 7 defaults to 'jsx' whitespace stripping; keep v6 HTML-aware behavior
  compressHTML: true,
  vite: {
    plugins: [tailwindcss()],
  },
});
