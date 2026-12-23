import postgres from "postgres";

const clients = new WeakMap();

function getClient(env) {
  const connectionString = env?.HYPERDRIVE?.connectionString;
  if (!connectionString) throw new Error("Hyperdrive binding HYPERDRIVE is not configured.");
  if (clients.has(env)) return clients.get(env);
  const client = postgres(connectionString, {
    max: 5, idle_timeout: 20, connect_timeout: 10,
    prepare: false, fetch_types: false, ssl: "require"
  });
  clients.set(env, client);
  return client;
}

function convertSql(source) {
  const sql = String(source)
    .replace(/\s+COLLATE\s+NOCASE/gi, "")
    .replace(/datetime\(\s*'now'\s*,\s*'\+([0-9]+)\s+days?'\s*\)/gi, "(CURRENT_TIMESTAMP + INTERVAL '$1 days')")
    .replace(/datetime\(\s*'now'\s*,\s*'-([0-9]+)\s+minutes?'\s*\)/gi, "(CURRENT_TIMESTAMP - INTERVAL '$1 minutes')")
    .replace(/datetime\(\s*'now'\s*,\s*'\+([0-9]+)\s+minutes?'\s*\)/gi, "(CURRENT_TIMESTAMP + INTERVAL '$1 minutes')")
    .replace(/datetime\(\s*'now'\s*\)/gi, "CURRENT_TIMESTAMP")
    .replace(/datetime\(\s*([a-z_][a-z0-9_.]*)\s*\)/gi, "$1");
  let out = "", n = 0, quote = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      out += c;
      if (c === quote && sql[i + 1] === quote) out += sql[++i];
      else if (c === quote) quote = null;
    } else if (c === "'" || c === '"') {
      quote = c; out += c;
    } else if (c === "?") out += "$" + (++n);
    else out += c;
  }
  return out;
}

function makeStatement(client, source, values = []) {
  const entry = { source, values: values.map(v => v === undefined ? null : v) };
  const execute = () => client.unsafe(convertSql(entry.source), entry.values);
  return {
    __zuriStatement: entry,
    async first() { const rows = await execute(); return rows[0] ?? null; },
    async all() { const rows = await execute(); return { results: [...rows], success: true }; },
    async run() {
      const rows = await execute();
      const count = Number(rows.count ?? rows.length ?? 0);
      return { success: true, results: [...rows], meta: {
        changes: count, rows_written: count, last_row_id: null,
        duration: 0, served_by: "cloudflare-hyperdrive"
      }};
    }
  };
}

export function getDb(env) {
  if (!env?.HYPERDRIVE?.connectionString) return null;
  const client = getClient(env);
  return {
    prepare(source) {
      return {
        bind(...values) { return makeStatement(client, source, values); },
        ...makeStatement(client, source)
      };
    },
    async batch(items) {
      return client.begin(async tx => {
        const output = [];
        for (const item of items) {
          if (!item?.__zuriStatement) throw new Error("Invalid statement passed to batch().");
          const { source, values } = item.__zuriStatement;
          output.push(await makeStatement(tx, source, values).run());
        }
        return output;
      });
    },
    async query(source, values = []) {
      return client.unsafe(convertSql(source), values.map(v => v === undefined ? null : v));
    }
  };
}
