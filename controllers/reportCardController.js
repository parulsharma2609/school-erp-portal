const { Op } = require('sequelize');
const { User, Class, Test, Result, ReportCardTerm, ReportCardAssessmentMapping, AssessmentType, AcademicSession, ReportCardTermCategory, TenantSetting, AttendanceSummary } = require('../models');
const logger = require('../utils/logger');
const { calculateReportCard } = require('../services/reportCardCalculator');
const attendanceAnalyticsService = require('../services/attendanceAnalyticsService');
const { invalidateTenantSettingsCache } = require('../utils/tenantSettingsCache');
const { formatDisplayDate } = require('../utils/dateTime');
const { getClasses } = require('../services/classService');

async function getOrCreateCurrentSession(tenantId) {
  return await AcademicSession.findOne({ where: { is_current: true, tenant_id: tenantId } });
}

async function reportCardGenerationPage(req, res) {
  try {
    const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
    if (!currentSession) return res.redirect('/admin/dashboard?error=Setup Required');

    const terms = await ReportCardTerm.findAll({
      where: { tenant_id: req.user.tenant_id, is_active: true },
      order: [['display_order', 'ASC']]
    });

    const classes = await getClasses(req.user.tenant_id);

    res.render('admin/report-cards/generate', {
      title: 'Generate Report Cards',
      terms,
      classes,
      success: req.query.success,
      error: req.query.error,
      tenantSettings: res.locals.tenantSettings
    });
  } catch (err) {
    logger.error('Report Card Generation Page error', err);
    res.redirect('/admin/report-cards?error=Unable to load generation page');
  }
}

