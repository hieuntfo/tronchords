// In-memory stand-in for claude.use('db') / ('user') with the same shapes (snapshots, docs, onSnapshot)
(function () {
  const role = window.__ROLE || 'owner';
  const store = new Map(); const subs = [];
  const snapOf = (path) => { const v = store.get(path); return { id: path.split('/').pop(), exists: !!v, data: () => v ? JSON.parse(JSON.stringify(v)) : undefined, metadata: { fromCache: false, hasPendingWrites: false } }; };
  const canW = role !== 'viewer';
  const notify = () => setTimeout(() => subs.forEach(s => s()), 10);
  const deny = () => Promise.reject({ code: 'invalid_argument', message: 'no write' });
  function query(col, filters) {
    const run = () => { const docs = [...store.keys()].filter(k => k.startsWith(col + '/') && k.split('/').length === col.split('/').length + 1).filter(k => filters.every(([f, op, v]) => op === '==' ? store.get(k)[f] === v : true)).map(snapOf); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false }, docChanges: () => [] }; };
    return { where: (f, op, v) => query(col, [...filters, [f, op, v]]), orderBy() { return this; }, limit() { return this; }, get: async () => run(), onSnapshot(next) { const s = () => next(run()); subs.push(s); setTimeout(s, 5); return () => { }; } };
  }
  function docRef(path) {
    return { id: path.split('/').pop(), path, get: async () => snapOf(path),
      set: async d => { if (!canW) return deny(); store.set(path, JSON.parse(JSON.stringify(d))); notify(); },
      update: async d => { if (!canW) return deny(); if (!store.has(path)) return deny(); store.set(path, { ...store.get(path), ...d }); notify(); },
      delete: async () => { store.delete(path); notify(); }, onSnapshot(next) { const s = () => next(snapOf(path)); subs.push(s); setTimeout(s, 5); return () => { }; } };
  }
  const db = { doc: docRef, collection: col => Object.assign(query(col, []), { doc: id => docRef(col + '/' + (id || Math.random().toString(36).slice(2, 10))), add: async d => { if (!canW) return deny(); const r = docRef(col + '/' + Math.random().toString(36).slice(2, 10)); await r.set(d); return r; } }) };
  const user = { isOwner: async () => role === 'owner', canEdit: async () => role !== 'viewer', can: async () => canW, id: async () => 'id-' + role, me: async () => ({}), profiles: async ids => Object.fromEntries(ids.map(i => [i, { name: i === 'id-editor' ? 'Lan (biên tập)' : 'Hiếu' }])) };
  window.__STORE = store;
  window.claude = { use: async name => name === 'db' ? db : name === 'user' ? user : name === 'downloads' ? null : null };
})();
