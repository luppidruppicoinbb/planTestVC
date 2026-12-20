import { defineConfig } from 'vite';

// For GitHub Pages project sites the app is served from /<repo-name>/.
// The deploy workflow sets BASE_PATH; locally it defaults to "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
});
