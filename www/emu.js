// Lecteur de jeux rétro sur le téléphone : ouvre un jeu gardé dans l'appli (IndexedDB) avec EmulatorJS (GPL-3, émulateurs libretro).
'use strict';
const P = (window.Capacitor && window.Capacitor.Plugins) || {};
const back = () => { location.href = 'index.html#games'; };
document.getElementById('back').onclick = back;
document.getElementById('msg-b').onclick = back;
if (P.App) P.App.addListener('backButton', back);
function fail(t, s) { document.getElementById('msg').hidden = false; document.getElementById('msg-t').textContent = t; document.getElementById('msg-s').textContent = s || ''; }


// erreurs gardées pour les afficher si le jeu ne démarre pas (au lieu d'un « chargement » sans fin)
const errs = [];
addEventListener('error', (e) => errs.push(String((e && (e.message || (e.error && e.error.message))) || 'erreur')));
addEventListener('unhandledrejection', (e) => errs.push(String((e && e.reason && (e.reason.message || e.reason)) || 'erreur')));

// .zip ouvert par l'appli elle-même (plus fiable sur iPhone que la décompression d'EmulatorJS)
const ROM_EXT = { fceumm: ['nes', 'fds', 'unf', 'unif'], snes9x: ['sfc', 'smc', 'fig', 'swc', 'bs'], mgba: ['gba'], gambatte: ['gbc', 'gb'],
  genesis_plus_gx: ['md', 'gen', 'smd', 'bin', 'sms', 'gg', 'sg', '68k'], mupen64plus_next: ['z64', 'n64', 'v64'], melonds: ['nds'], mednafen_pce: ['pce', 'sgx'],
  handy: ['lnx'], cap32: ['dsk', 'cpr', 'sna'], pcsx_rearmed: ['cue', 'pbp', 'chd', 'bin', 'iso'], prboom: ['wad'] };
async function unzipRom(blob, core) {
  if (core === 'fbneo' || typeof DecompressionStream === 'undefined') return null; // arcade : le zip EST le jeu
  const buf = new Uint8Array(await blob.arrayBuffer()); const dv = new DataView(buf.buffer);
  let eo = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65600); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
  if (eo < 0) return null;
  const n = dv.getUint16(eo + 10, true); let o = dv.getUint32(eo + 16, true); const files = [];
  for (let k = 0; k < n && dv.getUint32(o, true) === 0x02014b50; k++) {
    const meth = dv.getUint16(o + 10, true), csize = dv.getUint32(o + 20, true), usize = dv.getUint32(o + 24, true);
    const nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
    const name = new TextDecoder().decode(buf.subarray(o + 46, o + 46 + nl));
    if (!name.endsWith('/')) files.push({ name, meth, csize, usize, lo });
    o += 46 + nl + xl + cl;
  }
  const want = ROM_EXT[core] || [];
  const ext = (f) => (f.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const pick = files.filter((f) => want.includes(ext(f))).sort((a, b) => want.indexOf(ext(a)) - want.indexOf(ext(b)) || b.usize - a.usize)[0];
  if (!pick || (core === 'pcsx_rearmed' && ext(pick) === 'cue')) return null; // disques en plusieurs fichiers : on laisse le zip
  const lo = pick.lo; const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
  const raw = buf.subarray(start, start + pick.csize);
  let data;
  if (pick.meth === 0) data = raw.slice();
  else if (pick.meth === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  else return null;
  return { blob: new Blob([data]), file: pick.name.split('/').pop() };
}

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
  if (!rom.blob.size) return fail('Jeu vide', 'Le téléchargement s’est mal passé : supprime le jeu (appui long) et télécharge-le de nouveau.');
  // .zip : on en sort le jeu une fois pour toutes (gardé décompressé pour les prochaines fois)
  if (/\.zip$/i.test(rom.file || rom.name)) {
    try {
      const u = await unzipRom(rom.blob, rom.core);
      if (u) { rom.blob = u.blob; rom.file = u.file; try { const db = await openDb(); db.transaction('roms', 'readwrite').objectStore('roms').put(rom); } catch { /* */ } }
    } catch (e) { errs.push('zip : ' + (e && e.message || e)); }
  }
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
  let started = false;
  window.EJS_onGameStart = () => { started = true; document.getElementById('back').style.opacity = '.7'; };
  // pas démarré au bout de 45 s : on explique au lieu de laisser tourner
  setTimeout(() => { if (!started) fail('Le jeu ne démarre pas', `${rom.file || rom.name} · ${window.EJS_core} · ${(rom.blob.size / 1048576).toFixed(1)} Mo${errs.length ? ' · ' + errs.slice(-3).join(' | ') : ''}`); }, 45000);
  const s = document.createElement('script');
  s.src = 'emu/data/loader.js';
  s.onerror = () => fail('Émulateur introuvable', 'Réinstalle l’appli Flonix.');
  document.body.appendChild(s);
})();
