const express = require('express');
const router = express.Router();
const erpController = require('../controllers/erpController');
const multer = require('multer');

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (
      file.originalname.toLowerCase().endsWith('.csv') ||
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/csv' ||
      file.mimetype === 'application/vnd.ms-excel'
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files are allowed'));
    }
  }
});

// Attendance Center (Home Screen showing metrics & action cards)
router.get('/', erpController.attendanceCenterPage);

// Daily Manual Attendance Entry
router.get('/entry', erpController.attendancePage);
router.post('/entry', erpController.saveAttendance);
router.get('/students', erpController.fetchClassStudents);

// Daily CSV Import
router.get('/import', erpController.importPage);
router.get('/import/sample', erpController.downloadSampleCsv);
router.post('/import', csvUpload.single('csv_file'), erpController.executeImport);

// Summary Override Upload
router.get('/summary-upload', erpController.summaryUploadPage);
router.get('/summary-upload/sample', erpController.downloadSummarySampleCsv);
router.post('/summary-upload', csvUpload.single('csv_file'), erpController.executeSummaryUpload);
router.post('/summary-upload/manual', erpController.saveManualSummary);

// Reports & Editing
router.get('/reports', erpController.reportsPage);
router.get('/reports/export-logs', erpController.exportDailyLogsCsv);
router.get('/reports/export-summaries', erpController.exportStudentSummariesCsv);
router.get('/edit/:id', erpController.editPage);
router.post('/edit/:id', erpController.updateAttendance);

module.exports = router;
