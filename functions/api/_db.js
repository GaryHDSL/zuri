import postgres from "postgres";
const clients = new Map();

function translate(source) {
  let index = 0;
  return source
    .replace(/email\s*=\s*\?\s+COLLATE\s+NOCASE/gi, "LOWER(email) = LOWER(?)")
    .replace(/datetime\('now',\s*'\+7 days'\)/gi, "(NOW() + INTERVAL '7 days')")
    .replace(/datetime\('now',\s*'\+30 minutes'\)/gi, "(NOW() + INTERVAL '30 minutes')")
    .replace(/datetime\('now',\s*'-1 minute'\)/gi, "(NOW() - INTERVAL '1 minute')")
    .replace(/datetime\('now'\)/gi, "NOW()")
    .replace(/datetime\(created_at\)/gi, "created_at")
    .replace(/\?/g, () => "$" + (++index));
}

function statement(client, source) {
  let values = [];
  return {
    bind(...args) { values = args; return this; },
    async first() { const rows = await client.unsafe(translate(source), values); return rows[0] || null; },
    async all() { const rows = await client.unsafe(translate(source), values); return { results: [...rows] }; },
    async run() { const rows = await client.unsafe(translate(source), values); return { meta: { changes: rows.count ?? rows.length ?? 0 } }; },
    source,
    get values() { return values; }
  };
}

export function getDb(env) {
  const connectionString = env.HYPERDRIVE?.connectionString;
  if (!connectionString) return null;
  let adapter = clients.get(connectionString);
  if (adapter) return adapter;
  const client = postgres(connectionString, { max: 5, idle_timeout: 20, connect_timeout: 10, prepare: false, fetch_types: false });
  adapter = {
    prepare(source) { return statement(client, source); },
    async batch(statements) {
      return client.begin(async tx => {
        const results = [];
        for (const item of statements) {
          const rows = await tx.unsafe(translate(item.source), item.values);
          results.push({ meta: { changes: rows.count ?? rows.length ?? 0 } });
        }
        return results;
      });
    }
  };
  clients.set(connectionString, adapter);
  return adapter;
}
