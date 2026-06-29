const jwt = require('jsonwebtoken');
const { User, Session, TenantSubscription } = require('../models');
const logger = require('../utils/logger');
const { getSubscriptionLifecycle, getDaysUntilLock } = require('../utils/subscriptionLifecycle');

const COOKIE_NAME = 'jk_exam_token';

function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, name: user.name, tenantId: user.tenant_id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );
}

function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'strict', // Upgraded to Strict for high-security exam environments
    secure: isProd, // Must be true in production (requires HTTPS)
    maxAge: 8 * 60 * 60 * 1000
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME);
  res.clearCookie('jk_lifecycle', { path: '/' });
  res.clearCookie('jk_days_until_lock', { path: '/' });
}

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies[COOKIE_NAME] || parseBearerToken(req);
    if (!token) return res.redirect('/login?error=Please login first');

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const [user, activeSession] = await Promise.all([
      User.findByPk(decoded.id),
      Session.findOne({ where: { user_id: decoded.id, token, is_active: true } })
    ]);

    if (!user || !activeSession) {
      clearAuthCookie(res);
      return res.redirect('/login?error=Your session expired. Please login again');
    }

    req.authToken = token;

    req.user = user;
    req.user.tenant_id = user.tenant_id || decoded.tenantId;

    if (user.role !== 'super_admin' && req.user.tenant_id) {
      const subscription = await TenantSubscription.findOne({ 
        where: { tenant_id: req.user.tenant_id }, 
        order: [['created_at', 'DESC']] 
      });
      if (subscription) {
        if (subscription.status === 'HOLD') {
          logger.warn('Authorization Failure: Tenant on Hold', {
            userId: req.user.id,
            tenantId: req.user.tenant_id,
            role: req.user.role,
            path: req.originalUrl,
            ip: req.ip || req.connection?.remoteAddress
          });
          return res.status(403).render('error', { title: 'Account Suspended', message: 'This academy account is currently on hold. Please contact administration.' });
        }
        const lifecycle = getSubscriptionLifecycle(subscription);
        const daysUntilLock = getDaysUntilLock(subscription);
        res.locals.subscriptionLifecycle = lifecycle;
        res.cookie('jk_lifecycle', lifecycle, { path: '/', httpOnly: false, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });

        if (daysUntilLock !== null) {
          res.cookie('jk_days_until_lock', daysUntilLock, { path: '/', httpOnly: false, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
        } else {
          res.clearCookie('jk_days_until_lock', { path: '/' });
        }

        if (subscription.status === 'EXPIRED' && lifecycle === 'LOCKED') {
          const allowedLockedRoutes = ['/logout'];
          
          if (!allowedLockedRoutes.includes(req.path)) {
            logger.warn('Authorization Failure: Tenant Locked', {
              userId: req.user.id,
              tenantId: req.user.tenant_id,
              role: req.user.role,
              path: req.originalUrl,
              ip: req.ip || req.connection?.remoteAddress
            });
            const lockedMsg = 'This academy subscription expired over 30 days ago. All portal access is currently restricted. Please contact your administration to renew the subscription and restore full access.';
            if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
              return res.status(403).json({ success: false, error: lockedMsg });
            }
            return res.status(403).render('locked', { title: 'Account Locked', currentUser: req.user });
          }
        }
        
        if (lifecycle === 'READ_ONLY' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
          const allowedReadOnlyRoutes = ['/logout'];
          // Explicitly exclude logout so users can securely leave their session using exact path matching
          if (!allowedReadOnlyRoutes.includes(req.path)) {
            logger.warn('Authorization Failure: Tenant in Read-Only Mode', {
              userId: req.user.id,
              tenantId: req.user.tenant_id,
              role: req.user.role,
              method: req.method,
              path: req.originalUrl,
              ip: req.ip || req.connection?.remoteAddress
            });
            
            const readOnlyMsg = 'This action requires write access. Your subscription is currently in read-only mode. You may continue viewing data, but changes cannot be saved until subscription renewal.';
            if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
              return res.status(403).json({ success: false, error: readOnlyMsg });
            }
            return res.status(403).render('error', { title: '🔒 Write Access Disabled', message: readOnlyMsg });
          }
        }
      }
    }

    res.locals.currentUser = user;
    res.locals.erpBasePath = '/admin/erp';
    
    // Dynamically retrieve user active ERP modules for navbar layout
    const erpAccessService = require('../services/erpAccessService');
    const activeModules = await erpAccessService.getUserActiveModules(user);
    const IMPLEMENTED_ERP_MODULES = ['attendance', 'certificates'];
    res.locals.teacherErpModules = activeModules.filter(mod => 
      IMPLEMENTED_ERP_MODULES.includes(mod.module_key)
    );

    next();
  } catch (err) {
    const ip = req.ip || req.connection?.remoteAddress;
    const token = req.cookies[COOKIE_NAME] || parseBearerToken(req);
    let decodedRaw = null;
    try { if (token) decodedRaw = jwt.decode(token); } catch(e) {}
    
    logger.warn('JWT Validation Failure', {
      path: req.originalUrl,
      ip,
      reason: err.message,
      failureType: err.name,
      userId: decodedRaw ? decodedRaw.id : 'unknown',
      tenantId: decodedRaw ? decodedRaw.tenantId : 'unknown'
    });

    clearAuthCookie(res);
    return res.redirect('/login?error=Invalid session. Please login again');
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      logger.warn('Authorization Failure: Role Mismatch', {
        userId: req.user ? req.user.id : 'unknown',
        tenantId: req.user ? req.user.tenant_id : 'unknown',
        role: req.user ? req.user.role : 'unknown',
        requiredRole: role,
        path: req.originalUrl,
        ip: req.ip || req.connection?.remoteAddress
      });
      return res.status(403).render('error', {
        title: 'Access denied',
        message: 'You do not have permission to access this page.'
      });
    }

    next();
  };
}

function redirectIfLoggedIn(req, res, next) {
  const token = req.cookies[COOKIE_NAME];
  if (!token) return next();

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role === 'super_admin') return res.redirect('/super-admin/dashboard');
    if (decoded.role === 'admin') return res.redirect('/admin/dashboard');
    if (decoded.role === 'teacher') return res.redirect('/teacher/dashboard');
    if (decoded.role === 'student') return res.redirect('/student/dashboard');
  } catch (err) {
    clearAuthCookie(res);
  }

  next();
}

async function requireSetup(req, res, next) {
  try {
    if (req.user && req.user.tenant_id && req.user.role !== 'super_admin') {
      const { Class, SubjectMaster, AssessmentType } = require('../models');
      const [classesCount, subjectsCount, assessmentTypesCount] = await Promise.all([
        Class.count({ where: { tenant_id: req.user.tenant_id } }),
        SubjectMaster.count({ where: { tenant_id: req.user.tenant_id } }),
        AssessmentType.count({ where: { tenant_id: req.user.tenant_id, is_active: true } })
      ]);
      
      if (classesCount === 0 || subjectsCount === 0 || assessmentTypesCount === 0) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(403).json({ error: 'Setup Required: Please create at least one Class, Subject and Assessment Type before continuing.' });
        }
        return res.status(403).render('setup-required', { title: 'Setup Required', currentUser: req.user });
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

function parseBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7);
}

module.exports = {
  COOKIE_NAME,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
  requireRole,
  redirectIfLoggedIn,
  requireSetup
};
