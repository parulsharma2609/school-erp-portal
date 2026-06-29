const express = require('express');
const { requireAuth, requireRole, requireSetup } = require('../middleware/auth');
const studentLearningController = require('../controllers/studentLearningController');

const router = express.Router();

// Exact match of existing student route middleware usage pattern
router.use(requireAuth, requireRole('student'));

router.use(requireSetup);

router.get('/', studentLearningController.subjectsDashboard);
router.get('/subject/:subjectId', studentLearningController.chaptersPage);
router.get('/chapter/:chapterId', studentLearningController.materialsPage);
router.post('/material/:materialId/complete', studentLearningController.markMaterialComplete);

router.get('/quiz/:chapterId', studentLearningController.startQuiz);
router.post('/quiz/:chapterId/submit', studentLearningController.submitQuiz);
router.get('/quiz/result/:resultId', studentLearningController.quizResult);

module.exports = router;