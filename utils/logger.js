function extractReqContext(meta) {
  if (!meta || !meta.req) return meta;
  const req = meta.req;
  const context = { ...meta };
  context.userId = req.user ? req.user.id : undefined;
  context.tenantId = req.user ? req.user.tenant_id : undefined;
  context.role = req.user ? req.user.role : undefined;
  context.path = req.originalUrl;
  context.ip = req.ip || req.connection?.remoteAddress;
  delete context.req;
  return context;
}

function debug(message, meta = {}) {
  console.log(JSON.stringify({ level: 'debug', message, ...meta, timestamp: new Date().toISOString() }));
}

function info(message, meta = {}) {
  console.log(JSON.stringify({ level: 'info', message, ...meta, timestamp: new Date().toISOString() }));
}

function warn(message, meta = {}) {
  console.warn(JSON.stringify({ level: 'warn', message, ...extractReqContext(meta), timestamp: new Date().toISOString() }));
}

function error(message, err = null, meta = {}) {
  const context = extractReqContext(meta);
  console.error(JSON.stringify({
    level: 'error',
    message,
    error: err ? (err.message || err.name || err.code || 'Unknown error') : undefined,
    stack: process.env.NODE_ENV === 'development' && err ? err.stack : undefined,
    ...context,
    timestamp: new Date().toISOString()
  }));
}

module.exports = { debug, info, warn, error };
