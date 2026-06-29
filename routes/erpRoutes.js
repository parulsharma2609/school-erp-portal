const express = require('express');
const router = express.Router();
const erpController = require('../controllers/erpController');
const { requireAuth } = require('../middleware/auth');
const requireERPAccess = require('../middleware/requireERPAccess');
const attendanceRoutes = require('./attendanceRoutes');
const certificateRoutes = require('./erp/certificateRoutes');
const erpAccessService = require('../services/erpAccessService');

async function requireAnyERPAccess(req, res, next) {
  if (!req.user) {
    return res.redirect('/login?error=Please login first');
  }
  const role = String(req.user.role || '').toLowerCase();
  if (role === 'admin' || role === 'super_admin') {
    return next();
  }
  const activeModules = await erpAccessService.getUserActiveModules(req.user);
  if (activeModules && activeModules.length > 0) {
    return next();
  }
  return res.status(403).render('error', {
    title: 'Access Denied',
    message: 'You do not have access to the ERP portal.'
  });
}

router.use(requireAuth, requireAnyERPAccess);

// Middleware to load user's active ERP modules and permissions for views
router.use(async (req, res, next) => {
  const activeModules = await erpAccessService.getUserActiveModules(req.user);
  res.locals.userActiveModules = activeModules.map(m => m.module_key);

  const isBypass = ['admin', 'super_admin'].includes(String(req.user.role).toLowerCase());
  let userPermissions = [];
  if (isBypass) {
    const erpPermissions = require('../config/erpPermissions');
    userPermissions = Object.values(erpPermissions).flat().map(p => p.key);
  } else {
    const { UserERPAccess } = require('../models');
    const accesses = await UserERPAccess.findAll({
      where: { tenant_id: req.user.tenant_id, user_id: req.user.id }
    });
    userPermissions = accesses.reduce((acc, row) => {
      return acc.concat(row.permissions || []);
    }, []);
  }
  res.locals.userPermissions = userPermissions;
  next();
});

// ERP Home
router.get('/', erpController.dashboard);

// Mount Attendance Sub-router
router.use('/attendance', requireERPAccess('attendance'), attendanceRoutes);

// Mount Certificates Sub-router
router.use('/certificates', certificateRoutes);

module.exports = router;
