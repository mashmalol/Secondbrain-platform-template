import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    watch: {
      // Raw exports are read-only build inputs, not app sources.
      ignored: ['**/open ai chat/**', '**/chat_sessions/**', '**/public/brain/**']
    }
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500
  }
});
