/* TRÒN cloud: sign in with Google or Facebook (Supabase Auth) and keep contributions in Supabase.
   Runs only on TRÒN's own domain (tron.vn); claude.ai blocks outside connections, so there the page's
   own database is used instead. Same approach as Sân Nhà: the Google button signs in on the page
   (signInWithIdToken), Facebook goes through Supabase's redirect. Providers show up by themselves when
   they are switched on in Supabase. The publishable key is public by design; never put a secret key here. */
(function (root) {
  'use strict';
  const CFG = root.TRON_CONFIG || {};
  const ownDomain = /^https?:$/.test(location.protocol) && !/(^|\.)(claude\.ai|claudeusercontent\.com)$/.test(location.hostname);
  const C = {
    enabled: !!(ownDomain && CFG.supabaseUrl && CFG.supabaseKey), sb: null, session: null, user: null, admin: false, providers: {}, ready: false,
    listeners: [], on(fn) { this.listeners.push(fn); }, emit() { this.listeners.forEach(f => { try { f(this); } catch (e) { } }); },
  };
  root.TronCloud = C;
  if (!C.enabled) return;

  const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  const nameOf = u => !u ? '' : ((u.user_metadata || {}).full_name || (u.user_metadata || {}).name || (u.email || '').split('@')[0] || 'Bạn');
  async function apply(s) {
    C.session = s || null; C.user = s ? { id: s.user.id, name: nameOf(s.user), avatar: (s.user.user_metadata || {}).avatar_url || '', provider: (s.user.app_metadata || {}).provider || '' } : null;
    C.admin = false;
    if (C.user) { try { const r = await C.sb.rpc('tron_is_admin'); C.admin = !!r.data; } catch (e) { } }
    C.emit();
  }

  // Google on the page (no detour through supabase.co, no secret)
  let gsi = null, gRaw = '';
  const loadGsi = () => gsi = gsi || loadScript('https://accounts.google.com/gsi/client?hl=vi').then(() => { if (!(root.google && google.accounts && google.accounts.id)) throw new Error('gsi'); }).catch(e => { gsi = null; throw e; });
  C.googleButton = async (el, done) => {
    if (!CFG.googleClientId) { el.innerHTML = '<button type="button" class="btn lg idp-g">Tiếp tục với Google</button>'; el.firstChild.onclick = () => C.oauth('google'); return; }
    try {
      await loadGsi();
      gRaw = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(gRaw)))].map(b => b.toString(16).padStart(2, '0')).join('');
      google.accounts.id.initialize({ client_id: CFG.googleClientId, nonce: h, ux_mode: 'popup', context: 'signin', itp_support: true,
        callback: async r => { const x = await C.sb.auth.signInWithIdToken({ provider: 'google', token: r.credential, nonce: gRaw }).catch(e => ({ error: e })); if (done) done(x.error ? (x.error.message || 'Lỗi') : null); } });
      const w = Math.max(220, Math.min(380, Math.round(el.getBoundingClientRect().width) || 320)); el.innerHTML = '';
      google.accounts.id.renderButton(el, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'center', width: w, locale: 'vi' });
    } catch (e) { el.innerHTML = '<button type="button" class="btn lg idp-g">Tiếp tục với Google</button>'; el.firstChild.onclick = () => C.oauth('google'); }
  };
  C.oauth = async provider => {
    try { sessionStorage.setItem('tron.oauth', '1'); } catch (e) { }
    const r = await C.sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname + location.hash } });
    if (r.error) throw r.error;
  };
  C.signOut = async () => { try { await C.sb.auth.signOut({ scope: 'local' }); } catch (e) { } await apply(null); };

  // data
  C.songs = async () => { const r = await C.sb.from('tron_songs').select('*').limit(5000); if (r.error) throw r.error; return r.data || []; };
  C.submit = async d => {
    const row = { kind: d.kind, song_id: d.songId, base_title: d.baseTitle || '', title: d.title, artist: d.artist || '', cat: d.cat || 'Khác', key: d.key || '', bpm: d.bpm || 90, time: d.time || '4/4', capo: d.capo || 0, text: d.text, yt: d.yt || '', license: d.license || '', note: d.note || '', rights: d.rights || '', by_name: (C.user && C.user.name) || '' };
    const r = await C.sb.from('tron_contrib').insert(row).select('id').single(); if (r.error) throw r.error; return r.data;
  };
  C.pending = async () => { const r = await C.sb.from('tron_contrib').select('*').eq('status', 'pending').order('created_at', { ascending: false }).limit(200); if (r.error) throw r.error; return r.data || []; };
  C.mine = async () => { if (!C.user) return []; const r = await C.sb.from('tron_contrib').select('id,title,kind,status,created_at').eq('by', C.user.id).order('created_at', { ascending: false }).limit(50); return r.data || []; };
  C.approve = async c => {
    const song = { id: c.song_id, title: c.title, artist: c.artist, cat: c.cat, key: c.key, bpm: c.bpm, time: c.time, capo: c.capo, text: c.text, yt: c.yt, license: c.license, rights: c.rights || '', by: c.by, from_contrib: c.id, approved_by: C.user.id, approved_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    let r = await C.sb.from('tron_songs').upsert(song); if (r.error) throw r.error;
    r = await C.sb.from('tron_contrib').update({ status: 'approved', reviewed_by: C.user.id, reviewed_at: new Date().toISOString() }).eq('id', c.id); if (r.error) throw r.error;
  };
  // takedown: hidden songs apply to every source; reports can come from anyone, only admins read them
  C.hidden = async () => { const r = await C.sb.from('tron_hidden').select('song_id,reason,created_at').limit(10000); if (r.error) throw r.error; return r.data || []; };
  C.hide = async (songId, reason, reportId) => { const r = await C.sb.from('tron_hidden').upsert({ song_id: songId, reason: reason || '', report_id: reportId || null, hidden_by: C.user.id }); if (r.error) throw r.error; };
  C.unhide = async songId => { const r = await C.sb.from('tron_hidden').delete().eq('song_id', songId); if (r.error) throw r.error; };
  C.report = async d => { const r = await C.sb.from('tron_reports').insert({ song_id: d.songId, song_title: d.title || '', role: d.role, name: d.name, contact: d.contact, detail: d.detail }); if (r.error) throw r.error; };
  C.reports = async () => { const r = await C.sb.from('tron_reports').select('*').eq('status', 'new').order('created_at', { ascending: false }).limit(200); if (r.error) throw r.error; return r.data || []; };
  C.setReport = async (id, status) => { const r = await C.sb.from('tron_reports').update({ status, handled_by: C.user.id, handled_at: new Date().toISOString() }).eq('id', id); if (r.error) throw r.error; };
  C.reject = async c => { const r = await C.sb.from('tron_contrib').update({ status: 'rejected', reviewed_by: C.user.id, reviewed_at: new Date().toISOString() }).eq('id', c.id); if (r.error) throw r.error; };

  // start: providers that are switched on, then the session
  fetch(CFG.supabaseUrl + '/auth/v1/settings', { headers: { apikey: CFG.supabaseKey } }).then(r => r.json()).then(j => { C.providers = j.external || {}; C.emit(); }).catch(() => { });
  loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js').then(async () => {
    const er = new URLSearchParams(location.hash.slice(1) || location.search).get('error_description');
    C.oauthError = er || null;
    C.sb = root.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);
    C.sb.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_OUT') return apply(null); if (e === 'SIGNED_IN' || e === 'INITIAL_SESSION' || e === 'TOKEN_REFRESHED') apply(s); });
    const { data } = await C.sb.auth.getSession(); C.ready = true; await apply(data && data.session);
  }).catch(() => { C.enabled = false; C.emit(); });
})(typeof self !== 'undefined' ? self : this);
