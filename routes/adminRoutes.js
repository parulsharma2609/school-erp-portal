const express = require('express');
const adminController = require('../controllers/adminController');
const reportController = require('../controllers/reportController');
const { requireAuth, requireRole, requireSetup } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

router.get('/dashboard', adminController.dashboard);

router.get('/classes', adminController.classesPage);
router.post('/classes', adminController.createClass);
router.post('/classes/:id/delete', adminController.deleteClass);

router.get('/subjects', adminController.subjectsPage);
router.post('/subjects', adminController.createSubject);
router.post('/subjects/:id/delete', adminController.deleteSubject);

router.get('/students', adminController.studentsPage);
router.post('/student', adminController.createStudent);
router.delete('/student/:id', adminController.deleteStudent);
router.post('/student/:id/delete', adminController.deleteStudent);
router.get('/tests', requireSetup, adminController.testsPage);
router.get('/tests/new', requireSetup, adminController.newTestPage);
router.post('/tests/:id/publish', requireSetup, adminController.publishTest);
router.get('/tests/:id/edit', requireSetup, adminController.editTestPage);
router.post('/tests/:id', requireSetup, adminController.updateTest);
router.post('/test', requireSetup, adminController.createTest);
router.get('/results', requireSetup, adminController.resultsPage);
router.get('/performance', requireSetup, adminController.performancePage);

router.get('/reports', requireSetup, reportController.index);
router.get('/reports/student', requireSetup, reportController.studentReport);
router.get('/reports/class', requireSetup, reportController.classReport);
router.get('/reports/api/students', requireSetup, reportController.fetchClassStudents);

router.post('/student/:id/reset-password', adminController.resetPassword);
router.get('/promotions', requireSetup, adminController.promotionsWizardPage);
router.get('/api/promotions/students', requireSetup, adminController.fetchClassStudents);
router.post('/promotions/execute', requireSetup, adminController.executePromotion);

module.exports = router;
