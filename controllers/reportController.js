const { Class, SubjectMaster, User, AcademicSession } = require('../models');
const reportService = require('../services/reportService');
const logger = require('../utils/logger');
const reportHelpers = require('../utils/reportHelpers');
const { getClasses } = require('../services/classService');

async function index(req, res) {
  const basePath = req.user.role === 'teacher' ? '/teacher' : '/admin';
  
  res.render('reports/index', {
    title: 'Reports Module',
    currentUser: req.user,
    basePath,
    success: req.query.success,
    error: req.query.error
  });
}

async function studentReport(req, res) {
  const tenantId = req.user.tenant_id;
  const basePath = req.user.role === 'teacher' ? '/teacher' : '/admin';
  
  const classes = await getClasses(tenantId);
  const subjects = await SubjectMaster.findAll({ where: { tenant_id: tenantId }, order: [['subject_name', 'ASC']] });
  const sessions = await AcademicSession.findAll({ where: { tenant_id: tenantId }, order: [['session_name', 'DESC']] });

  let students = [];
  if (req.query.class_id) {
    const studentsRaw = await User.findAll({ where: { tenant_id: tenantId, role: 'student', is_active: true, class_id: req.query.class_id } });
    students = studentsRaw.sort((a, b) => {
      const numA = parseInt(a.roll_number, 10);
      const numB = parseInt(b.roll_number, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA === numB ? String(a.name).localeCompare(String(b.name)) : numA - numB;
      return String(a.roll_number || '').localeCompare(String(b.roll_number || ''));
    });
  }

  let reportData = null;
  if (req.query.class_id && req.query.student_id) {
    let userScope = {};
    let testScope = {};

    reportData = await reportService.generateStudentReport(tenantId, req.query, userScope, testScope);
  }

  res.render('reports/student-report', {
    title: 'Student Performance Report',
    currentUser: req.user,
    basePath,
    classes,
    subjects,
    sessions,
    students,
    filters: req.query,
    reportData,
    helpers: reportHelpers
  });
}

async function classReport(req, res) {
  const tenantId = req.user.tenant_id;
  const basePath = req.user.role === 'teacher' ? '/teacher' : '/admin';

  const classes = await getClasses(tenantId);
  const sessions = await AcademicSession.findAll({ where: { tenant_id: tenantId }, order: [['session_name', 'DESC']] });
  const subjects = await SubjectMaster.findAll({ where: { tenant_id: tenantId }, order: [['subject_name', 'ASC']] });

  let reportData = null;
  if (req.query.class_id) {
    let userScope = {};
    let testScope = {};

    reportData = await reportService.generateClassReport(tenantId, req.query, userScope, testScope);
  }

  res.render('reports/class-report', {
    title: 'Class Performance Report',
    currentUser: req.user,
    basePath,
    classes,
    sessions,
    subjects,
    filters: req.query,
    reportData,
    helpers: reportHelpers
  });
}

async function fetchClassStudents(req, res) {
  try {
    const class_id = parseInt(req.query.class_id, 10);
    if (isNaN(class_id)) return res.json({ students: [] });

    const students = await User.findAll({
      where: { class_id, role: 'student', tenant_id: req.user.tenant_id, is_active: true },
      attributes: ['id', 'name', 'username', 'roll_number']
    });
        
    students.sort((a, b) => {
      const numA = parseInt(a.roll_number, 10);
      const numB = parseInt(b.roll_number, 10);
      if (!isNaN(numA) && !isNaN(numB)) {
        if (numA === numB) return String(a.name).localeCompare(String(b.name));
        return numA - numB;
      }
      return String(a.roll_number || '').localeCompare(String(b.roll_number || ''));
    });
        
    res.json({ students });
  } catch (err) {
    logger.error('Fetch class students failed', err);
    res.status(500).json({ error: 'Failed to fetch students' });
  }
}

module.exports = {
  index,
  studentReport,
  classReport,
  fetchClassStudents
};