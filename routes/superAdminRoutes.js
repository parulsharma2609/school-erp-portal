const express = require('express');
const superAdminController = require('../controllers/superAdminController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireRole('super_admin'));

router.get('/dashboard', superAdminController.dashboard);
router.get('/tenants', superAdminController.listTenants);
router.get('/tenants/new', superAdminController.newTenantPage);
router.post('/tenants', superAdminController.createTenant);
router.get('/tenants/:id/edit', superAdminController.editTenantPage);
router.post('/tenants/:id/edit', superAdminController.updateTenant);
router.post('/tenants/:id/renew', superAdminController.renewSubscription);
router.post('/tenants/:id/admin', superAdminController.createTenantAdmin);
router.post('/tenants/:id/admin/reset-password', superAdminController.resetTenantAdminPassword);
router.post('/tenants/:id/record-payment', superAdminController.recordPayment);

router.get('/master-classes', superAdminController.masterClassesPage);
router.post('/master-classes', superAdminController.createMasterClass);
router.post('/master-classes/:id/edit', superAdminController.updateMasterClass);
router.post('/master-classes/:id/toggle', superAdminController.toggleMasterClass);
router.post('/master-classes/:id/delete', superAdminController.deleteMasterClass);

router.get('/master-streams', superAdminController.masterStreamsPage);
router.post('/master-streams', superAdminController.createMasterStream);
router.post('/master-streams/:id/edit', superAdminController.updateMasterStream);
router.post('/master-streams/:id/toggle', superAdminController.toggleMasterStream);
router.post('/master-streams/:id/delete', superAdminController.deleteMasterStream);

router.get('/master-subjects', superAdminController.masterSubjectsPage);
router.post('/master-subjects', superAdminController.createMasterSubject);
router.post('/master-subjects/:id/edit', superAdminController.updateMasterSubject);
router.post('/master-subjects/:id/toggle', superAdminController.toggleMasterSubject);
router.post('/master-subjects/:id/delete', superAdminController.deleteMasterSubject);

module.exports = router;