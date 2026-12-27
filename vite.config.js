import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
// SINGLE=1 inlines everything into one HTML file (used for the review preview).
// FAKE_STORE=<file> swaps the database client for a stand-in, for tests without a Firebase project.
export default defineConfig({
  base: './',
  plugins: [react(), ...(process.env.SINGLE ? [viteSingleFile()] : [])],
  resolve: process.env.FAKE_STORE ? { alias: { 'firebase/firestore/lite': process.env.FAKE_STORE } } : {},
})
