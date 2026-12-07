// Flonix pour Android : compte Flonix, amis, connexion à ses PC (sans demande) et à ceux de ses amis (avec leur accord
// ou leur confiance). Même serveur que Flonix PC ; l'image et les commandes passent directement d'un appareil à l'autre (WebRTC).
'use strict';
const CFG = window.FLONIX_CFG || {};
const Cap = window.Capacitor || null;
const P = (Cap && Cap.Plugins) || {};
const IOS = !!(Cap && Cap.getPlatform && Cap.getPlatform() === 'ios');
const UA = IOS ? 'Flonix-iOS' : 'Flonix-Android';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
const TRUST = { full: '⭐ Tout', kbm: '🖱 Souris + clavier', pad: '🎮 Manette', watch: '👁 Regarder' };
const MODES = { watch: '👁 Regarder', pad: '🎮 Manette', kbm: '🖱 Souris + clavier', full: '🖥 Contrôle total' };

/* ---------------- stockage + réseau ---------------- */
const store = {
  async get(k) { try { if (P.Preferences) return (await P.Preferences.get({ key: k })).value; } catch { /* */ } return localStorage.getItem(k); },
  async set(k, v) { try { if (P.Preferences) { if (v == null) await P.Preferences.remove({ key: k }); else await P.Preferences.set({ key: k, value: v }); return; } } catch { /* */ } if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); },
};
class HttpError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
async function api(method, path, body, timeout = 10000) {
  const headers = { 'X-Flonix-Key': CFG.key, 'User-Agent': UA, 'Content-Type': 'application/json' };
  if (S.token) headers.Authorization = 'Bearer ' + S.token;
  const url = CFG.url.replace(/\/+$/, '') + path;
  let status, data;
  try {
    if (P.CapacitorHttp) { // requête native : pas de blocage CORS, attente longue possible
      const r = await P.CapacitorHttp.request({ url, method, headers, data: body || undefined, connectTimeout: 10000, readTimeout: timeout });
      status = r.status; data = r.data;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch { /* */ } }
    } else {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
      const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
      clearTimeout(t); status = r.status; try { data = await r.json(); } catch { data = null; }
    }
  } catch (e) { throw new HttpError('Serveur Flonix injoignable (connexion internet ?)', 0); }
  if (status !== 200) throw new HttpError((data && data.error) || 'Erreur ' + status, status);
  return data;
}

/* ---------------- état ---------------- */
const S = { token: '', name: '', me: null, mode: 'login', err: '', label: 'Téléphone', busy: false };
function toast(t, err) { const d = document.createElement('div'); d.className = 'toast' + (err ? ' e' : ''); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3500); }
const errMsg = (e) => String((e && e.message) || e);

async function boot() {
  try { if (P.StatusBar) await P.StatusBar.setBackgroundColor({ color: '#0b0716' }); } catch { /* */ }
  try { if (P.Device) { const i = await P.Device.getInfo(); S.label = [i.manufacturer, i.model].filter(Boolean).join(' ').slice(0, 40) || 'Téléphone'; } } catch { /* */ }
  S.token = (await store.get('flonix.token')) || '';
  S.quality = (await store.get('flonix.quality')) || 'fast';
  S.player = (await store.get('flonix.player')) || 'native';
  S.vpad = (await store.get('flonix.vpad')) === '1';
  S.name = (await store.get('flonix.name')) || '';
  if (P.App) P.App.addListener('backButton', () => { if (!$('#rv').hidden) closeView(); else if (P.App.minimizeApp) P.App.minimizeApp(); });
  if (S.token) { S.mode = 'home'; startLoops(); }
  if (location.hash === '#games') { S.tab = 'games'; history.replaceState(null, '', 'index.html'); }
  render();
}

/* ---------------- icônes (traits fins) ---------------- */
const IC = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  stick: '<circle cx="12" cy="7" r="4"/><path d="M12 11v6"/><path d="M5 17h14a2 2 0 0 1 0 4H5a2 2 0 0 1 0-4z"/>',
  screens: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M7.5 8.5h9l-2.5-2.5M16.5 11.5h-9l2.5 2.5"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  pad: '<path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><rect x="2" y="6" width="20" height="12" rx="6"/>',
  kb: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M7 15h10"/>',
  vol: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
};
const ic = (n) => `<svg class="i" viewBox="0 0 24 24">${IC[n] || ''}</svg>`;
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avatar = (name, on, lg) => `<span class="av ${on ? 'on' : ''} ${lg ? 'lg' : ''}" style="--h:${hue(name)}">${esc((String(name)[0] || '?').toUpperCase())}</span>`;
const VERSION = '0.1.0';

