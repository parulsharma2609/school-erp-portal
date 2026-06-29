const express = require('express');
const teacherController = require('../controllers/teacherController');
const reportController = require('../controllers/reportController');
const { requireAuth, requireRole, requireSetup } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireRole('teacher'));

router.get('/dashboard', teacherController.dashboard);
router.get('/tests', requireSetup, teacherController.testsPage);
router.get('/class-tests', requireSetup, teacherController.classTestRecordsPage);
router.post('/class-tests', requireSetup, teacherController.createClassTestRecord);
router.get('/results', requireSetup, teacherController.resultsPage);
router.get('/performance', requireSetup, teacherController.performancePage);
router.get('/tests/new', requireSetup, teacherController.newTestPage);
router.post('/test', requireSetup, teacherController.createTest);
router.post('/tests/:id/publish', requireSetup, teacherController.publishTest);
router.get('/tests/:id/edit', requireSetup, teacherController.editTestPage);
router.post('/tests/:id', requireSetup, teacherController.updateTest);

router.get('/reports', requireSetup, reportController.index);
router.get('/reports/student', requireSetup, reportController.studentReport);
router.get('/reports/class', requireSetup, reportController.classReport);
router.get('/reports/api/students', requireSetup, reportController.fetchClassStudents);

module.exports = router;