async function reportCardPreview(req, res) {
  try {
    const studentIdParam = req.params.studentId;
    const termId = parseInt(req.query.term_id, 10);
    const classId = parseInt(req.query.class_id, 10);
    
    if (isNaN(termId)) {
      return res.redirect('/admin/report-cards/generate?error=Term is required');
    }

    const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);

    let students = [];
    if (studentIdParam === 'all') {
      if (isNaN(classId)) return res.redirect('/admin/report-cards/generate?error=Class is required for bulk generation');
      students = await User.findAll({
        where: { class_id: classId, tenant_id: req.user.tenant_id, role: 'student', is_active: true },
        include: [{ model: Class }]
      });
    } else {
      const studentId = parseInt(studentIdParam, 10);
      if (isNaN(studentId)) return res.redirect('/admin/report-cards/generate?error=Student is required');
      const student = await User.findOne({
        where: { id: studentId, tenant_id: req.user.tenant_id, role: 'student' },
        include: [{ model: Class }]
      });
      if (student) students.push(student);
    }
    
    students.sort((a, b) => {
      const numA = parseInt(a.roll_number, 10);
      const numB = parseInt(b.roll_number, 10);
      if (!isNaN(numA) && !isNaN(numB)) {
        if (numA === numB) return String(a.name || '').localeCompare(String(b.name || ''));
        return numA - numB;
      }
      return String(a.roll_number || '').localeCompare(String(b.roll_number || ''));
    });

    if (students.length === 0) return res.redirect('/admin/report-cards/generate?error=No students found');

    const term = await ReportCardTerm.findOne({
      where: { id: termId, tenant_id: req.user.tenant_id }
    });
    if (!term) return res.redirect('/admin/report-cards/generate?error=Term not found');

    const categories = await ReportCardTermCategory.findAll({
      where: { term_id: termId, tenant_id: req.user.tenant_id },
      include: [{
        model: ReportCardAssessmentMapping,
        include: [{ model: AssessmentType }]
      }],
      order: [['display_order', 'ASC'], ['id', 'ASC']]
    });

    const mappedAssessmentTypeIds = categories.flatMap(cat => 
      cat.ReportCardAssessmentMappings ? cat.ReportCardAssessmentMappings.map(m => m.assessment_type_id) : []
    );
    
    const studentIds = students.map(s => s.id);
    const results = await Result.findAll({
      where: {
        user_id: { [Op.in]: studentIds },
        tenant_id: req.user.tenant_id,
        status: { [Op.in]: ['submitted', 'expired'] },
        historical_session_name: currentSession.session_name
      },
      include: [{
        model: Test,
        where: { assessment_type_id: { [Op.in]: mappedAssessmentTypeIds.length ? mappedAssessmentTypeIds : [-1] } },
        include: [{ model: AssessmentType }]
      }]
    });

    const resultsByStudent = new Map();
    results.forEach(r => {
      if (!resultsByStudent.has(r.user_id)) resultsByStudent.set(r.user_id, []);
      resultsByStudent.get(r.user_id).push(r);
    });

    const attendanceByStudent = new Map();
    await Promise.all(students.map(async (student) => {
      const summary = await attendanceAnalyticsService.getStudentAttendanceSummary({
        tenant_id: req.user.tenant_id,
        student_id: student.id,
        session_id: currentSession.id
      });
      if (summary) {
        attendanceByStudent.set(student.id, summary);
      }
    }));

    const studentReports = students.map(student => {
      const studentResults = resultsByStudent.get(student.id) || [];
      const calculatedData = calculateReportCard(studentResults, categories);
      return {
        student,
        reportData: calculatedData.reportData,
        grandTotalObtained: calculatedData.grandTotalObtained,
        grandTotalMax: calculatedData.grandTotalMax,
        overallPercentage: calculatedData.overallPercentage,
        overallGrade: calculatedData.overallGrade,
        attendance: attendanceByStudent.get(student.id) || null
      };
    });

    const options = {
      attendance_mode: req.query.attendance_mode || 'system',
      show_school_logo: req.query.show_school_logo !== 'false',
      show_school_affiliation: req.query.show_school_affiliation !== 'false',
      show_school_address: req.query.show_school_address !== 'false',
      show_school_phone: req.query.show_school_phone !== 'false',
      show_school_website: req.query.show_school_website !== 'false',
      show_school_code: req.query.show_school_code !== 'false',
      show_school_affiliation_no: req.query.show_school_affiliation_no !== 'false',
      show_student_photo: req.query.show_student_photo !== 'false',
      show_admission_no: req.query.show_admission_no !== 'false',
      show_roll_number: req.query.show_roll_number !== 'false',
      show_dob: req.query.show_dob !== 'false',
      show_father_name: req.query.show_father_name !== 'false',
      show_mother_name: req.query.show_mother_name !== 'false',
      show_apaar_id: req.query.show_apaar_id !== 'false',
      show_gender: req.query.show_gender !== 'false',
      show_blood_group: req.query.show_blood_group !== 'false',
      show_guardian_phone: req.query.show_guardian_phone !== 'false',
      show_grand_total: req.query.show_grand_total !== 'false',
      show_percentage: req.query.show_percentage !== 'false',
      show_overall_grade: req.query.show_overall_grade !== 'false',
      show_coscholastic: req.query.show_coscholastic !== 'false',
      show_grade_scale: req.query.show_grade_scale !== 'false',
      show_teacher_evaluation: req.query.show_teacher_evaluation !== 'false',
      show_principal_remarks: req.query.show_principal_remarks !== 'false',
      show_sig_teacher: req.query.show_sig_teacher !== 'false',
      show_sig_principal: req.query.show_sig_principal !== 'false',
      show_sig_parent: req.query.show_sig_parent !== 'false'
    };

    res.render('admin/report-cards/preview', {
      title: 'Report Card Preview', term, categories, options,
      studentReports,
      currentSession,
      tenantSettings: res.locals.tenantSettings,
      tenantName: res.locals.tenantName,
      formatDisplayDate
    });
  } catch (err) {
    logger.error('Report Card Preview error', err);
    res.redirect('/admin/report-cards/generate?error=Unable to load preview');
  }
}

async function saveReportCardDefaults(req, res) {
  try {
    const [settings] = await TenantSetting.findOrCreate({
      where: { tenant_id: req.user.tenant_id }
    });
    settings.report_card_defaults = req.body;
    await settings.save();

    invalidateTenantSettingsCache(req.app, req.user.tenant_id);

    res.json({ success: true, message: 'Defaults saved successfully.' });
  } catch (err) {
    logger.error('Failed to save report card defaults', err);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

module.exports = { reportCardGenerationPage, reportCardPreview, saveReportCardDefaults };