/* ---------------- interface ---------------- */
S.tab = 'home';
function render() {
  const a = $('#app');
  if (!S.token) {
    const reg = S.mode === 'reg';
    a.innerHTML = `<div class="login fade">
      <div class="brand"><img src="logo.png" alt=""><h1>FLONIX</h1><p>Ton PC, tes amis, tes jeux.<br>Où que tu sois.</p></div>
      <div class="glass form">
        <div class="seg"><button class="${reg ? '' : 'on'}" data-a="tab" data-m="login">Connexion</button><button class="${reg ? 'on' : ''}" data-a="tab" data-m="reg">Créer un compte</button></div>
        <div class="field">${ic('at')}<input id="u" placeholder="Pseudo" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="20" value="${esc(S.lastUser || '')}"></div>
        <div class="field">${ic('lock')}<input id="p" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" placeholder="Mot de passe${reg ? ' (6 caractères min.)' : ''}" maxlength="128"></div>
        ${reg ? `<div class="field">${ic('lock')}<input id="p2" type="password" placeholder="Confirme le mot de passe" maxlength="128"></div>` : ''}
        <div class="err">${esc(S.err)}</div>
        <button class="btn-pri btn-big" data-a="go">${reg ? 'Créer mon compte' : 'Se connecter'}</button>
      </div>
      <div class="foot">Le même compte que sur Flonix PC.<br>Tes PC apparaîtront ici automatiquement.</div></div>`;
    return;
  }
  const m = S.me || { friends: [], mine: [], incoming: [], outgoing: [], trustIn: [], trustedBy: [] };
  const reqs = (m.incoming || []).length + (m.trustIn || []).length;
  let body = '';
  if (S.tab === 'home') body = homeHtml(m);
  else if (S.tab === 'friends') body = friendsHtml(m);
  else if (S.tab === 'games') body = gamesHtml();
  else body = profileHtml(m);
  a.innerHTML = `<div class="shell fade">
    <div class="bar"><img src="logo.png" alt=""><span class="t">FLONIX</span><button class="btn-ico btn-ghost" data-a="refresh" aria-label="Actualiser">${ic('refresh')}</button></div>
    ${body}</div>
    <nav class="tabs">
      <button class="${S.tab === 'home' ? 'on' : ''}" data-a="nav" data-t="home">${ic('home')}Accueil</button>
      <button class="${S.tab === 'games' ? 'on' : ''}" data-a="nav" data-t="games">${ic('pad')}Jeux</button>
      <button class="${S.tab === 'friends' ? 'on' : ''}" data-a="nav" data-t="friends">${ic('users')}Amis${reqs ? `<i class="badge">${reqs}</i>` : ''}</button>
      <button class="${S.tab === 'profile' ? 'on' : ''}" data-a="nav" data-t="profile">${ic('user')}Profil</button>
    </nav>`;
}
function homeHtml(m) {
  const pcs = (m.mine || []).filter((d) => d.dev === 'pc');
  const on = (m.friends || []).filter((f) => f.online);
  const reqs = (m.incoming || []).length + (m.trustIn || []).length;
  let h = `<div class="hello">Salut ${esc(S.name)} 👋</div><p class="sub">${pcs.length ? 'Ton PC t’attend.' : 'Prêt à jouer ?'}</p>
    <div class="chips"><span class="chip"><span class="pulse"></span><b>${on.length}</b> ami${on.length > 1 ? 's' : ''} en ligne</span><span class="chip">${ic('monitor')}<b>${pcs.length}</b> PC</span></div>`;
  if (reqs) h += `<div class="alert" data-a="nav" data-t="friends">${ic('info')}<div class="grow"><b>${reqs} demande${reqs > 1 ? 's' : ''} en attente</b><small>Touche pour répondre</small></div></div>`;
  h += `<div class="sec"><h2>Mes PC</h2></div>`;
  h += pcs.length ? pcs.map((d) => `<div class="pc"><div class="h"><span class="ic">${ic('monitor')}</span><div class="nm"><b>${esc(d.label || 'Mon PC')}</b><small><span class="pulse"></span>En ligne · contrôle total</small></div></div>
      <div class="duo go"><button class="btn-big" data-a="rc" data-d="${esc(d.id)}" data-n="${esc(d.label || 'Mon PC')}" data-self="1">${ic('monitor')} Bureau</button><button class="btn-pri btn-big" data-a="rc" data-d="${esc(d.id)}" data-n="${esc(d.label || 'Mon PC')}" data-self="1" data-want="tv">${ic('pad')} Jouer</button></div></div>`).join('')
    : '';
  // PC en veille (ou éteint) : bouton Réveiller (paquet envoyé par le serveur sur le réseau de la maison)
  const sleeping = m.sleeping || [];
  h += sleeping.map((d) => { const w = S.waking && S.waking[d.id]; return `<div class="pc"><div class="h"><span class="ic">${ic('monitor')}</span><div class="nm"><b>${esc(d.label || 'Mon PC')}</b><small>${w ? 'Réveil en cours… (jusqu’à 1 min)' : 'En veille ou éteint'}</small></div></div>
      <button class="btn-pri btn-big go" data-a="wake" data-d="${esc(d.id)}" ${w ? 'disabled' : ''}>${w ? '<span class="spin sm"></span> Réveil…' : '⏻ Réveiller'}</button></div>`; }).join('');
  if (!pcs.length && !sleeping.length) h += `<div class="empty">${ic('monitor')}Aucun PC en ligne.<br>Ouvre Flonix sur ton PC avec le compte <b>${esc(S.name)}</b>.</div>`;
  if (on.length) {
    h += `<div class="sec"><h2>Amis en ligne</h2></div><div class="hrow">${on.map((f) => `<div class="hav" data-a="nav" data-t="friends">${avatar(f.name, true)}<span>${esc(f.name)}</span></div>`).join('')}</div>`;
  }
  return h;
}
function friendsHtml(m) {
  const trustedBy = new Map((m.trustedBy || []).map((t) => [t.name.toLowerCase(), t.mode]));
  let h = `<div class="hello">Amis</div><p class="sub">Connecte-toi à leur PC : ils acceptent, ou t’ont donné leur confiance.</p>
    <div class="addbar"><div class="field">${ic('plus')}<input id="addn" placeholder="Ajouter un pseudo" autocapitalize="off" spellcheck="false" maxlength="20"></div><button class="btn-pri btn-ico" data-a="add" aria-label="Ajouter">${ic('plus')}</button></div>`;
  for (const n of m.trustIn || []) {
    h += `<div class="alert alert-col">${avatar(n)}<div class="grow"><b>${esc(n)}</b> demande ta confiance<small>Il pourra se connecter à tes PC sans te demander.</small></div>
      <select data-tsel="${esc(n)}">${Object.entries(TRUST).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <button class="btn-pri btn-sm" data-a="tr" data-x="accept" data-n="${esc(n)}">Accepter</button><button class="btn-sm" data-a="tr" data-x="decline" data-n="${esc(n)}">Refuser</button></div>`;
  }
  for (const n of m.incoming || []) {
    h += `<div class="alert">${avatar(n)}<div class="grow"><b>${esc(n)}</b><small>veut être ton ami</small></div><button class="btn-pri btn-sm" data-a="fr" data-x="accept" data-n="${esc(n)}">Accepter</button><button class="btn-sm btn-ico" data-a="fr" data-x="decline" data-n="${esc(n)}" aria-label="Refuser">${ic('x')}</button></div>`;
  }
  const list = [...(m.friends || [])].sort((x, y) => (y.online - x.online) || x.name.localeCompare(y.name));
  h += list.map((f) => {
    const pcsF = (f.devices || []).filter((d) => d.dev === 'pc');
    const t = trustedBy.get(f.name.toLowerCase());
    const st = f.game ? `<small class="game">🎮 ${esc(f.game)}</small>` : `<small>${f.online ? (f.pc ? 'En ligne sur son PC' : 'En ligne sur son téléphone') : 'Hors ligne'}</small>`;
    return `<div class="fr ${f.online ? '' : 'off'}">${avatar(f.name, f.online)}<div class="grow"><b>${esc(f.name)}${t ? `<span class="trust" title="Il te fait confiance">${ic('shield')}</span>` : ''}</b>${st}</div>
      ${pcsF.slice(0, 1).map((d) => `<button class="${t ? 'btn-pri' : ''} btn-sm" data-a="rc" data-d="${esc(d.id)}" data-n="${esc(f.name)}">${ic('monitor')}${t ? 'Connecter' : 'Demander'}</button>`).join('')}</div>`;
  }).join('') || `<div class="empty">${ic('users')}Pas encore d’amis.<br>Ajoute-les avec leur pseudo Flonix.</div>`;
  if ((m.outgoing || []).length) h += `<p class="pending">En attente de réponse : ${m.outgoing.map(esc).join(', ')}</p>`;
  return h;
}
function profileHtml(m) {
  return `<div class="glass prof">${avatar(S.name, true, true)}<h2>${esc(S.name)}</h2><p>Compte Flonix</p></div>
    <div class="glass list">
      <div class="li">${ic('phone')}<span>Cet appareil</span><small>${esc(S.label)}</small></div>
      <div class="li">${ic('users')}<span>Amis</span><small>${(m.friends || []).length}</small></div>
      <div class="li">${ic('shield')}<span>Me font confiance</span><small>${(m.trustedBy || []).length}</small></div>
      <div class="li">${ic('monitor')}<span>Image à distance</span><span class="seg seg-s"><button class="${S.quality !== 'hq' ? 'on' : ''}" data-a="qual" data-q="fast">⚡ Ultra fluide</button><button class="${S.quality === 'hq' ? 'on' : ''}" data-a="qual" data-q="hq">Qualité</button></span></div>
      <div class="li"${P.FlonixRemote ? '' : ' hidden'}>${ic('play')}<span>Lecteur « Jouer »</span><span class="seg seg-s"><button class="${S.player !== 'web' ? 'on' : ''}" data-a="player" data-p="native">⚡ Natif</button><button class="${S.player === 'web' ? 'on' : ''}" data-a="player" data-p="web">Web</button></span></div>
      <div class="li">${ic('pad')}<span>Manette</span><small>${pad() ? 'détectée' : 'branche-la pour jouer'}</small></div>
      <div class="li">${ic('info')}<span>Version</span><small>${VERSION}</small></div>
    </div>
    <p class="pending" style="text-align:center;margin:16px 4px">La confiance se gère depuis Flonix sur PC (Jouer ensemble).</p>
    <button class="btn-dan btn-big" data-a="logout">${ic('out')} Se déconnecter</button>`;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const d = b.dataset;
  try {
    if (d.a === 'tab') { S.mode = d.m; S.err = ''; render(); }
    if (d.a === 'nav') { S.tab = d.t; render(); scrollTo(0, 0); }
    if (d.a === 'player') { S.player = d.p; await store.set('flonix.player', d.p); render(); toast(d.p === 'web' ? 'Lecteur web (compatibilité)' : 'Lecteur natif : le moins de latence'); }
    if (d.a === 'qual') { S.quality = d.q; await store.set('flonix.quality', d.q); render(); toast(d.q === 'hq' ? 'Image : qualité (1080p)' : 'Image : ultra fluide (720p, moins de latence)'); }
    if (d.a === 'go') await login();
    if (d.a === 'logout') { if (!confirm('Se déconnecter de Flonix sur ce téléphone ?')) return; try { await api('POST', '/auth/logout', {}); } catch { /* */ } await forget(); }
    if (d.a === 'refresh') { await presence(); toast('À jour'); }
    if (d.a === 'add') { const n = $('#addn').value.trim(); if (!n) return; S.me = await api('POST', '/friends/add', { name: n }); render(); toast('Demande envoyée à ' + n); }
    if (d.a === 'fr') { S.me = await api('POST', '/friends/' + d.x, { name: d.n }); render(); }
    if (d.a === 'tr') {
      const sel = document.querySelector(`[data-tsel="${CSS.escape(d.n)}"]`); const mode = sel ? sel.value : 'full';
      if (d.x === 'accept' && !confirm(`${d.n} pourra se connecter à tes PC sans te demander (${TRUST[mode]}). Tu peux la retirer depuis Flonix PC. Continuer ?`)) return;
      S.me = await api('POST', '/trust/' + d.x, { name: d.n, mode }); render();
    }
    if (d.a === 'wake') await wakePc(d.d);
    if (d.a === 'rc') await connect(d.d, d.n, !!d.self, d.want || '');
  } catch (err) { if (err.status === 401 && /Session expirée/.test(err.message)) { await expired(); toast('Compte momentanément refusé par le serveur : réessaie dans un moment.', true); } else toast(errMsg(err), true); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && ['u', 'p', 'p2'].includes(e.target.id)) login(); if (e.key === 'Enter' && e.target.id === 'addn') document.querySelector('[data-a=add]').click(); });

async function login() {
  const u = ($('#u') || {}).value || '', p = ($('#p') || {}).value || '';
  const reg = S.mode === 'reg';
  if (!u.trim() || !p) { S.err = 'Entre ton pseudo et ton mot de passe.'; return render(); }
  if (reg && p !== (($('#p2') || {}).value || '')) { S.err = 'Les deux mots de passe ne sont pas identiques.'; return render(); }
  try {
    const r = await api('POST', reg ? '/auth/register' : '/auth/login', { user: u.trim(), pass: p, dev: 'phone' }, 15000);
    S.token = r.token; S.name = r.name; S.err = ''; S.mode = 'home'; S.tab = 'home';
    await store.set('flonix.token', S.token); await store.set('flonix.name', S.name);
    startLoops(); render();
  } catch (e) { S.err = errMsg(e); render(); }
}
// « Session expirée » passagère (serveur redémarré…) : on reste connecté, déconnexion seulement après 3 jours de refus
async function expired() { const f = +(await store.get('flonix.first401')) || 0; if (!f) await store.set('flonix.first401', String(Date.now())); else if (Date.now() - f > 3 * 86400000) { await store.set('flonix.first401', null); await forget(); } }
async function forget() { S.lastUser = S.name; S.token = ''; S.me = null; S.mode = 'login'; await store.set('flonix.token', null); stopLoops(); render(); }

