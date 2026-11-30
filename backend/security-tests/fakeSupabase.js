/**
 * Minimal in-memory stand-in for the Supabase query builder, used so the
 * security tests run offline and never touch a real database.
 */
const bcrypt = require('bcryptjs');

function createFakeSupabase() {
  const tables = {
    users: [
      { id: 1, name: 'Alice', email: 'alice@example.com', password: bcrypt.hashSync('Secret123', 4), city: 'Lahore', health_profile: { age_group: '19_40' }, alert_prefs: { on_change: true, daily_time: '08:00', instant_button: true }, badges: [] },
      { id: 2, name: 'Bob', email: 'bob@example.com', password: bcrypt.hashSync('Hunter222', 4), city: 'Karachi', health_profile: { age_group: '41_60' }, alert_prefs: { on_change: true, daily_time: '09:00', instant_button: true }, badges: [] },
    ],
    polls: [{ id: 1, question: 'Q?', options: ['A', 'B'], votes: { A: 0, B: 0 } }],
    poll_votes: [],
    user_reports: [],
    report_votes: [],
  };
  let nextId = 100;

  function builder(table) {
    const state = { filters: [], op: 'select', payload: null, single: false, maybe: false };
    const api = {
      select() { return api; },
      order() { return api; },
      range() { return api; },
      limit() { return api; },
      eq(col, val) { state.filters.push([col, val]); return api; },
      insert(rows) { state.op = 'insert'; state.payload = rows; return api; },
      update(vals) { state.op = 'update'; state.payload = vals; return api; },
      single() { state.single = true; return api; },
      maybeSingle() { state.single = true; state.maybe = true; return api; },
      then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
    };
    function match(r) { return state.filters.every(([c, v]) => String(r[c]) === String(v)); }
    function run() {
      const rows = tables[table] || (tables[table] = []);
      let data;
      if (state.op === 'insert') {
        for (const r of state.payload) {
          if (table === 'users' && rows.some((u) => u.email === r.email)) {
            return { data: null, error: { code: '23505', message: 'duplicate key email' } };
          }
        }
        data = state.payload.map((r) => { const row = { id: nextId++, ...r }; rows.push(row); return row; });
      } else if (state.op === 'update') {
        data = rows.filter(match);
        data.forEach((r) => Object.assign(r, state.payload));
      } else {
        data = rows.filter(match);
      }
      if (state.single) {
        if (data.length === 0) {
          return state.maybe ? { data: null, error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
        }
        return { data: { ...data[0] }, error: null };
      }
      return { data, error: null };
    }
    return api;
  }

  return { from: builder, _tables: tables };
}

module.exports = { createFakeSupabase, instance: createFakeSupabase() };
