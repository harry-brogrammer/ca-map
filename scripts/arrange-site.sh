#!/usr/bin/env bash
# Pages layout (https://taolaolab.com/ca-map/):
#   /      caMap waterway app (public/song, refreshed by song-refresh before the build)
#   /3d/   the original caMap 3D app (Vite build in dist/, built with base './')
#   /song/ old address of the waterway app: redirects to / and retires its service worker
set -euo pipefail
rm -rf site && mkdir -p site/3d site/song
cp -R public/song/. site/
rsync -a --exclude '/song/' dist/ site/3d/
cat > site/song/index.html <<'HTML'
<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8">
<title>caMap đã chuyển</title>
<meta http-equiv="refresh" content="0; url=../">
<link rel="canonical" href="../">
<script>location.replace("../" + location.search + location.hash);</script>
</head><body><p>caMap đã chuyển về <a href="../">trang chủ</a>.</p></body></html>
HTML
# A page still controlled by the old /song/ service worker gets this one on its next update check:
# it deletes only the old /song/ shell+runtime caches (names carry ":<scope path>", see webapp sw.js),
# unregisters itself and reloads, so /song/ falls through to the redirect above.
cat > site/song/sw.js <<'JS'
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  const scope = ":" + new URL("./", self.location.href).pathname;   // ":/ca-map/song/"
  for (const k of await caches.keys()) if (k.includes(scope)) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url);
})()));
JS
touch site/.nojekyll
echo "site: $(du -sh site | cut -f1) (root: waterway app, /3d/: 3D app)"