// réveil d'un PC : le serveur envoie le paquet, puis on surveille jusqu'à ce que Flonix PC réapparaisse en ligne
function wakeLocal(id) { // en plus du serveur : le téléphone envoie lui-même le paquet s'il est sur le Wi-Fi de la maison
  const w = ((S.me && S.me.sleeping) || []).find((d) => d.id === id);
  if (w && w.mac && P.FlonixPerf && P.FlonixPerf.wol) P.FlonixPerf.wol({ mac: w.mac, bcast: w.bcast || '255.255.255.255' }).catch(() => {});
}
async function wakePc(id) {
  S.waking = S.waking || {};
  wakeLocal(id);
  try { await api('POST', '/wake', { id }); } catch (e) { if (!(P.FlonixPerf && P.FlonixPerf.wol)) throw e; }
  S.waking[id] = Date.now(); render(); toast('⏻ Réveil envoyé à ton PC');
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    await new Promise((r) => setTimeout(r, 3000));
    try { await presence(); } catch { /* */ }
    if ((S.me && S.me.mine || []).some((d) => d.id === id)) { delete S.waking[id]; render(); toast('✅ Ton PC est réveillé'); return; }
    if (Date.now() - t0 > 30000 && Date.now() - t0 < 33500) { wakeLocal(id); try { await api('POST', '/wake', { id }); } catch { /* */ } } // 2e essai
  }
  delete S.waking[id]; render();
  toast('Ton PC ne répond pas. Vérifie qu’il est branché au réseau par câble et que Flonix est ouvert.', true);
}
/* ---------------- présence + boîte aux lettres ---------------- */
let presT = null, pollRun = 0;
async function presence() {
  S.me = await api('POST', '/presence', { label: S.label });
  if (S.me.name && S.me.name !== S.name) { S.name = S.me.name; store.set('flonix.name', S.name); }
  if ($('#rv').hidden && !document.activeElement.matches('input, select')) render();
}
function startLoops() {
  stopLoops();
  presence().then(() => store.set('flonix.first401', null)).catch((e) => { if (e.status === 401 && /Session expirée/.test(e.message)) expired(); });
  // appli ouverte : toutes les 15 s (le serveur prévient aussi dès qu'un PC part en veille ou revient)
  presT = setInterval(() => { if (!document.hidden) presence().catch(() => {}); }, 15000);
  const run = ++pollRun;
  (async () => {
    while (run === pollRun && S.token) {
      try {
        const msgs = await api('GET', '/rc/poll', null, 35000);
        for (const m of Array.isArray(msgs) ? msgs : []) onMessage(m);
      } catch (e) {
        if (e.status === 401 && /Session expirée/.test(e.message)) { await expired(); await new Promise((r) => setTimeout(r, 60000)); continue; }
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  })();
}
function stopLoops() { clearInterval(presT); presT = null; pollRun++; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token) presence().catch(() => {}); });
const rcSend = (to, t, sid, data) => api('POST', '/rc/send', { to, t, sid, data }, 15000);

function onMessage(m) {
  if (!m) return;
  if (m.t === 'acc-ping') { presence().then(() => { if ((S.me.trustIn || []).length) toast('🤝 Nouvelle demande de confiance'); }).catch(() => {}); return; }
  if (!m.from) return;
  if (m.t === 'rc-req') { rcSend(m.from.device, 'rc-no', m.sid, { why: 'Un téléphone ne peut pas être contrôlé à distance.' }).catch(() => {}); return; }
  if (!V || m.sid !== V.sid || m.from.device !== V.to) return;
  if (m.t === 'rc-no') return viewEnd((m.data && m.data.why) || 'Refusé.');
  if (m.t === 'rc-bye') { if (V.native) return closeView(); return viewEnd('L’autre PC a mis fin à la connexion.'); }
  if (m.t === 'rc-offer') return onOffer(m.data || {});
}

