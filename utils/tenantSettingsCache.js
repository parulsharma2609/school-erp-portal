function getCache(app) {
  return app && app.locals ? app.locals.tenantSettingsCache : null;
}

function tenantCacheKeys(tenantId) {
  const keys = new Set();

  if (tenantId === null || tenantId === undefined || tenantId === '') {
    return [];
  }

  keys.add(tenantId);

  const numericTenantId = Number(tenantId);
  if (!Number.isNaN(numericTenantId)) {
    keys.add(numericTenantId);
    keys.add(String(numericTenantId));
  }

  keys.add(String(tenantId));
  return [...keys];
}

function setTenantSettingsCache(app, tenantId, payload) {
  const cache = getCache(app);
  if (!cache) return false;

  const entry = {
    settings: payload && payload.settings ? payload.settings : null,
    name: payload && payload.name ? payload.name : 'AcademyOS',
    expiresAt: payload && payload.expiresAt ? payload.expiresAt : Date.now()
  };

  tenantCacheKeys(tenantId).forEach(key => cache.set(key, entry));
  return true;
}

function invalidateTenantSettingsCache(app, tenantId) {
  const cache = getCache(app);
  if (!cache) return false;

  tenantCacheKeys(tenantId).forEach(key => cache.delete(key));
  return true;
}

function getTenantSettingsCacheEntry(app, tenantId) {
  const cache = getCache(app);
  if (!cache) return null;

  for (const key of tenantCacheKeys(tenantId)) {
    if (cache.has(key)) return cache.get(key);
  }

  return null;
}

module.exports = {
  setTenantSettingsCache,
  invalidateTenantSettingsCache,
  getTenantSettingsCacheEntry
};
