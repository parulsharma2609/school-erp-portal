const express = require('express');
const studentController = require('../controllers/studentController');
const { requireAuth, requireRole, requireSetup } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireRole('student'));

router.get('/', (req, res) => res.redirect('/student/dashboard'));
router.get('/dashboard', studentController.dashboard);
router.get('/tests', requireSetup, studentController.testsPage);
router.post('/start-test/:id', requireSetup, studentController.startTest);
router.post('/submit-test/:id', requireSetup, studentController.submitTest);
router.get('/result/:id', requireSetup, studentController.resultPage);
router.get('/performance', requireSetup, studentController.performancePage);

module.exports = router;
