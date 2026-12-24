// Keep the legacy binding available until every API route has been migrated.
// New module-specific routes should use the matching getter below.
export function getDb(env) {
  return env?.zuri ?? null;
}

export function getUsersDb(env) {
  return env?.zuri_users ?? null;
}

export function getLogisticsDb(env) {
  return env?.zuri_logistics ?? null;
}

export function getFinanceDb(env) {
  return env?.zuri_finance ?? null;
}

export function getDocumentsDb(env) {
  return env?.zuri_documents ?? null;
}

export function getNotificationsDb(env) {
  return env?.zuri_notifications ?? null;
}
