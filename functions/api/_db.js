// Cloudflare Pages Functions use the native D1 binding.
// The binding name is "zuri" in both preview and production.
export function getDb(env) {
  return env?.zuri ?? null;
}