/* ---------------- connexion à distance (écran) ---------------- */
let V = null; // { sid, to, name, self, pc, kbm, inp, mode, connected }
const can = (k) => V && (V.mode === 'full' || V.mode === k);
function wait(t, s, spin = true) { $('#rv-wait').style.display = t ? '' : 'none'; if (t) { $('#rv-wt').textContent = t; $('#rv-ws').textContent = s || ''; $('#rv-spin').classList.toggle('off', !spin); } }
async function connect(device, name, self, want) {
  if (V) return;
  V = { sid: Math.random().toString(16).slice(2, 18), to: device, name, self, want, mode: null, connected: false };
  $('#rv').hidden = false;
  wait(self ? `Connexion à « ${name} »…` : `En attente de ${name}…`, want === 'tv' ? 'Flonix s’ouvre en mode TV sur ton PC : utilise ta manette.' : self ? 'Ton PC : pas besoin d’accord.' : 'Ton ami doit accepter sur son PC (sauf s’il t’a donné sa confiance).');
  try { if (P.StatusBar) await P.StatusBar.hide(); } catch { /* */ }
  try { if (P.ScreenOrientation) await P.ScreenOrientation.lock({ orientation: 'landscape' }); } catch { /* */ }
  try { if (navigator.wakeLock) V.lock = await navigator.wakeLock.request('screen'); } catch { /* */ }
  try { if (P.FlonixPerf) await P.FlonixPerf.acquire(); } catch { /* */ } // Wi-Fi sans mise en veille = moins de latence
  try { await rcSend(device, 'rc-req', V.sid, { want: want || '', q: S.quality }); } catch (e) { viewEnd(errMsg(e)); }
}
function iceDone(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((res) => { const t = setTimeout(res, 3000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
}
async function onOffer(o) {
  V.mode = o.mode || 'watch';
  // « Jouer » : lecteur natif (image directe à l'écran, comme Shadow / Moonlight) ; le reste garde l'écran web
  if (V.want === 'tv' && P.FlonixRemote && S.player !== 'web') {
    try {
      wait('Ouverture du lecteur…', 'Lecteur natif : le moins de latence possible.');
      V.native = true;
      const r = await P.FlonixRemote.start({ sdp: o.sdp, name: V.name });
      await rcSend(V.to, 'rc-ans', V.sid, { sdp: r.sdp });
      V.connected = true;
      return;
    } catch (e) { V.native = false; toast('Lecteur natif indisponible : ' + errMsg(e), true); }
  }
  wait('Connexion…', 'Accès : ' + (MODES[V.mode] || V.mode));
  const pc = V.pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
  // image et son arrivent séparément (pas de synchro qui retarde l'image) ; aucune mémoire tampon
  const ms = new MediaStream();
  pc.ontrack = (e) => { const v = $('#rv-v'); ms.addTrack(e.track); if (v.srcObject !== ms) v.srcObject = ms; try { e.receiver.jitterBufferTarget = 0; } catch { /* */ } try { e.receiver.playoutDelayHint = 0; } catch { /* */ } v.play().catch(() => {}); };
  pc.ondatachannel = (e) => {
    if (e.channel.label === 'in') { V.inp = e.channel; V.inp.binaryType = 'arraybuffer'; }
    if (e.channel.label === 'kbm') { V.kbm = e.channel; V.kbm.onmessage = (m) => { try { const j = JSON.parse(m.data); if (j.t === 'pong') V.rtt = Math.round(performance.now() - j.at); if (j.t === 'games') showGames(j.list || []); if (j.t === 'cover') setCover(j.id, j.url); if (j.t === 'screen') toast(j.n > 1 ? `🖥 Écran ${j.i + 1} / ${j.n}` : 'Un seul écran sur ce PC'); if (j.t === 'quitgame') toast(j.names && j.names.length ? '⏹ Fermé : ' + j.names.join(', ') : 'Aucun jeu lancé sur ton PC'); } catch { /* */ } }; }
  };
  pc.onconnectionstatechange = () => {
    if (!V) return;
    const s = pc.connectionState;
    if (s === 'connected') { V.connected = true; wait(null); dimTop(); if (P.FlonixPerf && can('pad')) P.FlonixPerf.padCapture({ on: true }).catch(() => {}); $('#rv-kb').style.display = can('kbm') ? '' : 'none'; $('#rv-gm').hidden = !V.self; $('#rv-stop').hidden = !V.self; $('#rv-vp').hidden = !can('pad'); $('#rv-scr').hidden = !can('kbm'); vpadShow(S.vpad); }
    if (s === 'failed') viewEnd('Les deux réseaux n’arrivent pas à se joindre directement.');
  };
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await iceDone(pc);
    await rcSend(V.to, 'rc-ans', V.sid, { sdp: pc.localDescription.sdp });
  } catch (e) { viewEnd(errMsg(e)); }
}
function viewEnd(why) { if (!V) return; V.connected = false; try { V.pc && V.pc.close(); } catch { /* */ } wait('Connexion terminée', why, false); }
async function closeView() {
  if (!V) return;
  const v = V; V = null;
  if (v.native && P.FlonixRemote) P.FlonixRemote.stop().catch(() => {});
  rcSend(v.to, 'rc-bye', v.sid, {}).catch(() => {});
  try { v.pc && v.pc.close(); } catch { /* */ }
  try { v.lock && v.lock.release(); } catch { /* */ }
  try { if (P.FlonixPerf) { P.FlonixPerf.padCapture({ on: false }); P.FlonixPerf.release(); } } catch { /* */ }
  NP = null;
  $('#rv-v').srcObject = null; $('#rv').hidden = true; $('#rv-keys').hidden = true; $('#rv-games').hidden = true; $('#rv-gm').hidden = true; $('#rv-stop').hidden = true; $('#rv-vp').hidden = true; $('#rv-scr').hidden = true; vpadShow(false, true); $('#rv-cursor').style.display = 'none';
  try { if (P.ScreenOrientation) await P.ScreenOrientation.unlock(); } catch { /* */ }
  try { if (P.StatusBar) await P.StatusBar.show(); } catch { /* */ }
  render();
}
$('#rv-kb').innerHTML = ic('kb'); $('#rv-snd').innerHTML = ic('mute'); $('#rv-q').innerHTML = ic('x');
$('#rv-gm').innerHTML = ic('pad'); $('#rv-stop').innerHTML = ic('stop'); $('#rv-scr').innerHTML = ic('screens');
// écran suivant du PC (2 écrans ou plus)
$('#rv-scr').onclick = () => { if (V && V.kbm && V.kbm.readyState === 'open') V.kbm.send(JSON.stringify({ t: 'screen' })); dimTop(); };
// fermer le jeu en cours sur son PC (pas de clavier sous la main pour Alt+F4)
$('#rv-stop').onclick = () => { if (!V || !V.kbm || V.kbm.readyState !== 'open') return; if (confirm('Fermer le jeu en cours sur ton PC ?')) V.kbm.send(JSON.stringify({ t: 'quitgame' })); }; $('#rv-gx').innerHTML = ic('x');
// mes jeux : liste demandée au PC (seulement le sien), lancement à distance
$('#rv-gm').onclick = () => { $('#rv-games').hidden = false; $('#rv-gl').innerHTML = '<div class="spin"></div>'; if (V && V.kbm && V.kbm.readyState === 'open') V.kbm.send(JSON.stringify({ t: 'games' })); };
$('#rv-gx').onclick = () => { $('#rv-games').hidden = true; };
let GAMES = [], gFilter = 'all';
const covers = new Map();
function showGames(list) { GAMES = list; drawGames(); }
function drawGames() {
  const list = GAMES.filter((g) => gFilter === 'all' || g.kind === gFilter);
  const nEmu = GAMES.filter((g) => g.kind === 'emu').length;
  $('#rv-gf').innerHTML = nEmu ? ['all', 'pc', 'emu'].map((k) => `<button class="${gFilter === k ? 'on' : ''}" data-gf="${k}">${{ all: 'Tous', pc: 'PC', emu: 'Consoles' }[k]}</button>`).join('') : '';
  $('#rv-gl').innerHTML = list.length ? list.map((g) => { const cv = g.cover || covers.get(g.id) || ''; return `<button class="gc ${g.kind === 'emu' ? 'emu' : ''}" data-gid="${esc(g.id)}" data-gn="${esc(g.name)}">${cv ? `<img src="${esc(cv)}" alt="" loading="lazy">` : ''}${g.kind === 'emu' && g.sys ? `<em>${esc(g.sys)}</em>` : ''}<span>${esc(g.name)}</span></button>`; }).join('') : '<p class="pending">Aucun jeu trouvé sur ce PC.</p>';
}
function setCover(id, url) { covers.set(id, url); const b = document.querySelector(`#rv-gl [data-gid="${CSS.escape(id)}"]`); if (b && !b.querySelector('img')) b.insertAdjacentHTML('afterbegin', `<img src="${url}" alt="">`); }
document.addEventListener('click', (e) => { const b = e.target.closest('[data-gf]'); if (b) { gFilter = b.dataset.gf; drawGames(); } });
$('#rv-gl').addEventListener('click', (e) => {
  const b = e.target.closest('[data-gid]'); if (!b || !V || !V.kbm || V.kbm.readyState !== 'open') return;
  V.kbm.send(JSON.stringify({ t: 'launch', id: b.dataset.gid }));
  $('#rv-games').hidden = true; toast('▶ Lancement de ' + b.dataset.gn + '…');
});
$('#rv-q').onclick = closeView; $('#rv-wq').onclick = closeView;
$('#rv-snd').onclick = () => { const v = $('#rv-v'); v.muted = !v.muted; $('#rv-snd').innerHTML = ic(v.muted ? 'mute' : 'vol'); };
let dimT = null;
function dimTop() { $('#rv-top').classList.remove('dim'); clearTimeout(dimT); dimT = setTimeout(() => { if (!$('#rv-keys').hidden || !$('#rv-games').hidden) return dimTop(); $('#rv-top').classList.add('dim'); }, 3000); }
$('#rv-top').addEventListener('touchstart', () => dimTop(), { passive: true });
setInterval(async () => {
  if (!V || !V.connected) return;
  if (V.kbm && V.kbm.readyState === 'open') V.kbm.send(JSON.stringify({ t: 'ping', at: performance.now() }));
  let fps = null; try { (await V.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') fps = s.framesPerSecond; }); } catch { /* */ }
  $('#rv-dot').className = 'dot ' + (V.rtt == null ? '' : V.rtt < 70 ? 'ok' : V.rtt < 140 ? '' : 'bad');
  $('#rv-t').textContent = `${V.name} · ${MODES[V.mode] || ''}${V.rtt != null ? ' · ' + V.rtt + ' ms' : ''}${fps ? ' · ' + Math.round(fps) + ' i/s' : ''}${can('pad') && !pad() && !NP && !S.vpad ? ' · branche une manette ou 🎮' : ''}`;
}, 1000);

/* ---- tactile → souris : toucher = clic, glisser = déplacer, appui long = clic droit, 2 doigts = molette ---- */
const send = (m) => { if (V && V.connected && V.kbm && V.kbm.readyState === 'open' && can('kbm')) V.kbm.send(JSON.stringify(m)); };
function relPos(x, y) {
  const v = $('#rv-v'), r = v.getBoundingClientRect(); const vw = v.videoWidth || 16, vh = v.videoHeight || 9;
  const s = Math.min(r.width / vw, r.height / vh), w = vw * s, h = vh * s;
  return { x: Math.max(0, Math.min(1, (x - r.left - (r.width - w) / 2) / w)), y: Math.max(0, Math.min(1, (y - r.top - (r.height - h) / 2) / h)) };
}
let curT = null;
function cursorAt(x, y) { const c = $('#rv-cursor'); c.style.display = 'block'; c.style.opacity = '1'; c.style.left = x + 'px'; c.style.top = y + 'px'; clearTimeout(curT); curT = setTimeout(() => { c.style.opacity = '0'; }, 1500); }
let tch = null;
const rv = $('#rv');
rv.addEventListener('touchstart', (e) => {
  if (e.target.closest('#rv-top, #rv-keys, #rv-wait, #rv-games, #rv-vpad')) return;
  e.preventDefault(); dimTop();
  if (!can('kbm')) return; // mode Jouer aussi : toucher = clic (menus du mode TV au doigt)
  if (e.touches.length === 2) { tch = { two: true, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 }; return; }
  const t = e.touches[0];
  tch = { x: t.clientX, y: t.clientY, t: Date.now(), moved: false, long: setTimeout(() => { if (tch && !tch.moved) { const p = relPos(tch.x, tch.y); send({ t: 'm', ...p }); send({ t: 'd', b: 2 }); send({ t: 'u', b: 2 }); tch.done = true; if (navigator.vibrate) navigator.vibrate(30); } }, 550) };
  cursorAt(t.clientX, t.clientY);
}, { passive: false });
rv.addEventListener('touchmove', (e) => {
  if (!tch || !can('kbm')) return;
  e.preventDefault();
  if (tch.two && e.touches.length >= 2) {
    const y = (e.touches[0].clientY + e.touches[1].clientY) / 2, dy = y - tch.y;
    if (Math.abs(dy) > 12) { send({ t: 'w', d: Math.round(dy * 4) }); tch.y = y; }
    return;
  }
  const t = e.touches[0];
  if (Math.hypot(t.clientX - tch.x, t.clientY - tch.y) > 10) { tch.moved = true; clearTimeout(tch.long); }
  if (tch.moved) { tch.x = t.clientX; tch.y = t.clientY; cursorAt(t.clientX, t.clientY); send({ t: 'm', ...relPos(t.clientX, t.clientY) }); }
}, { passive: false });
rv.addEventListener('touchend', (e) => {
  if (!tch) return;
  clearTimeout(tch.long);
  if (!tch.two && !tch.moved && !tch.done && Date.now() - tch.t < 550) { const p = relPos(tch.x, tch.y); send({ t: 'm', ...p }); send({ t: 'd', b: 0 }); send({ t: 'u', b: 0 }); }
  if (!e.touches.length) tch = null;
});
// clavier : texte tapé envoyé tel quel, touches spéciales par boutons
$('#rv-kb').onclick = () => { const k = $('#rv-keys'); k.hidden = !k.hidden; if (!k.hidden) setTimeout(() => $('#rv-in').focus(), 50); };
$('#rv-in').addEventListener('input', (e) => { const t = e.target.value; if (t) { send({ t: 'txt', s: t.slice(0, 200) }); e.target.value = ''; } });
$('#rv-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send({ t: 'kd', c: 'Enter' }); send({ t: 'ku', c: 'Enter' }); } if (e.key === 'Backspace' && !e.target.value) { send({ t: 'kd', c: 'Backspace' }); send({ t: 'ku', c: 'Backspace' }); } });
$('#rv-keys').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; send({ t: 'kd', c: b.dataset.k }); send({ t: 'ku', c: b.dataset.k }); $('#rv-in').focus(); });

/* ---- manette (Bluetooth / USB branchée au téléphone) ---- */
const pad = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].find((g) => g && g.connected);
const ax = (x) => Math.max(-32768, Math.min(32767, Math.round((Math.abs(x) < 0.08 ? 0 : x) * 32767)));
let lastBuf = '', lastSend = 0;
// manette lue par Android (toutes les touches) : envoyée dès qu'elle change
let NP = null;
if (P.FlonixPerf && P.FlonixPerf.addListener) P.FlonixPerf.addListener('pad', (d) => { NP = d; loop(); });
function physState() {
  if (NP) return { mask: NP.b >>> 0, lx: NP.lx, ly: NP.ly, rx: NP.rx, ry: NP.ry, lt: NP.lt, rt: NP.rt };
  const gp = pad(); if (!gp) return null;
  let mask = 0;
  gp.buttons.forEach((b, i) => { if (i < 17 && (b.pressed || b.value > 0.5)) mask |= (1 << i); });
  return { mask, lx: gp.axes[0] || 0, ly: gp.axes[1] || 0, rx: gp.axes[2] || 0, ry: gp.axes[3] || 0, lt: (gp.buttons[6] && gp.buttons[6].value) || 0, rt: (gp.buttons[7] && gp.buttons[7].value) || 0 };
}
// vraie manette + manette tactile ensemble
function padState() {
  const p = physState();
  if (!S.vpad) return p;
  const v = VP, z = { mask: 0, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 }, q = p || z;
  const lOn = v.lx || v.ly, rOn = v.rx || v.ry;
  return { mask: (q.mask | v.mask) >>> 0, lx: lOn ? v.lx : q.lx, ly: lOn ? v.ly : q.ly, rx: rOn ? v.rx : q.rx, ry: rOn ? v.ry : q.ry, lt: Math.max(q.lt, v.mask & 64 ? 1 : 0), rt: Math.max(q.rt, v.mask & 128 ? 1 : 0) };
}

/* ---- manette tactile (bouton 🎮 de la barre ; même disposition que le lecteur natif VirtualPadView.java) ---- */
const VP = { mask: 0, lx: 0, ly: 0, rx: 0, ry: 0, touch: new Map(), last: [0, 0] };
const VBTN = [[0, .875, .80, .075, 'A'], [1, .945, .64, .075, 'B'], [2, .805, .64, .075, 'X'], [3, .875, .48, .075, 'Y'],
  [6, .075, .12, .065, 'LT'], [4, .175, .12, .065, 'LB'], [5, .825, .12, .065, 'RB'], [7, .925, .12, .065, 'RT'],
  [8, .42, .90, .05, '⧉'], [16, .50, .90, .05, '◎'], [9, .58, .90, .05, '≡']];
const VDPAD = [.27, .78, .13], VSTICK = [[.11, .55, .16], [.70, .78, .15]];
function vpadShow(on, keep) {
  const c = $('#rv-vpad');
  if (!keep) { S.vpad = !!on; store.set('flonix.vpad', on ? '1' : null); }
  c.hidden = !on; VP.touch.clear(); VP.mask = 0; VP.lx = VP.ly = VP.rx = VP.ry = 0;
  $('#rv-vp').innerHTML = ic('stick'); $('#rv-vp').classList.toggle('on', !!on);
  if (on) vpadDraw();
  loop();
}
$('#rv-vp').onclick = () => { vpadShow(!S.vpad); toast(S.vpad ? '🎮 Manette tactile affichée' : 'Manette tactile cachée'); dimTop(); };
function vpadSize() { const c = $('#rv-vpad'), r = c.getBoundingClientRect(), d = devicePixelRatio || 1; if (c.width !== Math.round(r.width * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } return { W: r.width, H: r.height, d }; }
function vpadDraw() {
  const c = $('#rv-vpad'); if (c.hidden) return;
  const { W, H, d } = vpadSize(), g = c.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
  g.lineWidth = H * 0.006; g.strokeStyle = 'rgba(255,255,255,.6)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${H * 0.045}px system-ui, sans-serif`;
  const on = (i) => VP.mask & (1 << i), purple = 'rgba(139,92,246,.8)', dark = 'rgba(0,0,0,.2)';
  for (const [i, x, y, r, t] of VBTN) { g.beginPath(); g.arc(x * W, y * H, r * H, 0, 7); g.fillStyle = on(i) ? purple : dark; g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.87)'; g.fillText(t, x * W, y * H); }
  const dx = VDPAD[0] * W, dy = VDPAD[1] * H, dr = VDPAD[2] * H, a = dr * 0.36;
  for (const [i, ox, oy] of [[12, 0, -1], [13, 0, 1], [14, -1, 0], [15, 1, 0]]) {
    const cx = dx + ox * dr * 0.62, cy = dy + oy * dr * 0.62;
    g.beginPath(); g.roundRect(cx - a, cy - a, a * 2, a * 2, a * 0.3); g.fillStyle = on(i) ? purple : dark; g.fill(); g.stroke();
  }
  VSTICK.forEach(([sx, sy, sr], s) => {
    sx *= W; sy *= H; sr *= H;
    g.beginPath(); g.arc(sx, sy, sr, 0, 7); g.fillStyle = 'rgba(0,0,0,.15)'; g.fill(); g.stroke();
    const kx = s ? VP.rx : VP.lx, ky = s ? VP.ry : VP.ly;
    g.beginPath(); g.arc(sx + kx * sr * 0.6, sy + ky * sr * 0.6, sr * 0.42, 0, 7); g.fillStyle = on(10 + s) ? 'rgba(139,92,246,.93)' : 'rgba(255,255,255,.53)'; g.fill();
  });
}
addEventListener('resize', () => setTimeout(vpadDraw, 100));
function vpadHit(x, y, W, H) {
  for (let s = 0; s < 2; s++) if (Math.hypot(x - VSTICK[s][0] * W, y - VSTICK[s][1] * H) <= VSTICK[s][2] * H * 1.3) return { k: 's', s };
  if (Math.hypot(x - VDPAD[0] * W, y - VDPAD[1] * H) <= VDPAD[2] * H * 1.25) return { k: 'd' };
  for (const [i, bx, by, r] of VBTN) if (Math.hypot(x - bx * W, y - by * H) <= r * H * 1.25) return { k: 'b', i };
  return null;
}
function vpadDir(x, y, W, H) {
  const ddx = x - VDPAD[0] * W, ddy = y - VDPAD[1] * H;
  if (Math.hypot(ddx, ddy) < VDPAD[2] * H * 0.25) return 0;
  const a = Math.atan2(ddy, ddx) * 180 / Math.PI; let m = 0;
  if (a > -67.5 && a < 67.5) m |= 1 << 15; if (a > 22.5 && a < 157.5) m |= 1 << 13;
  if (a > 112.5 || a < -112.5) m |= 1 << 14; if (a > -157.5 && a < -22.5) m |= 1 << 12;
  return m;
}
function vpadStick(s, x, y, W, H) {
  const r = VSTICK[s][2] * H; let vx = (x - VSTICK[s][0] * W) / r, vy = (y - VSTICK[s][1] * H) / r; const l = Math.hypot(vx, vy);
  if (l > 1) { vx /= l; vy /= l; }
  if (s) { VP.rx = vx; VP.ry = vy; } else { VP.lx = vx; VP.ly = vy; }
}
function vpadTouch(e) {
  e.preventDefault(); e.stopPropagation();
  const r = $('#rv-vpad').getBoundingClientRect(), W = r.width, H = r.height;
  for (const t of e.changedTouches) {
    const x = t.clientX - r.left, y = t.clientY - r.top;
    if (e.type === 'touchstart') {
      const h = vpadHit(x, y, W, H);
      if (!h) { dimTop(); continue; }
      if (h.k === 's') { const now = Date.now(); h.l3 = now - VP.last[h.s] < 300; VP.last[h.s] = now; vpadStick(h.s, x, y, W, H); }
      if (h.k === 'd') h.m = vpadDir(x, y, W, H);
      if (h.k === 'b' && navigator.vibrate) navigator.vibrate(12);
      VP.touch.set(t.identifier, h);
    } else if (e.type === 'touchmove') {
      const h = VP.touch.get(t.identifier); if (!h) continue;
      if (h.k === 's') vpadStick(h.s, x, y, W, H);
      if (h.k === 'd') h.m = vpadDir(x, y, W, H);
      if (h.k === 'b') { const n = vpadHit(x, y, W, H); if (n && n.k === 'b') h.i = n.i; } // glisser d'un bouton à l'autre
    } else {
      const h = VP.touch.get(t.identifier); VP.touch.delete(t.identifier);
      if (h && h.k === 's') { if (h.s) VP.rx = VP.ry = 0; else VP.lx = VP.ly = 0; }
    }
  }
  let m = 0;
  for (const h of VP.touch.values()) { if (h.k === 'b') m |= 1 << h.i; if (h.k === 'd') m |= h.m; if (h.k === 's' && h.l3) m |= 1 << (10 + h.s); }
  VP.mask = m; vpadDraw(); loop();
}
for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) $('#rv-vpad').addEventListener(ev, vpadTouch, { passive: false });
// lue toutes les 4 ms (250 fois / s) au lieu d'une fois par image : un bouton part jusqu'à 15 ms plus tôt
function loop() {
  const now = performance.now();
  if (!V || !V.connected || !can('pad')) return;
  const st = padState(); if (!st || !V.inp || V.inp.readyState !== 'open') return;
  const buf = new ArrayBuffer(14), d = new DataView(buf);
  d.setUint32(0, st.mask >>> 0, true);
  d.setInt16(4, ax(st.lx), true); d.setInt16(6, ax(-st.ly), true);
  d.setInt16(8, ax(st.rx), true); d.setInt16(10, ax(-st.ry), true);
  d.setUint8(12, Math.round(Math.max(0, Math.min(1, st.lt)) * 255)); d.setUint8(13, Math.round(Math.max(0, Math.min(1, st.rt)) * 255));
  const key = new Uint8Array(buf).join(',');
  if (key !== lastBuf || now - lastSend > 50) { try { V.inp.send(buf); } catch { /* */ } lastBuf = key; lastSend = now; }
}
setInterval(loop, 4);
// lecteur natif fermé (Quitter, ou connexion perdue) : on termine la session côté appli
if (P.FlonixRemote && P.FlonixRemote.addListener) P.FlonixRemote.addListener('closed', (d) => { if (V && V.native) { if (d && d.why) toast(d.why); closeView(); } });
addEventListener('gamepadconnected', () => toast('🎮 Manette détectée'));

/* ================= Jeux sur le téléphone (émulateurs EmulatorJS) ================= */
const CORES = {
  fceumm: { n: 'NES', c: 'NES', h: 0 }, snes9x: { n: 'Super Nintendo', c: 'SNES', h: 265 }, mgba: { n: 'Game Boy Advance', c: 'GBA', h: 290 },
  gambatte: { n: 'Game Boy', c: 'GB', h: 140 }, genesis_plus_gx: { n: 'Sega', c: 'SEGA', h: 215 }, mupen64plus_next: { n: 'Nintendo 64', c: 'N64', h: 20 },
  pcsx_rearmed: { n: 'PlayStation', c: 'PS1', h: 230 }, melonds: { n: 'Nintendo DS', c: 'DS', h: 190 }, prboom: { n: 'Doom', c: 'DOOM', h: 8 }, mednafen_pce: { n: 'PC Engine', c: 'PCE', h: 320 },
  fbneo: { n: 'Arcade', c: 'ARC', h: 45 }, handy: { n: 'Atari Lynx', c: 'LYNX', h: 100 }, cap32: { n: 'Amstrad', c: 'CPC', h: 170 },
};
const EXT_CORE = { nes: 'fceumm', sfc: 'snes9x', smc: 'snes9x', gba: 'mgba', gb: 'gambatte', gbc: 'gambatte', md: 'genesis_plus_gx', gen: 'genesis_plus_gx', smd: 'genesis_plus_gx', sms: 'genesis_plus_gx', gg: 'genesis_plus_gx',
  n64: 'mupen64plus_next', z64: 'mupen64plus_next', v64: 'mupen64plus_next', cue: 'pcsx_rearmed', pbp: 'pcsx_rearmed', chd: 'pcsx_rearmed', nds: 'melonds', wad: 'prboom', pce: 'mednafen_pce', lnx: 'handy', cpr: 'cap32', dsk: 'cap32' };
// dossiers du cloud → émulateur (nom comparé sans espaces / tirets, ex. « Super Nintendo », « Gameboy Advance »)
// null = console que le téléphone ne sait pas faire tourner (PS2, Saturn…) : ses jeux ne sont pas proposés
const DIR_CORE = [[/^(doom|freedoom)$/, 'prboom'], [/^(nes|famicom|nintendoentertainmentsystem|nintendo8bits?)$/, 'fceumm'],
  [/^(snes|sfc|supernintendo|superfamicom|supernes)$/, 'snes9x'], [/^(gba|gameboyadvance|gameboyadv)$/, 'mgba'], [/^(gb|gbc|gameboy|gameboycolou?r)$/, 'gambatte'],
  [/^(megadrive|genesis|md|mastersystem|sms|gamegear|gg|sg1000|segamegadrive|segagenesis)$/, 'genesis_plus_gx'], [/^(n64|nintendo64)$/, 'mupen64plus_next'],
  [/^(psx|ps1|playstation|playstation1|sonyplaystation)$/, 'pcsx_rearmed'], [/^(nds|ds|nintendods)$/, 'melonds'], [/^(pce|pcengine|turbografx|turbografx16|tg16)$/, 'mednafen_pce'],
  [/^(arcade|mame|fbneo|fba|finalburn|neogeo|cps[123]?|atari)$/, 'fbneo'], [/^(lynx|atarilynx)$/, 'handy'], [/^(amstrad|amstradcpc|cpc|gx4000)$/, 'cap32'],
  [/^(ps2|playstation2|ps3|playstation3|psp|pspmini|psvita|ps4|saturn|dreamcast|megacd|segacd|32x|sega32x|3ds|nintendo3ds|gamecube|nintendogamecube|gc|wii|wiiu|nintendowiiu|switch|nintendoswitch|famicomdisksystem|fds|pcenginecd|pcfx|neogeocd|cdi|amigacd32|jaguar|atari2600|atari5200|atari7800|virtualboy|images|videos|manuals|bios)$/, null]];
// dossier le plus profond qui correspond (ex. « Nintendo/Super Nintendo » → Super Nintendo, « Arcade/mame » → Arcade, « Playstation/Playstation 2 » → rien)
const dirKey = (seg) => String(seg).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const coreOfPath = (p) => { let core; for (const seg of String(p).split('/').slice(0, -1)) { const k = dirKey(seg); const m = DIR_CORE.find(([re]) => re.test(k)); if (m) core = m[1]; } return core; };
// Cloud : même recherche que Flonix PC (retrobat.js SYS_ALIAS) : le nom de la console peut être n'importe où dans le
// nom du dossier (« Jeux PS1 », « Sony - PlayStation », « Nintendo/Super Nintendo »), dossier le plus profond d'abord.
// Consoles que le téléphone ne fait pas tourner : listées quand même (« Autres consoles », à jouer via le PC).
const SYS_ALIAS = [
  [/\b(doom|freedoom)\b/, 'prboom', 'Doom'],
  [/\b(ps2|playstation ?2|sony playstation 2)\b/, null, 'PlayStation 2'], [/\b(ps3|playstation ?3)\b/, null, 'PlayStation 3'], [/\b(psp|playstation portable)\b/, null, 'PSP'],
  [/\b(ps vita|psvita|vita)\b/, null, 'PS Vita'], [/\b(psx|ps1|psone|playstation ?1|playstation)\b/, 'pcsx_rearmed', 'PlayStation'],
  [/\b(gamecube|game cube|ngc|gcn|gc)\b/, null, 'GameCube'], [/\b(wii u|wiiu)\b/, null, 'Wii U'], [/\bwii\b/, null, 'Wii'], [/\b(switch|nsw)\b/, null, 'Switch'],
  [/\b(n64|nintendo 64)\b/, 'mupen64plus_next', 'N64'], [/\b(snes|super nintendo|super famicom|sfc|super nes)\b/, 'snes9x', 'SNES'],
  [/\b(fds|famicom disk)\b/, 'fceumm', 'NES'], [/\b(nes|famicom|nintendo entertainment system)\b/, 'fceumm', 'NES'],
  [/\b(gba|game ?boy advance)\b/, 'mgba', 'GBA'], [/\b(gbc|game ?boy colou?r)\b/, 'gambatte', 'GBC'], [/\b(gb|game ?boy)\b/, 'gambatte', 'GB'],
  [/\b(3ds|nintendo 3ds)\b/, null, '3DS'], [/\b(nds|nintendo ds|ds)\b/, 'melonds', 'DS'],
  [/\b(sega cd|mega cd|segacd|megacd)\b/, null, 'Mega-CD'], [/\b(32x|sega 32x)\b/, null, '32X'],
  [/\b(mega ?drive|genesis|md)\b/, 'genesis_plus_gx', 'Mega Drive'], [/\b(master ?system|sms)\b/, 'genesis_plus_gx', 'Master System'], [/\b(game ?gear|gg)\b/, 'genesis_plus_gx', 'Game Gear'], [/\b(sg ?1000)\b/, 'genesis_plus_gx', 'SG-1000'],
  [/\b(saturn)\b/, null, 'Saturn'], [/\b(dreamcast|dc)\b/, null, 'Dreamcast'],
  [/\b(pc ?engine cd|turbografx cd|pce cd)\b/, null, 'PC Engine CD'], [/\b(pc ?engine|turbografx|tg16|pce)\b/, 'mednafen_pce', 'PC Engine'],
  [/\b(atari ?lynx|lynx)\b/, 'handy', 'Lynx'], [/\b(atari ?2600|atari ?5200|atari ?7800|jaguar)\b/, null, 'Atari'],
  [/\b(amstrad|cpc|gx4000)\b/, 'cap32', 'Amstrad'], [/\b(arcade|mame|fbneo|fba|final ?burn|neo ?geo|cps[123]?|atari)\b/, 'fbneo', 'Arcade'],
  [/\b(xbox)\b/, null, 'Xbox'],
];
// → { core, sys } ; core null = console hors téléphone, undefined = dossier inconnu
const sysInfo = (p) => {
  const parts = String(p).split('/').slice(0, -1).reverse();
  for (const part of parts) {
    const k = String(part).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[_.\-]+/g, ' ');
    for (const [re, core, sys] of SYS_ALIAS) if (re.test(k)) return { core, sys };
  }
  return { core: undefined, sys: '' };
};
const CLOUD_EXT = { fceumm: 'nes,fds,unf,unif', snes9x: 'sfc,smc,fig,swc', mgba: 'gba', gambatte: 'gb,gbc,sgb', genesis_plus_gx: 'md,gen,smd,bin,sms,gg,sg', mupen64plus_next: 'n64,z64,v64',
  pcsx_rearmed: 'cue,bin,iso,img,chd,pbp,m3u,ecm,mdf', melonds: 'nds', prboom: 'wad', mednafen_pce: 'pce', fbneo: 'zip', handy: 'lnx', cap32: 'dsk,cpr,sna' };
const CLOUD_ANY = new Set(['zip', '7z']);
const SKIP_EXT = new Set(['txt', 'nfo', 'jpg', 'jpeg', 'png', 'gif', 'xml', 'dat', 'pdf', 'mp4', 'db', 'ini', 'cfg', 'sav', 'srm', 'state', 'log', 'url', 'html', 'sfv', 'md5', 'ds_store', 'nca', 'keys']);
const extOf = (n) => (String(n).match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
const prettyName = (n) => String(n).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s*[[(][^\])]*[\])]/g, '').trim() || n;

