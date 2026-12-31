import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      useCredentials: true,
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
      manifest: {
        id: '/',
        name: 'بیلیون حساب — سامانه مالی و زنجیره تامین',
        short_name: 'بیلیون حساب',
        description:
          'سامانه جامع حسابداری آفلاین، دفتر کل، مدیریت فاکتورها، انبارداری FIFO، خزانه‌داری و گزارش‌های مالی بیلیون حساب',
        lang: 'fa',
        dir: 'rtl',
        theme_color: '#B50C08',
        background_color: '#F2F5FA',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Precache all core + lazy UI chunks, WOFF2 fonts, and local backgrounds (icons & manifest added automatically by VitePWA)
        globPatterns: [
          'index.html',
          'fonts/*.woff2',
          'assets/*.{js,css}',
          'assets/aistudio/*.webp',
          'assets/cards/*.webp',
        ],
        // Exclude only online-only Firebase cloud sync chunk (lazy-loaded on demand) from offline precache
        globIgnores: [
          '**/vendor-firebase-*',
        ],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/assets/') && /\.(js|css)$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bh-lazy-chunks-v1',
              expiration: {
                maxEntries: 64,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/assets/aistudio/') ||
              url.pathname.startsWith('/assets/cards/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bh-backgrounds-v1',
              expiration: {
                maxEntries: 24,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        // Disabled in dev preview to prevent redundant SW fetch amplification ("Rate exceeded")
        enabled: false,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    cssCodeSplit: true,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      treeshake: true,
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/motion') || id.includes('node_modules/framer-motion')) {
            return 'vendor-motion';
          }
          if (id.includes('node_modules/jspdf') || id.includes('node_modules/html2canvas')) {
            return 'vendor-pdf';
          }
          if (
            id.includes('node_modules/read-excel-file') ||
            id.includes('node_modules/write-excel-file') ||
            id.includes('node_modules/fflate') ||
            id.includes('node_modules/saxen') ||
            id.includes('node_modules/unzipper-esm')
          ) {
            return 'vendor-xlsx';
          }
          if (id.includes('node_modules/qrcode')) {
            return 'vendor-qr';
          }
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'vendor-firebase';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (
            id.includes('/src/core/services/holooExcelImport') ||
            id.includes('/src/core/services/exportUtils') ||
            id.includes('/src/core/services/payrollStatutoryExport')
          ) {
            return 'core-import-export';
          }
          if (
            id.includes('/src/core/services/fxRevaluationEngine') ||
            id.includes('/src/core/services/enterpriseParityChecks')
          ) {
            return 'core-enterprise-reports';
          }
          if (id.includes('/src/core/domain/') || id.includes('/src/core/services/')) {
            return 'core-accounting';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR !== 'true',
    ws: process.env.DISABLE_HMR === 'true' ? false : undefined,
  },
});
