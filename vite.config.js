import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE_PATH lets the same code deploy to two hosts:
//   GitHub Pages serves the site at /<repo-name>/  -> the deploy workflow sets BASE_PATH=/BeHC/
//   Vercel serves it at /                          -> leave BASE_PATH unset
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
});