function romDb() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('flonix-roms', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('roms')) r.result.createObjectStore('roms', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
}
async function romTx(mode, fn) { const db = await romDb(); return new Promise((ok, ko) => { const tx = db.transaction('roms', mode); const out = fn(tx.objectStore('roms')); tx.oncomplete = () => ok(out && out.result !== undefined ? out.result : out); tx.onerror = () => ko(tx.error); }); }
// liste sans les fichiers (légère)
async function romList() {
  const db = await romDb();
  return new Promise((ok, ko) => {
    const out = []; const q = db.transaction('roms').objectStore('roms').openCursor();
    q.onsuccess = () => { const c = q.result; if (!c) return ok(out.sort((a, b) => (b.last || 0) - (a.last || 0) || a.name.localeCompare(b.name))); const { blob, ...meta } = c.value; out.push({ ...meta, size: blob ? blob.size : (meta.size || 0) }); c.continue(); };
    q.onerror = () => ko(q.error);
  });
}
const romPut = (rom) => romTx('readwrite', (s) => s.put(rom));
const romDel = (id) => romTx('readwrite', (s) => s.delete(id));
const fmtSize = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' Go' : b >= 1048576 ? Math.round(b / 1048576) + ' Mo' : Math.max(1, Math.round(b / 1024)) + ' Ko');

