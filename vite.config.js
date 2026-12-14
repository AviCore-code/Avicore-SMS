import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

// Publishes version.json with the running build, so open pages can tell a new version
// has been deployed and offer an Update button (src/pwa/versionCheck.js).
function versionFile() {
  return {
    name: "avicore-version-file",
    generateBundle() {
      const info = readFileSync(new URL("./src/config/appInfo.js", import.meta.url), "utf8");
      const version = info.match(/version:\s*"([^"]+)"/)?.[1];
      const build = info.match(/build:\s*"([^"]+)"/)?.[1];
      if (!version || !build) throw new Error("appInfo.js needs version and build");
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version, build }) });
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_APP_BASE_PATH");
  const base = env.VITE_APP_BASE_PATH || (mode === "sms" ? "/sms/" : "/");
  const asset = (path) => `${base}${path}`;

  return {
  base,
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: [
        "favicon.png",
        "offline.html",
        "icons/icon-72x72.png",
        "icons/icon-96x96.png",
        "icons/icon-128x128.png",
        "icons/icon-144x144.png",
        "icons/icon-152x152.png",
        "icons/icon-180x180.png",
        "icons/icon-192x192.png",
        "icons/icon-384x384.png",
        "icons/icon-512x512.png",
        "icons/maskable-icon-512x512.png"
      ],
      manifest: {
        id: base,
        name: "Sundance Thailand · AviCore SMS Enterprise",
        short_name: "AviCore SMS",
        description: "Sundance Thailand · Enterprise Aviation Safety Management System",
        start_url: asset("dashboard"),
        scope: base,
        display: "standalone",
        display_override: ["window-controls-overlay", "standalone", "minimal-ui"],
        orientation: "any",
        background_color: "#0a1628",
        theme_color: "#0a1628",
        categories: ["business", "productivity", "utilities"],
        lang: "en",
        dir: "ltr",
        prefer_related_applications: false,
        icons: [
          { src: asset("icons/icon-72x72.png"), sizes: "72x72", type: "image/png" },
          { src: asset("icons/icon-96x96.png"), sizes: "96x96", type: "image/png" },
          { src: asset("icons/icon-128x128.png"), sizes: "128x128", type: "image/png" },
          { src: asset("icons/icon-144x144.png"), sizes: "144x144", type: "image/png" },
          { src: asset("icons/icon-152x152.png"), sizes: "152x152", type: "image/png" },
          { src: asset("icons/icon-180x180.png"), sizes: "180x180", type: "image/png" },
          { src: asset("icons/icon-192x192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
          { src: asset("icons/icon-384x384.png"), sizes: "384x384", type: "image/png", purpose: "any" },
          { src: asset("icons/icon-512x512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
          { src: asset("icons/maskable-icon-512x512.png"), sizes: "512x512", type: "image/png", purpose: "maskable" }
        ],
        shortcuts: [
          { name: "New Safety Report", short_name: "New Report", description: "Create a new safety report", url: asset("report/new"), icons: [{ src: asset("icons/icon-192x192.png"), sizes: "192x192", type: "image/png" }] },
          { name: "Safety Reports", short_name: "Reports", description: "Open the safety report list", url: asset("reports"), icons: [{ src: asset("icons/icon-192x192.png"), sizes: "192x192", type: "image/png" }] },
          { name: "Executive Dashboard", short_name: "Dashboard", description: "Open the executive dashboard", url: asset("dashboard"), icons: [{ src: asset("icons/icon-192x192.png"), sizes: "192x192", type: "image/png" }] }
        ]
      },
      workbox: {
        navigateFallback: asset("index.html"),
        navigateFallbackDenylist: [/^\/functions\//, /^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,webp,woff,woff2,json}"],
        globIgnores: ["**/version.json"],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkFirst",
            options: { cacheName: "avicore-pages-v7", networkTimeoutSeconds: 5, expiration: { maxEntries: 50, maxAgeSeconds: 86400 }, cacheableResponse: { statuses: [0, 200] } }
          },
          {
            urlPattern: /^https:\/\/sms-api\.avicore\.systems\/rest\/v1\//i,
            handler: "NetworkFirst",
            method: "GET",
            options: { cacheName: "avicore-supabase-read-v7", networkTimeoutSeconds: 8, expiration: { maxEntries: 200, maxAgeSeconds: 900 }, cacheableResponse: { statuses: [0, 200] } }
          },
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/storage\/v1\/object\/public\//i,
            handler: "CacheFirst",
            options: { cacheName: "avicore-storage-v7", expiration: { maxEntries: 300, maxAgeSeconds: 604800 }, cacheableResponse: { statuses: [0, 200] } }
          },
          {
            urlPattern: ({ request }) => ["style", "script", "worker", "font"].includes(request.destination),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "avicore-static-v7", expiration: { maxEntries: 200, maxAgeSeconds: 2592000 } }
          },
          {
            urlPattern: ({ request }) => request.destination === "image",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "avicore-images-v7", expiration: { maxEntries: 200, maxAgeSeconds: 2592000 }, cacheableResponse: { statuses: [0, 200] } }
          }
        ]
      },
      devOptions: { enabled: false }
    })
  ],
  build: { sourcemap: false, target: "es2020" }
  };
});
