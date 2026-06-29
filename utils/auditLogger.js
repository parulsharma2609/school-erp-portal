const { AuditLog } = require('../models');
const logger = require('./logger');

const auditLogger = {
  log: async ({ req, tenantId, userId, role, action, entityType, entityId, details }) => {
    try {
      if (!AuditLog) return;
      
      const ipAddress = req ? (req.ip || (req.connection && req.connection.remoteAddress)) : null;

      const finalTenantId = role === 'super_admin' ? null : (tenantId || null);

      await AuditLog.create({
        tenant_id: finalTenantId,
        user_id: userId || null,
        user_role: role || null,
        action: action,
        entity_type: entityType || null,
        entity_id: entityId ? String(entityId) : null,
        details_json: details ? JSON.stringify(details) : null,
        ip_address: ipAddress || null
      });
    } catch (err) {
      // Fail silently to ensure main operation continues
      logger.error('Audit logging failed', err);
    }
  }
};

module.exports = auditLogger;