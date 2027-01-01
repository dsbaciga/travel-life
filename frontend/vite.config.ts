import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { materialSymbols } from './vite.icons'
import { visualizer } from 'rollup-plugin-visualizer'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// Read version from package.json
const packageJson = JSON.parse(
  readFileSync(resolve(__dirname, 'package.json'), 'utf-8')
)

// Large libraries that get their own long-cached chunk, by package name. Every package here must
// be imported by the app: a chunk for an unused one is built, preloaded and precached empty.
const VENDOR_CHUNKS: Record<string, string[]> = {
  'vendor-react': ['react', 'react-dom', 'scheduler', 'react-router'],
  'vendor-core': ['axios', 'zustand', 'idb', 'react-hot-toast'],
  'vendor-leaflet': [
    'leaflet',
    'react-leaflet',
    '@react-leaflet/core',
    'leaflet.markercluster',
    '@changey/react-leaflet-markercluster',
  ],
  'vendor-markdown': ['react-markdown', 'remark-gfm'],
  'vendor-query': ['@tanstack/react-query', '@tanstack/react-query-persist-client'],
  // No vendor-emoji: emoji-picker-react is lazy-loaded via React.lazy
  'vendor-dnd': ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
}

/**
 * Matches by path rather than by module name so that a package's subpaths and internals go with
 * it. Listed by name, `react-dom/client` (most of React) fell into the entry chunk, which changes
 * every release, and other parts of React fell into vendor-leaflet and vendor-markdown, so every
 * page, sign-in included, had to download the map and Markdown libraries to start.
 */
function vendorChunk(id: string): string | undefined {
  // Stylesheets stay with the module that imports them, so their cascade order does not change.
  if (/\.css($|\?)/.test(id)) return undefined
  // Helpers the bundler injects everywhere; left to float they create the same false dependencies.
  if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'vendor-react'
  const packageName = id.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]
  if (!packageName) return undefined
  return Object.keys(VENDOR_CHUNKS).find((chunk) => VENDOR_CHUNKS[chunk].includes(packageName))
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Material Symbols icons are bundled at build time (offline-safe); see components/ui/Icon.tsx
    materialSymbols(),
    ...(process.env.ANALYZE ? [visualizer({ open: true, filename: 'dist/stats.html', gzipSize: true, brotliSize: true })] : []),
    VitePWA({
      // Custom service worker (src/sw.ts) so we can handle Web Push events.
      // The SW re-creates the previous generateSW behavior (navigation fallback
      // + runtime caching with identical cache names) - see src/sw.ts.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate', // Automatically activate new service worker versions
      includeAssets: ['favicon.svg', 'favicon.ico', 'robots.txt'],
      manifest: {
        name: 'Travel Life',
        short_name: 'Travel Life',
        description: 'Document your travel adventures with photos, maps, and journals',
        theme_color: '#242830', // navy-800 - matches dark mode header
        background_color: '#151820', // navy-900 - matches dark mode background
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        // nginx caches .png files as immutable: raise ?v= when the icons change
        icons: [
          {
            src: '/icons/icon-72.png?v=2',
            sizes: '72x72',
            type: 'image/png'
          },
          {
            src: '/icons/icon-96.png?v=2',
            sizes: '96x96',
            type: 'image/png'
          },
          {
            src: '/icons/icon-128.png?v=2',
            sizes: '128x128',
            type: 'image/png'
          },
          {
            src: '/icons/icon-144.png?v=2',
            sizes: '144x144',
            type: 'image/png'
          },
          {
            src: '/icons/icon-152.png?v=2',
            sizes: '152x152',
            type: 'image/png'
          },
          {
            src: '/icons/icon-192.png?v=2',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/icons/icon-384.png?v=2',
            sizes: '384x384',
            type: 'image/png'
          },
          {
            src: '/icons/icon-512.png?v=2',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: '/icons/icon-512-maskable.png?v=2',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ],
        categories: ['travel', 'lifestyle', 'productivity'],
        shortcuts: [
          {
            name: 'Home',
            short_name: 'Home',
            description: 'Open Travel Life Home',
            url: '/dashboard',
            icons: [{ src: '/icons/icon-96.png?v=2', sizes: '96x96' }]
          },
          {
            name: 'New Trip',
            short_name: 'New Trip',
            description: 'Create a new trip',
            url: '/trips/new',
            icons: [{ src: '/icons/icon-96.png?v=2', sizes: '96x96' }]
          }
        ],
        // Appears in the phone's share sheet. The service worker (src/sw.ts) takes the
        // POST, parks it and redirects into the app, where the user confirms.
        // The path and limits live in src/utils/shareStash.ts.
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'files',
                accept: [
                  'application/pdf',
                  'image/jpeg',
                  'image/png',
                  'image/webp',
                  'image/heic',
                  'image/heif',
                  'text/csv',
                  '.pdf',
                  '.csv',
                ]
              }
            ]
          }
        },
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Keep install-time precache lean: rarely used non-Latin font subsets
        // (loaded lazily via unicode-range) and large lazy-only chunks are cached
        // on first visit by the runtime CacheFirst routes in src/sw.ts instead.
        globIgnores: [
          '**/assets/*vietnamese*.woff2',
          '**/assets/*greek*.woff2',
          '**/assets/*cyrillic*.woff2',
          '**/assets/emoji-picker-react*.js',
          '**/assets/vendor-leaflet*.js',
          '**/assets/vendor-markdown*.js',
          '**/assets/vendor-dnd*.js',
          '**/assets/countryFacts*.js',
          '**/assets/BulkImportModal*.js',
          '**/assets/ImmichBrowser*.js',
          '**/assets/MobilePairingSettings*.js',
        ],
      },
      devOptions: {
        enabled: false, // Disable in development to avoid confusion
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
  resolve: {
    // Force single React and react-leaflet instances to prevent context errors
    // caused by @changey/react-leaflet-markercluster bundling incompatible versions
    dedupe: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'react-leaflet',
      '@react-leaflet/core',
    ],
  },
  server: {
    watch: {
      usePolling: true,
    },
    host: true,
    strictPort: false,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // Fonts stay separate files: small subsets inlined into the CSS would reach every visitor,
    // where unicode-range downloads only the ones a page uses.
    assetsInlineLimit: (filePath) => (/\.woff2?$/.test(filePath) ? false : undefined),
    rollupOptions: {
      output: {
        // Add hash to filenames for cache busting
        entryFileNames: `assets/[name].[hash].js`,
        chunkFileNames: `assets/[name].[hash].js`,
        assetFileNames: `assets/[name].[hash].[ext]`,
        manualChunks: vendorChunk,
      }
    }
  }
})
