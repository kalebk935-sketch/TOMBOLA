import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(), tailwind(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Tombola', short_name: 'Tombola', lang: 'fr', theme_color: '#14213D', background_color: '#F3F5F9', display: 'standalone',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
      },
      // Hors ligne : seule l'interface est mise en cache, jamais l'API (aucune vente sans serveur).
      workbox: { navigateFallbackDenylist: [/^\/api\//], runtimeCaching: [] },
    }),
  ],
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
