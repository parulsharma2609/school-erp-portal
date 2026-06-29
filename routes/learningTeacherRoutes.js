const express = require('express');
const { requireAuth, requireSetup } = require('../middleware/auth');
const learningTeacherController = require('../controllers/learningTeacherController');

const router = express.Router();

// All routes in this file are protected and require a teacher or admin role.
router.use(requireAuth, (req, res, next) => {
  if (req.user && (req.user.role === 'teacher' || req.user.role === 'admin')) {
    return next();
  }
  return res.status(403).render('error', {
    title: 'Access denied',
    message: 'You do not have permission to access this page.'
  });
});

// Apply setup restriction to all learning management routes
router.use(requireSetup);

// Learning Module Dashboard for Teachers
router.get('/subjects', learningTeacherController.subjectsDashboard);

// Material Management pages
// These must be defined BEFORE the generic /chapters/:classId/:subjectId route to prevent matching conflicts.
router.get('/chapters/:chapterId/materials', learningTeacherController.materialsPage);
router.post('/chapters/:chapterId/materials', learningTeacherController.createMaterial);
router.post('/materials/:id/edit', learningTeacherController.updateMaterial);
router.post('/materials/:id/delete', learningTeacherController.deleteMaterial);
router.post('/materials/:id/reorder', learningTeacherController.reorderMaterial);

// Quiz Management pages
router.get('/chapters/:chapterId/quiz', learningTeacherController.quizPage);
router.post('/chapters/:chapterId/quiz', learningTeacherController.saveQuiz);

// Chapter Management pages
router.get('/chapters/:classId/:subjectId', learningTeacherController.chaptersPage);
router.post('/chapters', learningTeacherController.createChapter);
router.post('/chapters/:id/edit', learningTeacherController.updateChapter);
router.post('/chapters/:id/delete', learningTeacherController.deleteChapter);
router.post('/chapters/:id/reorder', learningTeacherController.reorderChapter);

module.exports = router;