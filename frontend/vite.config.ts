import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // The backend's email links point here (APP_URL).
    port: 5173,
    strictPort: true,
    proxy: { '/v1': 'http://localhost:3100' },
  },
});
