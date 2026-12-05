// Lecteur de jeux rétro sur le téléphone : ouvre un jeu gardé dans l'appli (IndexedDB) avec EmulatorJS (GPL-3, émulateurs libretro).
'use strict';
const P = (window.Capacitor && window.Capacitor.Plugins) || {};
const back = () => { location.href = 'index.html#games'; };
document.getElementById('back').onclick = back;
document.getElementById('msg-b').onclick = back;
if (P.App) P.App.addListener('backButton', back);
function fail(t, s) { document.getElementById('msg').hidden = false; document.getElementById('msg-t').textContent = t; document.getElementById('msg-s').textContent = s || ''; }

function openDb() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('flonix-roms', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('roms')) r.result.createObjectStore('roms', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
}
(async () => {
  const id = decodeURIComponent(location.hash.slice(1));
  let rom = null;
  try {
    const db = await openDb();
    rom = await new Promise((ok, ko) => { const q = db.transaction('roms').objectStore('roms').get(id); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); });
  } catch (e) { return fail('Jeu illisible', String(e && e.message || e)); }
  if (!rom || !rom.blob) return fail('Jeu introuvable', 'Il a peut-être été supprimé.');
  // écran : paysage (sauf DS, plus jouable en portrait), toujours allumé
  try { if (P.ScreenOrientation) await P.ScreenOrientation.lock({ orientation: rom.core === 'melonds' ? 'portrait' : 'landscape' }); } catch { /* */ }
  try { if (P.StatusBar) await P.StatusBar.hide(); } catch { /* */ }
  try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch { /* */ }
  // dernière partie (pour « Continuer »)
  try { const db = await openDb(); const tx = db.transaction('roms', 'readwrite'); rom.last = Date.now(); tx.objectStore('roms').put(rom); } catch { /* */ }
  document.title = rom.name;
  window.EJS_player = '#game';
  // N64 : mupen64plus donne un écran noir (avec le son) sur certains téléphones → parallel_n64, prévu pour les mobiles
  window.EJS_core = rom.core === 'mupen64plus_next' ? 'parallel_n64' : rom.core;
  window.EJS_gameName = rom.name;               // nom des sauvegardes
  window.EJS_gameUrl = new File([rom.blob], rom.file || rom.name); // le vrai nom (extension) compte pour Doom, PS1…
  window.EJS_pathtodata = 'emu/data/';
  window.EJS_startOnLoaded = true;
  window.EJS_threads = false;
  window.EJS_color = '#a855f7';
  window.EJS_backgroundColor = '#000000';
  window.EJS_language = 'fr-FR'; // traduction Flonix (emu/data/localization/fr-FR.json)
  window.EJS_onGameStart = () => { document.getElementById('back').style.opacity = '.7'; };
  const s = document.createElement('script');
  s.src = 'emu/data/loader.js';
  s.onerror = () => fail('Émulateur introuvable', 'Réinstalle l’appli Flonix.');
  document.body.appendChild(s);
})();
