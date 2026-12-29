// Minimal stand-in for supabase-js v2 (auth + tables) to test TRÒN's sign-in and contribution flow
(function () {
  const T = { tron_songs: [], tron_contrib: [] }; let session = null; const subs = [];
  const admin = () => !!(session && session.user.email === 'admin@tron.vn');
  const fire = (e) => subs.forEach(f => f(e, session));
  function q(table) {
    let rows = null, op = 'select', payload = null, filters = [], single = false, order = null;
    const api = {
      select() { return api; }, insert(r) { op = 'insert'; payload = r; return api; }, update(r) { op = 'update'; payload = r; return api; }, upsert(r) { op = 'upsert'; payload = r; return api; },
      eq(k, v) { filters.push([k, v]); return api; }, order(k, o) { order = [k, o]; return api; }, limit() { return api; }, single() { single = true; return api; },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    function run() {
      const t = T[table]; const match = r => filters.every(([k, v]) => r[k] === v);
      if (op === 'insert') { if (!session) return { error: { message: 'not authenticated' } }; const r = { id: 'c' + Math.random().toString(36).slice(2, 8), status: 'pending', by: session.user.id, created_at: new Date().toISOString(), ...payload }; t.push(r); return { data: single ? { id: r.id } : [r], error: null }; }
      if (op === 'update') { if (!admin()) return { error: { message: 'rls' } }; t.filter(match).forEach(r => Object.assign(r, payload)); return { data: null, error: null }; }
      if (op === 'upsert') { if (!admin()) return { error: { message: 'rls' } }; const i = t.findIndex(r => r.id === payload.id); if (i >= 0) t[i] = payload; else t.push(payload); return { data: null, error: null }; }
      let out = t.filter(match); if (table === 'tron_contrib' && !admin()) out = out.filter(r => session && r.by === session.user.id);
      return { data: JSON.parse(JSON.stringify(out)), error: null };
    }
    return api;
  }
  window.__SB = T;
  window.supabase = { createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session } }), onAuthStateChange: f => { subs.push(f); return { data: { subscription: { unsubscribe() { } } } }; },
      signInWithOAuth: async ({ provider }) => { session = { user: { id: 'u-' + provider, email: window.__ADMIN ? 'admin@tron.vn' : 'fan@x.vn', user_metadata: { full_name: provider === 'facebook' ? 'Lan Facebook' : 'Minh Google' }, app_metadata: { provider } } }; setTimeout(() => fire('SIGNED_IN'), 10); return { error: null }; },
      signInWithIdToken: async () => ({ error: null }), signOut: async () => { session = null; fire('SIGNED_OUT'); },
    },
    rpc: async name => ({ data: name === 'tron_is_admin' ? admin() : null }),
    from: q,
  }) };
})();