// accès au cloud : même code que sur Flonix PC (seule son empreinte est ici)
const CLOUD_HASH = '81fe4a848c8ee7955d211fc35464cba909004875148b94f87bcca9cb0f887624';
async function cloudCheck(code) {
  const norm = 'flonix-cloud:' + String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('') === CLOUD_HASH;
}
S.roms = null; S.cloud = null; S.cloudOk = false; S.dl = {};
async function loadGames(fresh) {
  try { S.roms = await romList(); } catch { S.roms = []; }
  S.cloudOk = (await store.get('flonix.cloud')) === '1';
  if (S.cloudOk && (fresh || !S.cloud)) {
    try {
      const list = await api('GET', '/library' + (fresh ? '?fresh=1' : ''), null, 180000);
      // toutes les consoles : dossier reconnu, sinon extension du fichier ; consoles que le téléphone ne fait pas tourner = listées quand même
      S.cloud = (Array.isArray(list) ? list : []).map((f) => {
        const file = f.path.split('/').pop(), ext = extOf(file);
        if (!ext || SKIP_EXT.has(ext) || file.startsWith('.') || /\/(images|videos|manuals|media|bios|saves?)\//i.test('/' + f.path)) return null;
        const info = sysInfo(f.path);
        let core = info.core;
        if (core === undefined) core = EXT_CORE[ext] || Object.keys(CLOUD_EXT).find((k) => k !== 'fbneo' && CLOUD_EXT[k].split(',').includes(ext));
        if (core === null) return { path: f.path, size: f.size, core: 'pc', sys: info.sys, name: prettyName(file), file };
        if (core === undefined) return null;
        if (!(CLOUD_EXT[core] || '').split(',').includes(ext) && !CLOUD_ANY.has(ext)) return null;
        return { path: f.path, size: f.size, core, name: prettyName(file), file };
      }).filter(Boolean);
    } catch (e) { S.cloud = []; S.cloudErr = errMsg(e); }
  }
  if (S.tab === 'games' && $('#rv').hidden) render();
}
const romCard = (r, extra = '') => { const c = r.core === 'pc' ? { c: 'PC', h: 200, n: r.sys + ' · via ton PC' } : CORES[r.core] || { c: '?', h: 260, n: '' }; return `<button class="gm" data-a="${extra ? 'cdl' : 'play'}" data-id="${esc(r.id || r.path)}" style="--h:${c.h}"><span class="gm-c">${esc(c.c)}</span><span class="gm-n">${esc(r.name)}</span><small>${esc(c.n)}${r.size ? ' · ' + fmtSize(r.size) : ''}</small>${extra}</button>`; };
function gamesHtml() {
  if (S.roms == null) { loadGames(); return '<div class="hello">Jeux</div><div class="spin"></div>'; }
  const local = S.roms;
  let h = `<div class="hello">Jeux</div><p class="sub">Joue directement sur ton téléphone, avec l’écran tactile ou une manette.</p>`;
  const cont = local.filter((r) => r.last).slice(0, 1)[0];
  if (cont) h += `<div class="pc" style="margin-bottom:6px"><div class="h"><span class="ic">${ic('pad')}</span><div class="nm"><b>${esc(cont.name)}</b><small>Continuer · ${esc((CORES[cont.core] || {}).n || '')}</small></div></div><button class="btn-pri btn-big go" data-a="play" data-id="${esc(cont.id)}">${ic('play')} Reprendre</button></div>`;
  h += `<div class="sec"><h2>Sur ce téléphone</h2><button class="btn-sm" data-a="addrom">${ic('plus')} Ajouter</button></div>`;
  h += local.length ? `<div class="gmg">${local.map((r) => romCard(r)).join('')}</div><p class="pending">Appui long sur un jeu pour le supprimer.</p>`
    : `<div class="empty">${ic('pad')}Ajoute tes propres jeux (NES, Super Nintendo, Game Boy, GBA, Mega Drive, N64, PlayStation, DS…) depuis ton téléphone.</div>`;
  h += `<p class="pending">GameCube, Wii, PS2, Switch… : connecte-toi à ton PC (Accueil) puis « Mes jeux » : ton PC fait tourner le jeu, tu joues sur le téléphone.</p>`;
  h += `<div class="sec"><h2>☁ Mon cloud</h2>${S.cloudOk ? `<button class="btn-ico btn-ghost" data-a="cref" aria-label="Actualiser">${ic('refresh')}</button>` : ''}</div>`;
  if (!S.cloudOk) {
    h += `<div class="glass form"><b>Code d’accès</b><small class="pending" style="margin:0">Le cloud des jeux libres est réservé au groupe : entre le code donné par l’organisateur.</small>
      <div class="field">${ic('lock')}<input id="ccode" type="password" placeholder="xxxx-xxxx-xxxx-xxxx" autocapitalize="off" spellcheck="false"></div>
      <button class="btn-pri" data-a="cunlock">Activer le cloud</button></div>`;
  } else if (S.cloud == null) h += '<div class="spin"></div>';
  else if (!S.cloud.length) h += `<div class="empty">${ic('info')}${S.cloudErr ? 'Cloud indisponible : ' + esc(S.cloudErr) : 'Aucun jeu libre pour l’instant.'}</div>`;
  else {
    const have = new Set(local.map((r) => r.id));
    const todo = S.cloud.filter((c) => !have.has('cloud:' + c.path));
    if (!todo.length) h += `<div class="empty">${ic('shield')}Tous les jeux du cloud sont sur ton téléphone ✓</div>`;
    else {
      // beaucoup de jeux : filtre par console + recherche, affichage par paquets
      // toutes les consoles toujours proposées (même à 0 jeu), plus « Autres consoles » (à jouer via le PC)
      const cores = [...Object.keys(CORES), 'pc'];
      if (cores.length > 1 || todo.length > 40) {
        h += `<div class="cfil">${['', ...cores].map((k) => `<button class="btn-sm${(S.cf || '') === k ? ' on' : ''}" data-a="cf" data-c="${k}">${k ? esc(k === 'pc' ? 'Autres consoles' : (CORES[k] || {}).n || k) + ' · ' + todo.filter((c) => c.core === k).length : 'Tout · ' + todo.length}</button>`).join('')}</div>`;
        h += `<div class="field">${ic('search')}<input id="cq" type="search" placeholder="Rechercher un jeu" value="${esc(S.cq || '')}" autocapitalize="off" spellcheck="false"></div>`;
      }
      h += `<div id="cgrid">${cloudGrid(todo)}</div><p class="pending">Touche un jeu pour le télécharger sur ton téléphone.</p>`;
    }
  }
  return h;
}
S.cmax = 120;
function cloudGrid(todo) {
  const q = (S.cq || '').toLowerCase().trim();
  const list = todo.filter((c) => (!S.cf || c.core === S.cf) && (!q || c.name.toLowerCase().includes(q) || c.file.toLowerCase().includes(q)));
  if (!list.length) return `<div class="empty">${ic('info')}${S.cf && !q ? 'Aucun jeu de cette console dans ton cloud.' : 'Aucun jeu trouvé.'}</div>`;
  const shown = list.slice(0, S.cmax);
  return `<div class="gmg">${shown.map((c) => romCard(c, `<i class="gm-dl">${S.dl[c.path] ? (S.dl[c.path].total ? Math.floor((S.dl[c.path].got / S.dl[c.path].total) * 100) + ' %' : '…') : '⬇'}</i>`)).join('')}</div>` + (list.length > shown.length ? `<button class="btn-sm cmore" data-a="cmore">Afficher plus (${list.length - shown.length} restants)</button>` : '');
}
document.addEventListener('input', (e) => {
  if (e.target.id !== 'cq') return;
  S.cq = e.target.value; S.cmax = 120;
  const g = $('#cgrid'); if (!g || !S.cloud) return;
  const have = new Set((S.roms || []).map((r) => r.id));
  g.innerHTML = cloudGrid(S.cloud.filter((c) => !have.has('cloud:' + c.path)));
});
// ajout de ROMs depuis le téléphone
const fileIn = Object.assign(document.createElement('input'), { type: 'file', multiple: true });
fileIn.style.display = 'none'; document.body.appendChild(fileIn);
fileIn.addEventListener('change', async () => {
  let ok = 0, bad = [];
  for (const f of fileIn.files) {
    let core = EXT_CORE[extOf(f.name)];
    if (!core && /\.(zip|7z)$/i.test(f.name)) core = await pickCore(f.name);
    if (!core) { bad.push(f.name); continue; }
    await romPut({ id: 'local:' + f.name + ':' + f.size, name: prettyName(f.name), file: f.name, core, blob: f, added: Date.now(), source: 'local' });
    ok++;
  }
  fileIn.value = '';
  if (ok) toast(`✅ ${ok} jeu${ok > 1 ? 'x' : ''} ajouté${ok > 1 ? 's' : ''}`);
  if (bad.length) toast('Format non reconnu : ' + bad.slice(0, 2).join(', '), true);
  S.roms = null; render();
});
// archive .zip : on demande la console
function pickCore(name) {
  return new Promise((res) => {
    const m = document.createElement('div'); m.className = 'sheet';
    m.innerHTML = `<div class="glass form"><b>Quelle console pour « ${esc(name)} » ?</b>${Object.entries(CORES).filter(([k]) => k !== 'prboom').map(([k, c]) => `<button data-c="${k}">${esc(c.n)}</button>`).join('')}<button data-c="">Annuler</button></div>`;
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b || e.target === m) { m.remove(); res(b ? b.dataset.c || null : null); } });
    document.body.appendChild(m);
  });
}
// téléchargement depuis le cloud
function b64ToBlob(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u]); }
// panneau de téléchargement (en bas de l'écran) : nom, barre, Mo reçus, vitesse, temps restant
const mb = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' Go' : (b / 1048576).toFixed(b >= 104857600 ? 0 : 1) + ' Mo');
const dur = (s) => (s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min' : s >= 60 ? Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s' : Math.max(1, Math.round(s)) + ' s');
function dlDock() {
  let el = document.getElementById('dldock');
  const all = Object.values(S.dl);
  if (!all.length) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'dldock'; document.body.appendChild(el); }
  el.innerHTML = all.map((d) => {
    const p = d.total ? Math.min(100, (d.got / d.total) * 100) : 0;
    const left = d.speed > 0 && d.total ? (d.total - d.got) / d.speed : 0;
    const st = d.phase === 'save' ? 'Installation dans le téléphone…' : d.got ? `${mb(d.got)} / ${d.total ? mb(d.total) : '?'} · ${d.speed ? mb(d.speed) + '/s' : '…'}${left ? ' · reste ' + dur(left) : ''}` : 'Connexion au cloud…';
    return `<div class="dl"><div class="dl-h"><b>⬇ ${esc(d.name)}</b><span>${d.phase === 'save' ? '100' : Math.floor(p)} %</span></div><div class="dl-bar${d.got || d.phase ? '' : ' wait'}"><i style="width:${d.phase === 'save' ? 100 : p}%"></i></div><small>${st}</small></div>`;
  }).join('');
}
function dlStep(key, got, total) {
  const d = S.dl[key]; if (!d) return;
  const now = Date.now();
  if (!d.t0) { d.t0 = now; d.g0 = got; }
  if (now - d.t0 > 800) d.speed = (got - d.g0) / ((now - d.t0) / 1000); // vitesse moyenne depuis le début
  d.got = got; if (total > 0) d.total = total;
  dlDock();
}
if (P.FileTransfer && P.FileTransfer.addListener) P.FileTransfer.addListener('progress', (e) => { const k = Object.keys(S.dl).find((x) => S.dl[x].url === e.url) || Object.keys(S.dl)[0]; if (k && e.type !== 'upload') dlStep(k, e.bytes || 0, e.contentLength || 0); });
async function cloudDownload(c) {
  if (S.dl[c.path]) return;
  const url = CFG.url.replace(/\/+$/, '') + '/library/file?p=' + encodeURIComponent(c.path);
  S.dl[c.path] = { name: c.name, got: 0, total: c.size, url }; render(); dlDock();
  let tmp = '';
  try {
    const headers = { 'X-Flonix-Key': CFG.key, 'User-Agent': UA };
    if (S.token) headers.Authorization = 'Bearer ' + S.token; // cloud privé : réservé à son compte
    let blob;
    if (P.FileTransfer && P.Filesystem) { // natif : écrit directement dans un fichier, avec la progression
      tmp = 'cloud-' + Date.now() + '.bin';
      const { uri } = await P.Filesystem.getUri({ directory: 'CACHE', path: tmp });
      try { await P.FileTransfer.downloadFile({ url, path: uri, headers, progress: true, connectTimeout: 20000, readTimeout: 120000 }); }
      catch (e) { const st = e && e.data && e.data.httpStatus; throw new Error(st ? 'Erreur ' + st : (e && e.message) || 'connexion coupée'); }
      S.dl[c.path].phase = 'save'; dlDock();
      try { blob = await (await fetch(Cap.convertFileSrc(uri))).blob(); } catch { blob = null; }
      // secours (iPhone) : lecture directe du fichier si l'adresse locale n'a pas tout rendu
      if (!blob || (c.size && blob.size !== c.size)) blob = b64ToBlob((await P.Filesystem.readFile({ directory: 'CACHE', path: tmp })).data);
      if (c.size && blob.size !== c.size) throw new Error(`fichier incomplet (${mb(blob.size)} sur ${mb(c.size)})`);
    } else if (P.CapacitorHttp) { const r = await P.CapacitorHttp.request({ url, method: 'GET', headers, responseType: 'blob', readTimeout: 600000 }); if (r.status !== 200) throw new Error('Erreur ' + r.status); blob = typeof r.data === 'string' ? b64ToBlob(r.data) : r.data; }
    else { // navigateur : lecture morceau par morceau
      const r = await fetch(url, { headers }); if (!r.ok) throw new Error('Erreur ' + r.status);
      const total = +r.headers.get('content-length') || c.size; const rd = r.body.getReader(); const parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; dlStep(c.path, got, total); }
      blob = new Blob(parts);
    }
    S.dl[c.path].phase = 'save'; dlDock();
    await romPut({ id: 'cloud:' + c.path, name: c.name, file: c.file, core: c.core, blob, added: Date.now(), source: 'cloud' });
    toast('✅ ' + c.name + ' est prêt : touche-le dans « Sur ce téléphone »');
  } catch (e) { toast('Téléchargement impossible : ' + errMsg(e), true); }
  if (tmp && P.Filesystem) P.Filesystem.deleteFile({ directory: 'CACHE', path: tmp }).catch(() => {});
  delete S.dl[c.path]; dlDock(); S.roms = null; render();
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const d = b.dataset;
  if (d.a === 'addrom') fileIn.click();
  if (d.a === 'cf') { S.cf = d.c || ''; S.cmax = 120; render(); }
  if (d.a === 'cmore') { S.cmax += 240; render(); }
  if (d.a === 'play' && S.lpDone) { S.lpDone = false; return; }
  if (d.a === 'play') location.href = 'emu.html#' + encodeURIComponent(d.id);
  if (d.a === 'cdl') { const c = (S.cloud || []).find((x) => x.path === d.id); if (c && c.core === 'pc') { toast(`${c.sys} : le téléphone ne peut pas le faire tourner. Accueil › Jouer sur ton PC › Mes jeux.`, true); return; } if (c) cloudDownload(c); }
  if (d.a === 'cref') { S.cloud = null; render(); loadGames(true); }
  if (d.a === 'cunlock') {
    const code = ($('#ccode') || {}).value || '';
    if (await cloudCheck(code)) { await store.set('flonix.cloud', '1'); S.cloudOk = true; S.cloud = null; toast('☁ Cloud activé'); render(); loadGames(true); }
    else toast('Code incorrect.', true);
  }
});
// appui long : supprimer un jeu du téléphone
let lpT = null;
document.addEventListener('touchstart', (e) => {
  const b = e.target.closest('.gm[data-a=play]'); if (!b) return;
  lpT = setTimeout(async () => { lpT = null; S.lpDone = true; if (navigator.vibrate) navigator.vibrate(30); const r = (S.roms || []).find((x) => x.id === b.dataset.id); if (r && confirm(`Supprimer « ${r.name} » de ce téléphone ? (tes sauvegardes restent)`)) { await romDel(r.id); S.roms = null; render(); } }, 650);
}, { passive: true });
['touchend', 'touchmove', 'touchcancel'].forEach((ev) => document.addEventListener(ev, () => { clearTimeout(lpT); lpT = null; }, { passive: true }));

boot();
document.addEventListener('error', (e) => { if (e.target && e.target.tagName === 'IMG') e.target.remove(); }, true); // jaquette introuvable : on la retire
