const erpAccessService = require('../services/erpAccessService');
const logger = require('../utils/logger');

/**
 * Express middleware factory to restrict access to users with active ERP access.
 * 
 * Usage:
 * const requireERPAccess = require('../middleware/requireERPAccess');
 * router.get('/attendance', requireERPAccess('attendance'), controller);
 * 
 * @param {string} moduleKey The key of the ERP module (e.g., 'attendance', 'fees')
 */
function requireERPAccess(moduleKey) {
  return async (req, res, next) => {
    // 1. Ensure user is authenticated (populated by requireAuth middleware)
    if (!req.user) {
      logger.warn('ERP Access Denied: User not authenticated in request context', {
        moduleKey,
        path: req.originalUrl
      });
      return res.redirect('/login?error=Please login first');
    }

    // 2. Check access using service
    const hasAccess = await erpAccessService.hasAccess(req.user, moduleKey);

    if (!hasAccess) {
      logger.warn('ERP Access Denied: Insufficient permissions', {
        userId: req.user.id,
        tenantId: req.user.tenant_id,
        role: req.user.role,
        moduleKey,
        path: req.originalUrl,
        ip: req.ip || req.connection?.remoteAddress
      });

      const message = `You do not have access to the ${moduleKey} module. Please contact your system administrator if you require access.`;

      // Handle JSON request
      if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
        return res.status(403).json({
          success: false,
          error: message
        });
      }

      // Handle standard EJS page rendering
      return res.status(403).render('error', {
        title: 'Access Denied',
        message
      });
    }

    // 3. User has access, proceed
    next();
  };
}

module.exports = requireERPAccess;
