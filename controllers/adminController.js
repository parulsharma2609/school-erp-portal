const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { sequelize, User, AcademicSession, StudentClass, Class, SubjectMaster, Test, Question, TestQuestion, Result, Session, TestClass, TenantSubscription, Plan, TenantSetting, SubscriptionPayment, MasterAssessmentType, AssessmentType, ReportCardTerm, ReportCardAssessmentMapping, ReportCardTermCategory, AttendanceSummary, ERPModule, UserERPAccess, AttendanceEntry, CertificateIssues } = require('../models');
const logger = require('../utils/logger');
const auditLogger = require('../utils/auditLogger');
const { validatePassword } = require('../utils/validators');
const { buildSchoolProfilePayload } = require('../utils/schoolProfileValidators');
const { saveTenantImage, deleteTenantAsset } = require('../utils/tenantUpload');
const { invalidateTenantSettingsCache } = require('../utils/tenantSettingsCache');
const { formatDisplayDate } = require('../utils/dateTime');

const { getActionableInsights } = require('../utils/analytics');
const performanceService = require('../services/performanceService');
const { getSubscriptionLifecycle, getDaysUntilLock } = require('../utils/subscriptionLifecycle');
const attendanceAnalyticsService = require('../services/attendanceAnalyticsService');
const { getClasses, getClassNameMap, getClassesForPromotion } = require('../services/classService');

const MAX_CSV_IMPORT_ROWS = 1000;

async function checkPlanLimit(tenantId, role, transaction) {
  const subscription = await TenantSubscription.findOne({
    where: { tenant_id: tenantId },
    order: [['created_at', 'DESC']],
    include: [Plan],
    transaction
  });

  if (!subscription || !subscription.Plan) {
    return { allowed: false, message: 'No subscription found for this tenant.' };
  }

  const lifecycle = getSubscriptionLifecycle(subscription);
  if (lifecycle !== 'ACTIVE' && lifecycle !== 'GRACE_PERIOD') {
    return { allowed: false, message: 'Your subscription has expired. Please renew to add more users.' };
  }

  const plan = subscription.Plan;
  const currentCount = await User.count({ where: { tenant_id: tenantId, role, is_active: true }, transaction });

  if (role === 'student' && currentCount >= plan.student_limit) {
    return { allowed: false, message: 'Student limit reached for current subscription plan. Please upgrade your plan.' };
  }
  if (role === 'teacher' && currentCount >= plan.teacher_limit) {
    return { allowed: false, message: 'Teacher limit reached for current subscription plan. Please upgrade your plan.' };
  }

  return { allowed: true };
}

async function dashboard(req, res) {
  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  const sessionFilter = currentSession ? { session_id: currentSession.id } : {};
  const sessionResultFilter = currentSession ? { historical_session_name: currentSession.session_name } : {};

  const [totalStudents, totalTeachers, onlineTestsCount, classTestsCount, totalAttempts, allSessions, recentUsers, recentTestsRaw, totalClasses, totalSubjects, totalAssessmentTypes, subscription, latestPayment] = await Promise.all([
    User.count({ where: { role: 'student', tenant_id: req.user.tenant_id, is_active: true } }),
    User.count({ where: { role: 'teacher', tenant_id: req.user.tenant_id, is_active: true } }),
    Test.scope('examOnly').count({ where: { type: 'online_test', tenant_id: req.user.tenant_id, ...sessionFilter } }),
    Test.scope('examOnly').count({ where: { type: 'class_test', tenant_id: req.user.tenant_id, ...sessionFilter } }),
    Result.scope('examOnly').count({ where: { tenant_id: req.user.tenant_id, status: { [Op.in]: ['submitted', 'expired'] }, ...sessionResultFilter } }),
    AcademicSession.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['session_name', 'DESC']] }),
    User.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['created_at', 'DESC']], limit: 5, attributes: ['name', 'role', 'created_at'] }),
    Test.scope('examOnly').findAll({
      where: { tenant_id: req.user.tenant_id, ...sessionFilter },
      order: [['created_at', 'DESC']],
      limit: 5,
      attributes: ['title', 'type', 'created_at'],
      include: [{ model: AssessmentType, attributes: ['name'] }]
    }),
    Class.count({ where: { tenant_id: req.user.tenant_id } }),
    SubjectMaster.count({ where: { tenant_id: req.user.tenant_id } }),
    AssessmentType.count({ where: { tenant_id: req.user.tenant_id, is_active: true } }),
    TenantSubscription.findOne({
      where: { tenant_id: req.user.tenant_id },
      include: [Plan],
      order: [['created_at', 'DESC']]
    }),
    sequelize.models.SubscriptionPayment.findOne({
        where: { tenant_id: req.user.tenant_id },
        order: [['payment_date', 'DESC'], ['id', 'DESC']]
    })
  ]);

  const activities = [];
  recentUsers.forEach(u => activities.push({ type: 'user', title: u.name, role: u.role, date: u.createdAt || u.created_at }));
  recentTestsRaw.forEach(t => activities.push({ type: 'test', title: t.title, testType: t.type, date: t.createdAt || t.created_at, assessmentType: t.AssessmentType ? t.AssessmentType.name : 'Not Assigned' }));
  activities.sort((a, b) => new Date(b.date) - new Date(a.date));
  const recentActivity = activities.slice(0, 5);

  const totalTests = (onlineTestsCount || 0) + (classTestsCount || 0);

  const planName = subscription && subscription.Plan ? subscription.Plan.name : 'No Active Plan';
  const studentLimit = subscription && subscription.Plan ? subscription.Plan.student_limit : '-';
  const teacherLimit = subscription && subscription.Plan ? subscription.Plan.teacher_limit : '-';

  const studentLimitVal = parseInt(studentLimit, 10) || 0;
  const teacherLimitVal = parseInt(teacherLimit, 10) || 0;

  const studentUsagePct = studentLimitVal > 0 ? Math.round((totalStudents / studentLimitVal) * 100) : 0;
  const teacherUsagePct = teacherLimitVal > 0 ? Math.round((totalTeachers / teacherLimitVal) * 100) : 0;

  const getStatus = (pct) => {
    if (pct >= 95) return 'critical';
    if (pct >= 80) return 'warning';
    return 'normal';
  };

  const studentStatus = getStatus(studentUsagePct);
  const teacherStatus = getStatus(teacherUsagePct);

  let subscriptionStatus = 'No Plan';
  let expiryDate = '-';
  let daysRemaining = '-';
  let expirySeverity = 'normal';
  let renewalBannerText = null;
  let renewalBannerSeverity = null;
  let subscriptionLifecycle = 'UNKNOWN';
  let daysUntilLock = null;

  if (subscription) {
    subscriptionLifecycle = getSubscriptionLifecycle(subscription);
    daysUntilLock = getDaysUntilLock(subscription);

    subscriptionStatus = subscription.status || 'UNKNOWN';
    if (subscription.expires_at) {
      const expDate = new Date(subscription.expires_at);
      const today = new Date();
      
      const parts = expDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).split(' ');
      expiryDate = parts.join('-');
      
      const diffDays = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));

      if (diffDays < 0) {
        daysRemaining = 'Expired';
        expirySeverity = 'critical';
        const expiredDays = Math.abs(diffDays);
        if (subscriptionLifecycle === 'LOCKED') {
          renewalBannerText = `Account locked. Subscription expired ${expiredDays} days ago.`;
        } else {
          renewalBannerText = `Subscription expired ${expiredDays} days ago.`;
        }
        renewalBannerSeverity = 'critical';
      } else {
        daysRemaining = diffDays;
        if (diffDays <= 7) {
          expirySeverity = 'critical'; // Red
          renewalBannerText = 'Urgent Renewal Required';
          renewalBannerSeverity = 'critical';
        } else if (diffDays <= 30) {
          expirySeverity = 'warning'; // Orange
          renewalBannerText = 'Renewal Required Soon';
          renewalBannerSeverity = 'warning';
        } else if (diffDays <= 90) {
          expirySeverity = 'planning'; // Yellow
          renewalBannerText = 'Renewal Planning Recommended';
          renewalBannerSeverity = 'planning';
        } else {
          expirySeverity = 'success'; // Green
        }
      }
    }
  }

  // Source of truth for billing = subscription_payments
  // tenant_subscriptions.amount_paid retained only for legacy compatibility
  let planValueFormatted = null;
  let amountPaidFormatted = null;
  let savingsFormatted = null;
  let hasAmountPaid = false;
  let showSavings = false;
  let isComplimentary = false;

  if (subscription && subscription.Plan) {
    const planValue = subscription.Plan.yearly_price !== null && subscription.Plan.yearly_price !== undefined ? parseFloat(subscription.Plan.yearly_price) : null;
    if (planValue !== null) {
      planValueFormatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(planValue);
      
      hasAmountPaid = true; // Always show the Amount Paid line if a plan exists.

      // Default amount paid to 0 if no payment ledger record exists (e.g., brand new schools on free trial)
      const amountPaid = (latestPayment && latestPayment.amount_paid !== null && latestPayment.amount_paid !== undefined) 
        ? parseFloat(latestPayment.amount_paid) 
        : 0;

      if (amountPaid === 0) {
        amountPaidFormatted = 'Complimentary Access';
        isComplimentary = true;
        showSavings = true;
        savingsFormatted = '100% Discount Applied';
      } else if (amountPaid >= planValue) {
        amountPaidFormatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amountPaid);
        showSavings = false;
      } else {
        amountPaidFormatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amountPaid);
        showSavings = true;
        const savings = planValue - amountPaid;
        savingsFormatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(savings) + ' Discount Applied';
      }
    }
  }

  res.render('admin/dashboard', {
    title: 'Admin Dashboard',
    totalStudents: totalStudents || 0,
    totalTeachers: totalTeachers || 0,
    totalTests: totalTests || 0,
    onlineTestsCount: onlineTestsCount || 0,
    classTestsCount: classTestsCount || 0,
    totalAttempts: totalAttempts || 0,
    currentSession: currentSession || null,
    allSessions: allSessions || [],
    recentActivity: recentActivity || [],
    totalClasses: totalClasses || 0,
    totalSubjects: totalSubjects || 0,
    totalAssessmentTypes: totalAssessmentTypes || 0,
    planName,
    planValueFormatted,
    amountPaidFormatted,
    savingsFormatted,
    hasAmountPaid,
    isComplimentary,
    showSavings,
    studentLimit,
    teacherLimit,
    studentUsagePct,
    teacherUsagePct,
    studentStatus,
    teacherStatus,
    subscriptionStatus,
    expiryDate,
    daysRemaining,
    expirySeverity,
    renewalBannerText,
    renewalBannerSeverity,
    subscriptionLifecycle,
    daysUntilLock,
    success: req.query.success,
    error: req.query.error
  });
}

async function getClassLockState(classId, tenantId) {
  const testIdsRaw = await sequelize.query(
    `SELECT id FROM tests WHERE class_id = :cid AND tenant_id = :tid
     UNION
     SELECT test_id FROM test_classes WHERE class_id = :cid`,
    { replacements: { cid: classId, tid: tenantId }, type: sequelize.QueryTypes.SELECT }
  );
  const testIds = testIdsRaw.map(r => r.id);
  let hasResults = false;
  if (testIds.length > 0) {
    const resultCount = await Result.count({ where: { test_id: { [Op.in]: testIds } } });
    if (resultCount > 0) hasResults = true;
  }
  let hasContent = testIds.length > 0;
  if (!hasContent) {
    const chapCount = await sequelize.models.LearningChapter.count({ where: { class_id: classId, tenant_id: tenantId } });
    const chapClassCount = await sequelize.models.LearningChapterClass.count({ where: { class_id: classId } });
    if (chapCount > 0 || chapClassCount > 0) hasContent = true;
  }
  return { hasResults, hasContent };
}

async function classesPage(req, res) {
  const classesRaw = await getClasses(req.user.tenant_id, { includeInactive: true });

  const masterClasses = await sequelize.models.MasterClass.findAll({ where: { is_active: true }, order: [['level_order', 'ASC']] });
  const masterStreams = await sequelize.models.MasterStream.findAll({ where: { is_active: true }, order: [['name', 'ASC']] });

  const classes = await Promise.all(classesRaw.map(async (c) => {
    const { hasResults, hasContent } = await getClassLockState(c.id, req.user.tenant_id);
    const json = c.toJSON();
    json.hasResults = hasResults;
    json.hasContent = hasContent;
    return json;
  }));

  res.render('admin/classes', { title: 'Manage Classes', classes, masterClasses, masterStreams, success: req.query.success, error: req.query.error });
}

async function createClass(req, res) {
  try {
    const mClassId = parseInt(req.body.master_class_id, 10);
    const mStreamId = req.body.master_stream_id ? parseInt(req.body.master_stream_id, 10) : null;
    const secName = req.body.section_name ? req.body.section_name.trim() : null;

    if (isNaN(mClassId)) return res.redirect('/admin/classes?error=Master Class is required');
    if (!secName) return res.redirect('/admin/classes?error=Section is required');

    const allowedSections = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    if (!allowedSections.includes(secName)) {
      return res.redirect('/admin/classes?error=Invalid section selected');
    }

    const mc = await sequelize.models.MasterClass.findOne({ where: { id: mClassId, is_active: true } });
    const ms = mStreamId ? await sequelize.models.MasterStream.findOne({ where: { id: mStreamId, is_active: true } }) : null;
    
    if (!mc) return res.redirect('/admin/classes?error=Selected Master Class is invalid or archived');
    if (mStreamId && !ms) return res.redirect('/admin/classes?error=Selected Master Stream is invalid or archived');
    
    const finalClassName = `${mc.name}${ms ? ' ' + ms.name : ''} ${secName}`.trim().replace(/\s+/g, ' ');

    const existing = await Class.findOne({ where: { class_name: finalClassName.trim(), tenant_id: req.user.tenant_id } });
    if (existing) return res.redirect('/admin/classes?error=Class already exists');

    const newClass = await Class.create({ 
      class_name: finalClassName.trim(), 
      master_class_id: mClassId,
      master_stream_id: mStreamId,
      section_name: secName,
      tenant_id: req.user.tenant_id 
    });
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Class Created',
      entityType: 'Class',
      entityId: newClass.id,
      details: { class_name: finalClassName.trim() }
    });
    
    return res.redirect('/admin/classes?success=Class created successfully');
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return res.redirect('/admin/classes?error=Class already exists');
    return res.redirect('/admin/classes?error=Unable to create class');
  }
}

async function deleteClass(req, res) {
  try {
    const classId = parseInt(req.params.id, 10);
    
    const { hasResults, hasContent } = await getClassLockState(classId, req.user.tenant_id);
    if (hasResults || hasContent) {
      return res.redirect('/admin/classes?error=This class is in use and cannot be deleted.');
    }

    await Class.destroy({ where: { id: classId, tenant_id: req.user.tenant_id } });
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Class Deleted',
      entityType: 'Class',
      entityId: classId
    });
    
    return res.redirect('/admin/classes?success=Class deleted successfully');
  } catch (err) { return res.redirect('/admin/classes?error=Unable to delete class'); }
}

async function getSubjectLockState(subjectId, tenantId) {
  const testIdsRaw = await sequelize.query(
    `SELECT id FROM tests WHERE subject_id = :sid AND tenant_id = :tid`,
    { replacements: { sid: subjectId, tid: tenantId }, type: sequelize.QueryTypes.SELECT }
  );
  const testIds = testIdsRaw.map(r => r.id);
  let hasResults = false;
  if (testIds.length > 0) {
    const resultCount = await Result.count({ where: { test_id: { [Op.in]: testIds } } });
    if (resultCount > 0) hasResults = true;
  }
  let hasContent = testIds.length > 0;
  if (!hasContent) {
    const qCount = await Question.count({ where: { subject_id: subjectId, tenant_id: tenantId } });
    const chapCount = await sequelize.models.LearningChapter.count({ where: { subject_id: subjectId, tenant_id: tenantId } });
    if (qCount > 0 || chapCount > 0) hasContent = true;
  }
  return { hasResults, hasContent };
}

async function subjectsPage(req, res) {
  const subjectsRaw = await SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });
  const masterSubjects = await sequelize.models.MasterSubject.findAll({ where: { is_active: true }, order: [['name', 'ASC']] });

  const subjects = await Promise.all(subjectsRaw.map(async (s) => {
    const { hasResults, hasContent } = await getSubjectLockState(s.id, req.user.tenant_id);
    const json = s.toJSON();
    json.hasResults = hasResults;
    json.hasContent = hasContent;
    return json;
  }));
  res.render('admin/subjects', { title: 'Manage Subjects', subjects, masterSubjects, success: req.query.success, error: req.query.error });
}

async function createSubject(req, res) {
  try {
    const mSubjId = parseInt(req.body.master_subject_id, 10);
    if (isNaN(mSubjId)) return res.redirect('/admin/subjects?error=Master Subject is required');

    const ms = await sequelize.models.MasterSubject.findOne({ where: { id: mSubjId, is_active: true } });
    if (!ms) return res.redirect('/admin/subjects?error=Selected Master Subject is invalid or archived');
    
    const finalSubjectName = ms.name;

    const existing = await SubjectMaster.findOne({ where: { subject_name: finalSubjectName.trim(), tenant_id: req.user.tenant_id } });
    if (existing) return res.redirect('/admin/subjects?error=Subject already exists');

    const newSubject = await SubjectMaster.create({ subject_name: finalSubjectName.trim(), master_subject_id: mSubjId, tenant_id: req.user.tenant_id });
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Subject Created',
      entityType: 'Subject',
      entityId: newSubject.id,
      details: { subject_name: finalSubjectName.trim() }
    });
    
    return res.redirect('/admin/subjects?success=Subject created successfully');
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return res.redirect('/admin/subjects?error=Subject already exists');
    return res.redirect('/admin/subjects?error=Unable to create subject');
  }
}

async function deleteSubject(req, res) {
  try {
    const subjectId = parseInt(req.params.id, 10);
    
    const { hasResults, hasContent } = await getSubjectLockState(subjectId, req.user.tenant_id);
    if (hasResults || hasContent) {
      return res.redirect('/admin/subjects?error=This subject is in use and cannot be deleted.');
    }

    await SubjectMaster.destroy({ where: { id: subjectId, tenant_id: req.user.tenant_id } });
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Subject Deleted',
      entityType: 'Subject',
      entityId: subjectId
    });
    
    return res.redirect('/admin/subjects?success=Subject deleted successfully');
  } catch (err) { return res.redirect('/admin/subjects?error=Unable to delete subject'); }
}

/* =========================================================
   ASSESSMENT TYPES MANAGEMENT
   ========================================================= */
async function getAssessmentTypeLockState(assessmentTypeId, tenantId) {
  const testCount = await Test.count({ where: { assessment_type_id: assessmentTypeId, tenant_id: tenantId } });
  return { inUse: testCount > 0 };
}

async function assessmentTypesPage(req, res) {
  try {
    const typesRaw = await AssessmentType.findAll({
      where: { tenant_id: req.user.tenant_id },
      include: [{ model: MasterAssessmentType, attributes: ['category_name', 'category_code', 'allows_sequence'] }],
      order: [[MasterAssessmentType, 'display_order', 'ASC'], ['name', 'ASC']]
    });
    const masterTypes = await MasterAssessmentType.findAll({
      where: { is_active: true },
      order: [['display_order', 'ASC'], ['category_name', 'ASC']],
      attributes: ['id', 'category_name', 'category_code', 'allows_sequence']
    });

    const assessmentTypes = await Promise.all(typesRaw.map(async (t) => {
      const { inUse } = await getAssessmentTypeLockState(t.id, req.user.tenant_id);
      const json = t.toJSON();
      json.inUse = inUse;
      return json;
    }));

    res.render('admin/assessment-types', {
      title: 'Assessment Types',
      assessmentTypes,
      masterTypes,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Load Assessment Types Error:', err);
    res.redirect('/admin/dashboard?error=Unable to load assessment types');
  }
}

async function createAssessmentType(req, res) {
  try {
    const { master_assessment_type_id, sequence_number } = req.body;
    if (!master_assessment_type_id) {
      return res.redirect('/admin/assessment-types?error=Category is required');
    }

    const masterType = await MasterAssessmentType.findOne({ where: { id: master_assessment_type_id, is_active: true } });
    if (!masterType) return res.redirect('/admin/assessment-types?error=Invalid or inactive Master Category');

    let finalName = masterType.category_name;
    let finalSequence = null;
    if (masterType.allows_sequence) {
      if (!sequence_number) return res.redirect('/admin/assessment-types?error=Sequence number is required for this category');
      finalSequence = parseInt(sequence_number, 10);
      finalName = `${masterType.category_name} ${finalSequence}`;
    }

    const existing = await AssessmentType.findOne({ where: { name: finalName, tenant_id: req.user.tenant_id } });
    if (existing) return res.redirect('/admin/assessment-types?error=Assessment Type already exists');

    const newType = await AssessmentType.create({
      name: finalName,
      master_assessment_type_id: parseInt(master_assessment_type_id, 10),
      tenant_id: req.user.tenant_id
    });

    auditLogger.log({ req, tenantId: req.user.tenant_id, userId: req.user.id, role: req.user.role, action: 'Assessment Type Created', entityType: 'AssessmentType', entityId: newType.id, details: { name: newType.name } });
    return res.redirect('/admin/assessment-types?success=Assessment Type created successfully');
  } catch (err) {
    logger.error('Create Assessment Type Error:', err);
    return res.redirect('/admin/assessment-types?error=Unable to create assessment type');
  }
}

async function updateAssessmentType(req, res) {
  try {
    const { master_assessment_type_id, sequence_number } = req.body;
    const type = await AssessmentType.findOne({ where: { id: req.params.id, tenant_id: req.user.tenant_id } });
    if (!type) return res.redirect('/admin/assessment-types?error=Assessment Type not found');

    const masterType = await MasterAssessmentType.findOne({ where: { id: master_assessment_type_id } });
    if (!masterType) return res.redirect('/admin/assessment-types?error=Invalid Master Category');
    if (!masterType.is_active && masterType.id !== type.master_assessment_type_id) return res.redirect('/admin/assessment-types?error=Cannot select an inactive Master Category');

    let finalName = masterType.category_name;
    let finalSequence = null;
    if (masterType.allows_sequence) {
      if (!sequence_number) return res.redirect('/admin/assessment-types?error=Sequence number is required for this category');
      finalSequence = parseInt(sequence_number, 10);
      finalName = `${masterType.category_name} ${finalSequence}`;
    }

    if (finalName !== type.name) {
      const existing = await AssessmentType.findOne({ where: { name: finalName, tenant_id: req.user.tenant_id } });
      if (existing) return res.redirect('/admin/assessment-types?error=Assessment Type already exists');
    }

    await type.update({ name: finalName, master_assessment_type_id: parseInt(master_assessment_type_id, 10) });
    auditLogger.log({ req, tenantId: req.user.tenant_id, userId: req.user.id, role: req.user.role, action: 'Assessment Type Updated', entityType: 'AssessmentType', entityId: type.id, details: { name: type.name } });
    return res.redirect('/admin/assessment-types?success=Assessment Type updated successfully');
  } catch (err) { return res.redirect('/admin/assessment-types?error=Unable to update assessment type'); }
}

async function toggleAssessmentType(req, res) {
  try {
    const type = await AssessmentType.findOne({ where: { id: req.params.id, tenant_id: req.user.tenant_id } });
    if (!type) return res.redirect('/admin/assessment-types?error=Assessment Type not found');
    await type.update({ is_active: !type.is_active });
    return res.redirect(`/admin/assessment-types?success=Assessment Type ${type.is_active ? 'enabled' : 'disabled'} successfully`);
  } catch (err) { return res.redirect('/admin/assessment-types?error=Unable to toggle status'); }
}

async function deleteAssessmentType(req, res) {
  try {
    const type = await AssessmentType.findOne({ where: { id: req.params.id, tenant_id: req.user.tenant_id } });
    if (!type) return res.redirect('/admin/assessment-types?error=Assessment Type not found');
    const { inUse } = await getAssessmentTypeLockState(type.id, req.user.tenant_id);
    if (inUse) return res.redirect('/admin/assessment-types?error=Cannot delete: Assessment type is currently mapped to existing tests');
    await type.destroy();
    return res.redirect('/admin/assessment-types?success=Assessment Type deleted successfully');
  } catch (err) { return res.redirect('/admin/assessment-types?error=Unable to delete assessment type'); }
}

async function studentsPage(req, res) {
  const roleFilter = req.query.role;
  const searchQuery = req.query.search ? req.query.search.trim() : '';

  const where = roleFilter && ['student', 'teacher'].includes(roleFilter)
    ? { role: roleFilter, tenant_id: req.user.tenant_id }
    : { role: { [Op.in]: ['student', 'teacher'] }, tenant_id: req.user.tenant_id };

  if (searchQuery) {
    where[Op.or] = [
      { name: { [Op.like]: `%${searchQuery}%` } },
      { username: { [Op.like]: `%${searchQuery}%` } },
      { roll_number: { [Op.like]: `%${searchQuery}%` } },
      { apaar_id: { [Op.like]: `%${searchQuery}%` } },
      { admission_no: { [Op.like]: `%${searchQuery}%` } },
      { father_name: { [Op.like]: `%${searchQuery}%` } },
      { guardian_phone: { [Op.like]: `%${searchQuery}%` } },
      { email: { [Op.like]: `%${searchQuery}%` } },
      { '$Class.class_name$': { [Op.like]: `%${searchQuery}%` } }
    ];
  }

  const [students, classes, subjects, erpModules, erpAccesses, promotionHistories, attendanceEntries, examResults, certIssues] = await Promise.all([
    User.findAll({
      where,
      include: [{ model: Class }],
      order: [['name', 'ASC']]
    }),
    getClasses(req.user.tenant_id, { includeInactive: true }),
    SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] }),
    ERPModule.findAll({ where: { is_active: true }, order: [['display_name', 'ASC']] }),
    UserERPAccess.findAll({
      where: { tenant_id: req.user.tenant_id },
      include: [{ model: ERPModule, attributes: ['module_key'] }]
    }),
    StudentClass.findAll({ attributes: ['user_id'], group: ['user_id'] }),
    AttendanceEntry.findAll({ attributes: ['student_id'], group: ['student_id'] }),
    Result.findAll({ attributes: ['user_id'], group: ['user_id'] }),
    CertificateIssues.findAll({ attributes: ['student_id'], group: ['student_id'] })
  ]);

  // Map ERP module access to each user, including per-module permission arrays
  const userAccessMap = new Map(); // user_id (number) -> { modules: string[], permissions: Record<module_key, string[]> }
  erpAccesses.forEach(access => {
    if (access.ERPModule) {
      const uid = Number(access.user_id);
      if (!userAccessMap.has(uid)) {
        userAccessMap.set(uid, { modules: [], permissions: {} });
      }
      const entry = userAccessMap.get(uid);
      entry.modules.push(access.ERPModule.module_key);
      let perms = access.permissions;
      if (typeof perms === 'string') {
        try { perms = JSON.parse(perms); } catch (e) { perms = []; }
      }
      if (Array.isArray(perms) && perms.length > 0) {
        entry.permissions[access.ERPModule.module_key] = perms;
      }
    }
  });

  const activeStudentIds = new Set([
    ...promotionHistories.map(h => h.user_id),
    ...attendanceEntries.map(a => a.student_id),
    ...examResults.map(r => r.user_id),
    ...certIssues.map(c => c.student_id)
  ]);

  const rawTeachers = await sequelize.query('SELECT id, subject_ids FROM users WHERE role = "teacher" AND tenant_id = :tenantId', { replacements: { tenantId: req.user.tenant_id }, type: sequelize.QueryTypes.SELECT });
  const subMap = new Map(rawTeachers.map(u => [u.id, u.subject_ids]));
  students.forEach(s => {
    if (s.role === 'teacher') {
      s.subject_ids = subMap.get(s.id) || null;
      if (s.dataValues) s.dataValues.subject_ids = s.subject_ids;
    }
    const erpEntry = userAccessMap.get(Number(s.id)) || { modules: [], permissions: {} };
    s.erp_access = erpEntry.modules;
    s.erp_permissions = erpEntry.permissions;
    if (s.dataValues) {
      s.dataValues.erp_access = s.erp_access;
      s.dataValues.erp_permissions = s.erp_permissions;
    }
    s.has_academic_records = activeStudentIds.has(s.id);
    if (s.dataValues) s.dataValues.has_academic_records = s.has_academic_records;
  });

  let nextUsername = 'AO-0000';

  const erpPermissionsConfig = require('../config/erpPermissions');
  res.render('admin/students', {
    title: 'Users',
    students,
    classes,
    subjects,
    erpModules,
    certPermDefs: erpPermissionsConfig.certificates,
    selectedRole: roleFilter || 'all',
    searchQuery,
    nextUsername,
    formatDisplayDate,
    success: req.query.success,
    error: req.query.error
  });
}

async function createStudent(req, res) {
  const transaction = await sequelize.transaction();

  try {
    const {
      name, class_id, roll_number, password, role, username, subject_ids, email,
      admission_no, apaar_id, admission_date, dob, gender, blood_group, father_name,
      mother_name, guardian_phone, emergency_contact, student_photo_url, address,
      erp_access, erp_permissions: rawErpPermissions
    } = req.body;
    const userRole = role === 'teacher' ? 'teacher' : 'student';
    const isStudent = userRole === 'student';

    if (!name || !password) {
      await transaction.rollback();
      return res.redirect('/admin/students?error=Name and password are required.');
    }

    if (!username) {
      await transaction.rollback();
      return res.redirect('/admin/students?error=Login ID (Username / Admission Number) is required.');
    }

    if (isStudent && (!class_id || !roll_number)) {
      await transaction.rollback();
      return res.redirect('/admin/students?error=Class and Roll Number are required for students.');
    }

    const limitCheck = await checkPlanLimit(req.user.tenant_id, userRole, transaction);
    if (!limitCheck.allowed) {
      await transaction.rollback();
      return res.redirect(`/admin/students?error=${encodeURIComponent(limitCheck.message)}`);
    }

    const existingByUsername = await User.findOne({ where: { username: username.trim(), tenant_id: req.user.tenant_id }, transaction });
    if (existingByUsername) {
      await transaction.rollback();
      return res.redirect('/admin/students?error=A user with this Login ID already exists.');
    }

    if (isStudent && admission_no && admission_no.trim()) {
      const existingByAdmissionNo = await User.findOne({ where: { admission_no: admission_no.trim(), tenant_id: req.user.tenant_id }, transaction });
      if (existingByAdmissionNo) {
        await transaction.rollback();
        return res.redirect('/admin/students?error=A user with this Admission No. already exists.');
      }
    }

    if (isStudent) {
      // Security: Validate that the requested class belongs to the current tenant
      const validClass = await Class.findOne({ where: { id: class_id, tenant_id: req.user.tenant_id }, transaction });
      if (!validClass) {
        await transaction.rollback();
        return res.redirect('/admin/students?error=Invalid or unauthorized class selected.');
      }

      const existingUser = await User.findOne({
        where: { roll_number: roll_number.trim(), class_id: parseInt(class_id, 10), role: 'student', tenant_id: req.user.tenant_id },
        transaction
      });
      if (existingUser) {
        await transaction.rollback();
        return res.redirect('/admin/students?error=A student with this roll number already exists in the selected class.');
      }
    }

    const pwdError = validatePassword(password);
    if (pwdError) {
      await transaction.rollback();
      return res.redirect(`/admin/students?error=${encodeURIComponent(pwdError)}`);
    }

    const password_hash = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: name.trim(),
      username: username.trim(),
      roll_number: isStudent ? roll_number.trim() : null,
      password_hash,
      role: userRole,
      tenant_id: req.user.tenant_id,
      ...(isStudent ? { class_id: parseInt(class_id, 10) } : {}),
      email: email && email.trim() ? email.trim() : null,
      admission_no: isStudent && admission_no ? admission_no.trim() : null,
      apaar_id: isStudent && apaar_id ? apaar_id.trim() : null,
      admission_date: isStudent && admission_date ? admission_date : null,
      dob: isStudent && dob ? dob : null,
      gender: isStudent && gender ? gender : null,
      blood_group: isStudent && blood_group ? blood_group : null,
      father_name: isStudent && father_name ? father_name.trim() : null,
      mother_name: isStudent && mother_name ? mother_name.trim() : null,
      guardian_phone: isStudent && guardian_phone ? guardian_phone.trim() : null,
      emergency_contact: isStudent && emergency_contact ? emergency_contact.trim() : null,
      student_photo_url: isStudent && student_photo_url ? student_photo_url : null,
      address: isStudent && address ? address.trim() : null
    }, { transaction });

    if (userRole === 'teacher' && subject_ids) {
      // Security: Validate that all assigned subjects belong to the current tenant
      const sIdsArray = Array.isArray(subject_ids) ? subject_ids : [subject_ids];
      const validSubjects = await SubjectMaster.count({ where: { id: { [Op.in]: sIdsArray }, tenant_id: req.user.tenant_id }, transaction });
      if (validSubjects !== sIdsArray.length) {
          await transaction.rollback();
          return res.redirect('/admin/students?error=One or more selected subjects are invalid or unauthorized.');
      }

      const sIds = Array.isArray(subject_ids) ? subject_ids.join(',') : subject_ids;
      await sequelize.query('UPDATE users SET subject_ids = :sIds WHERE id = :id', {
        replacements: { sIds, id: user.id },
        transaction
      });
    }

    // ERP Access: only for non-admin roles; teachers may receive module + permission assignments
    if (userRole !== 'admin' && userRole !== 'super_admin' && erp_access) {
      const selectedModuleIds = Array.isArray(erp_access) ? erp_access : [erp_access];
      const erpPermissions = rawErpPermissions && typeof rawErpPermissions === 'object' ? rawErpPermissions : {};
      const normalisePerms = (val) => !val ? [] : (Array.isArray(val) ? val : [val]);

      if (selectedModuleIds.length > 0) {
        const activeModules = await ERPModule.findAll({
          where: { id: { [Op.in]: selectedModuleIds }, is_active: true },
          transaction
        });

        if (activeModules.length > 0) {
          const accessRecords = activeModules.map(mod => ({
            tenant_id: req.user.tenant_id,
            user_id: user.id,
            module_id: mod.id,
            granted_by: req.user.id,
            permissions: normalisePerms(erpPermissions[mod.module_key])
          }));

          await UserERPAccess.bulkCreate(accessRecords, { transaction });
        }
      }
    }

    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: userRole === 'teacher' ? 'Teacher Created' : 'Student Created',
      entityType: 'User',
      entityId: user.id,
      details: { username: username.trim(), name: name.trim() }
    });
    
    return res.redirect('/admin/students?success=User created successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Create user failed', err, { name, class_id, roll_number });
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.redirect('/admin/students?error=Roll number already exists for the selected class');
    }
    return res.redirect('/admin/students?error=Unable to create user. Please check the form values');
  }
}

async function deleteStudent(req, res) {
  const userId = parseInt(req.params.id, 10);
  if (isNaN(userId)) return res.redirect('/admin/students?error=Invalid user ID');

  const transaction = await sequelize.transaction();
  try {
    const user = await User.findOne({
      where: { id: userId, role: { [Op.in]: ['student', 'teacher'] }, tenant_id: req.user.tenant_id },
      transaction
    });

    if (!user) {
      await transaction.rollback();
      return res.redirect('/admin/students?error=User not found');
    }

    if (user.role === 'student') {
      await Result.destroy({ where: { user_id: user.id }, transaction });
      await StudentClass.destroy({ where: { user_id: user.id }, transaction });
    }

    await Session.destroy({ where: { user_id: user.id }, transaction });
    await user.destroy({ transaction });

    await transaction.commit();
    logger.info('User deleted', { userId: user.id, role: user.role });
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: user.role === 'teacher' ? 'Teacher Deleted' : 'Student Deleted',
      entityType: 'User',
      entityId: user.id
    });
    
    return res.redirect('/admin/students?success=User deleted permanently');
  } catch (err) {
    await transaction.rollback();
    logger.error('Delete user failed', err, { userId: req.params.id });
    return res.redirect('/admin/students?error=Unable to delete user');
  }
}

function parseCSV(csvText) {
  const rows = [];
  let row = [];
  let inQuotes = false;
  let val = '';
  for (let i = 0; i < csvText.length; i++) {
    const c = csvText[i];
    const nextC = csvText[i + 1];
    if (inQuotes) {
      if (c === '"' && nextC === '"') {
        val += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        val += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(val);
        val = '';
      } else if (c === '\r' || c === '\n') {
        row.push(val);
        val = '';
        if (row.some(x => x)) rows.push(row);
        row = [];
        if (c === '\r' && nextC === '\n') i++;
      } else {
        val += c;
      }
    }
  }
  if (val || row.length > 0) {
    row.push(val);
    if (row.some(x => x)) rows.push(row);
  }
  return rows;
}

function getSchoolAcronym(name) {
  if (!name || typeof name !== 'string') return 'SCH';
  const words = name.trim().split(/[\s_,-]+/);
  if (words.length === 1) {
    return words[0].substring(0, 3).toUpperCase() || 'SCH';
  }
  return words.map(w => w.charAt(0)).join('').toUpperCase().substring(0, 4);
}

async function importStudentsPage(req, res) {
  const tenantName = res.locals.tenantName || 'School';
  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({
    where: { tenant_id: req.user.tenant_id },
    order: [['subject_name', 'ASC']]
  });

  res.render('admin/import-students', {
    title: 'Import Users via CSV',
    currentUser: req.user,
    acronym: getSchoolAcronym(tenantName),
    classes,
    subjects,
    success: req.query.success,
    error: req.query.error
  });
}

async function downloadSampleCsv(req, res) {
  const tenantName = res.locals.tenantName || 'School';
  const acronym = getSchoolAcronym(tenantName);
  const role = req.query.role || 'student';
  
  let sample = "";
  if (role === 'teacher') {
    sample = `name,username,password,subjects,email\nparul sharma,${acronym}-parul.sharma,parul@123,Accountancy,parul.teacher@example.com\nVarsha sharma,${acronym}-varsha.sharma,Varsha@123,Accountancy|Economics,\nVipul,${acronym}-vipul,Vipul@123,,\n`;
    res.setHeader('Content-Disposition', 'attachment; filename="sample_teachers.csv"');
  } else {
    sample = `name,class_name,roll_number,username,password,email,admission_no,apaar_id,admission_date,dob,gender,blood_group,father_name,mother_name,guardian_phone,emergency_contact,address\nparul sharma,Nursery A,1,${acronym}-0001,Shivay@321,parul@example.com,2024-001,,YYYY-MM-DD,YYYY-MM-DD,Male,O+,Ramesh sharma,Sita sharma,9997074411,9997074422,"123, Main Street, New Delhi"\nRahul Kumar,Nursery A,2,${acronym}-0002,Rahul@123,,,,,,,,,,,,\n`;
    res.setHeader('Content-Disposition', 'attachment; filename="sample_students.csv"');
  }
  res.setHeader('Content-Type', 'text/csv');
  res.send(sample);
}

async function validateStudentsCsv(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No CSV file uploaded' });
    }

    const csvText = req.file.buffer.toString('utf8');
    const rows = parseCSV(csvText);

    if (rows.length < 2) {
      return res.status(400).json({ success: false, error: 'CSV file is empty or missing data rows' });
    }

    const totalRows = rows.length - 1;
    if (totalRows > MAX_CSV_IMPORT_ROWS) {
      return res.status(400).json({
        success: false,
        error: `Maximum ${MAX_CSV_IMPORT_ROWS} users are allowed per CSV import. Please split the file into multiple CSV files.`
      });
    }

    const role = req.body.role || 'student';
    const isTeacher = role === 'teacher';

    const headers = rows[0].map(h => h.trim().toLowerCase());
    const requiredHeaders = isTeacher ? ['name', 'username', 'password'] : ['name', 'class_name', 'roll_number', 'username', 'password'];
    
    for (const rh of requiredHeaders) {
      if (!headers.includes(rh)) {
        return res.status(400).json({ success: false, error: `Missing required column: ${rh}` });
      }
    }

    const nameIdx = headers.indexOf('name');
    const usernameIdx = headers.indexOf('username');
    const passwordIdx = headers.indexOf('password');
    const classIdx = isTeacher ? -1 : headers.indexOf('class_name');
    const rollIdx = isTeacher ? -1 : headers.indexOf('roll_number');
    const subjectsIdx = isTeacher ? headers.indexOf('subjects') : -1;
    const emailIdx = headers.indexOf('email');

    const admissionNoIdx = headers.indexOf('admission_no');
    const apaarIdIdx = headers.indexOf('apaar_id');
    const admissionDateIdx = headers.indexOf('admission_date');
    const dobIdx = headers.indexOf('dob');
    const genderIdx = headers.indexOf('gender');
    const bloodGroupIdx = headers.indexOf('blood_group');
    const fatherNameIdx = headers.indexOf('father_name');
    const motherNameIdx = headers.indexOf('mother_name');
    const guardianPhoneIdx = headers.indexOf('guardian_phone');
    const emergencyContactIdx = headers.indexOf('emergency_contact');
    const addressIdx = headers.indexOf('address');

    const tenantId = req.user.tenant_id;
    const existingUsers = await User.findAll({ where: { tenant_id: tenantId }, attributes: ['username', 'roll_number', 'class_id', 'role', 'admission_no'] });
    
    const dbUsernames = new Set(existingUsers.map(u => u.username.toLowerCase()));
    const dbAdmissionNos = new Set(existingUsers.filter(u => u.admission_no).map(u => u.admission_no.toLowerCase()));
    
    const classMap = isTeacher ? new Map() : await getClassNameMap(tenantId);
    const dbClassRolls = new Set();
    if (!isTeacher) {
      existingUsers.forEach(u => {
        if (u.role === 'student' && u.class_id && u.roll_number) {
          dbClassRolls.add(`${u.class_id}_${String(u.roll_number).trim().toLowerCase()}`);
        }
      });
    }

    const subjects = isTeacher ? await SubjectMaster.findAll({ where: { tenant_id: tenantId } }) : [];
    const subjectMap = new Map(subjects.map(s => [s.subject_name.toLowerCase(), s.id]));

    const csvUsernames = new Set();
    const csvClassRolls = new Set();
    const csvAdmissionNos = new Set();

    const validRows = [];
    const errors = [];

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < requiredHeaders.length && !row.some(x => x.trim())) continue;

      const name = (row[nameIdx] || '').trim();
      const username = (row[usernameIdx] || '').trim();
      const password = (row[passwordIdx] || '').trim();

      const rowNum = i + 1;
      let rowErrors = [];

      if (isTeacher) {
        const subjectsStr = subjectsIdx >= 0 ? (row[subjectsIdx] || '').trim() : '';
        let subjectIds = [];
        const email = emailIdx > -1 ? (row[emailIdx] || '').trim() : '';
        
        if (!name) rowErrors.push('Name is required');
        if (!username) rowErrors.push('Username is required');
        if (!password) rowErrors.push('Password is required');
        
        if (subjectsStr) {
          const subjectNames = subjectsStr.split('|').map(s => s.trim()).filter(Boolean);
          for (const sName of subjectNames) {
            const sId = subjectMap.get(sName.toLowerCase());
            if (sId) {
              subjectIds.push(sId);
            } else {
              rowErrors.push(`Subject '${sName}' not found`);
            }
          }
        }
        
        if (username) {
          const unLower = username.toLowerCase();
          if (dbUsernames.has(unLower)) rowErrors.push('Username already exists in system');
          else if (csvUsernames.has(unLower)) rowErrors.push('Duplicate username within CSV');
          else csvUsernames.add(unLower);
        }

        if (email) {
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          if (!emailRegex.test(email)) {
            rowErrors.push('Invalid email format');
          }
        }
        
        if (password) {
          const pwdError = validatePassword(password);
          if (pwdError) rowErrors.push(pwdError);
        }
        
        if (rowErrors.length > 0) {
          errors.push({ row: rowNum, errors: rowErrors });
        } else {
          validRows.push({ name, username, password, subject_ids: subjectIds.join(','), email });
        }
      } else {
        const className = (row[classIdx] || '').trim();
        const rollNumber = (row[rollIdx] || '').trim();
        const email = emailIdx > -1 ? (row[emailIdx] || '').trim() : '';

        const admissionNo = admissionNoIdx > -1 ? (row[admissionNoIdx] || '').trim() : '';
        const apaarId = apaarIdIdx > -1 ? (row[apaarIdIdx] || '').trim() : '';
        const admissionDate = admissionDateIdx > -1 ? (row[admissionDateIdx] || '').trim() : '';
        const dob = dobIdx > -1 ? (row[dobIdx] || '').trim() : '';
        const gender = genderIdx > -1 ? (row[genderIdx] || '').trim() : '';
        const bloodGroup = bloodGroupIdx > -1 ? (row[bloodGroupIdx] || '').trim() : '';
        const fatherName = fatherNameIdx > -1 ? (row[fatherNameIdx] || '').trim() : '';
        const motherName = motherNameIdx > -1 ? (row[motherNameIdx] || '').trim() : '';
        const guardianPhone = guardianPhoneIdx > -1 ? (row[guardianPhoneIdx] || '').trim() : '';
        const emergencyContact = emergencyContactIdx > -1 ? (row[emergencyContactIdx] || '').trim() : '';
        const address = addressIdx > -1 ? (row[addressIdx] || '').trim() : '';

        if (!name) rowErrors.push('Name is required');
        if (!className) rowErrors.push('Class Name is required');
        if (!rollNumber) rowErrors.push('Roll Number is required');
        if (!username) rowErrors.push('Username is required');
        if (!password) rowErrors.push('Password is required');

        let classId = null;
        if (className) {
          classId = classMap.get(className.toLowerCase());
          if (!classId) rowErrors.push('Class not found');
        }

        if (username) {
          const unLower = username.toLowerCase();
          if (dbUsernames.has(unLower)) rowErrors.push('Username already exists in system');
          else if (csvUsernames.has(unLower)) rowErrors.push('Duplicate username within CSV');
          else csvUsernames.add(unLower);
        }

        if (admissionNo) {
          const anLower = admissionNo.toLowerCase();
          if (dbAdmissionNos.has(anLower)) rowErrors.push('Admission No. already exists in system');
          else if (csvAdmissionNos.has(anLower)) rowErrors.push('Duplicate Admission No. within CSV');
          else csvAdmissionNos.add(anLower);
        }

        if (classId && rollNumber) {
          const rollLower = rollNumber.toLowerCase();
          const crKey = `${classId}_${rollLower}`;
          if (dbClassRolls.has(crKey)) rowErrors.push(`Duplicate roll number ${rollNumber} in class ${className} (already in system)`);
          else if (csvClassRolls.has(crKey)) rowErrors.push(`Duplicate roll number ${rollNumber} in class ${className} within CSV`);
          else csvClassRolls.add(crKey);
        }

        if (email) {
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          if (!emailRegex.test(email)) {
            rowErrors.push('Invalid email format');
          }
        }

        if (admissionDate && isNaN(Date.parse(admissionDate))) {
          rowErrors.push('Invalid admission date format (use YYYY-MM-DD)');
        }

        if (dob && isNaN(Date.parse(dob))) {
          rowErrors.push('Invalid date of birth format (use YYYY-MM-DD)');
        }

        let parsedGender = null;
        if (gender) {
          const gLower = gender.toLowerCase();
          if (['male', 'female', 'other'].includes(gLower)) {
            parsedGender = gLower.charAt(0).toUpperCase() + gLower.slice(1);
          } else {
            rowErrors.push('Invalid gender (must be Male, Female, or Other)');
          }
        }

        let parsedBloodGroup = null;
        if (bloodGroup) {
          const bgUpper = bloodGroup.toUpperCase();
          if (['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(bgUpper)) {
            parsedBloodGroup = bgUpper;
          } else {
            rowErrors.push('Invalid blood group (must be A+, A-, B+, B-, AB+, AB-, O+, or O-)');
          }
        }

        if (password) {
          const pwdError = validatePassword(password);
          if (pwdError) rowErrors.push(pwdError);
        }

        if (rowErrors.length > 0) {
          errors.push({ row: rowNum, errors: rowErrors });
        } else {
          validRows.push({
            name,
            class_id: classId,
            class_name: className,
            roll_number: rollNumber,
            username,
            password,
            email,
            admission_no: admissionNo,
            apaar_id: apaarId || null,
            admission_date: admissionDate || null,
            dob: dob || null,
            gender: parsedGender,
            blood_group: parsedBloodGroup,
            father_name: fatherName,
            mother_name: motherName,
            guardian_phone: guardianPhone,
            emergency_contact: emergencyContact,
            address
          });
        }
      }
    }

    res.json({
      success: true,
      totalProcessed: rows.length - 1,
      validCount: validRows.length,
      invalidCount: errors.length,
      errors: errors.slice(0, 100),
      allErrorsCsv: errors.map(e => `${e.row},"${e.errors.join('; ')}"`).join('\n'),
      validData: errors.length === 0 ? validRows : []
    });

  } catch (err) {
    logger.error('CSV validation error', err);
    res.status(500).json({ success: false, error: 'Internal server error during CSV validation' });
  }
}

async function executeStudentsImport(req, res) {
  try {
    const { students } = req.body;
    const role = req.body.role || 'student';
    const isTeacher = role === 'teacher';

    if (!students || !Array.isArray(students) || students.length === 0) {
      return res.status(400).json({ success: false, error: 'No users provided for import' });
    }

    if (students.length > MAX_CSV_IMPORT_ROWS) {
      return res.status(400).json({
        success: false,
        error: `Maximum ${MAX_CSV_IMPORT_ROWS} users are allowed per CSV import. Please split the file into multiple CSV files.`
      });
    }

    const tenantId = req.user.tenant_id;

    logger.info('Starting CSV import pre-processing (hashing passwords)...', { count: students.length });
    
    // Pre-process and hash passwords BEFORE opening the database transaction
    // We use Promise.all in batches to utilize all libuv threads (typically 4) for faster hashing
    const preProcessedStudents = [];
    const BATCH_SIZE = 10;
    
    for (let i = 0; i < students.length; i += BATCH_SIZE) {
      const batch = students.slice(i, i + BATCH_SIZE);
      await Promise.all(batch.map(async (student) => {
        student.password_hash = await bcrypt.hash(student.password, 12);
      }));
      preProcessedStudents.push(...batch);
    }
    
    logger.info('Pre-processing complete. Acquiring database connection for transaction...');
    
    const transaction = await sequelize.transaction();
    try {

    const subscription = await TenantSubscription.findOne({
      where: { tenant_id: tenantId },
      order: [['created_at', 'DESC']],
      include: [Plan],
      transaction
    });
    
    if (!subscription || !subscription.Plan) {
      await transaction.rollback();
      return res.status(400).json({ success: false, error: 'No subscription found.' });
    }

    const lifecycle = getSubscriptionLifecycle(subscription);
    if (lifecycle !== 'ACTIVE' && lifecycle !== 'GRACE_PERIOD') {
      await transaction.rollback();
      return res.status(400).json({ success: false, error: 'Your subscription has expired. Please renew to import users.' });
    }

    const currentCount = await User.count({ where: { tenant_id: tenantId, role, is_active: true }, transaction });
    const limit = isTeacher ? subscription.Plan.teacher_limit : subscription.Plan.student_limit;
    
    if (currentCount + students.length > limit) {
      await transaction.rollback();
      return res.status(400).json({ success: false, error: `${isTeacher ? 'Teacher' : 'Student'} limit reached. Adding ${students.length} users exceeds your limit of ${limit}.` });
    }

    const existingUsers = await User.findAll({ where: { tenant_id: tenantId }, attributes: ['username', 'roll_number', 'class_id', 'role', 'admission_no'], transaction });
    const dbUsernames = new Set(existingUsers.map(u => u.username.toLowerCase()));
    const dbAdmissionNos = new Set(existingUsers.filter(u => u.admission_no).map(u => u.admission_no.toLowerCase()));
    const dbClassRolls = new Set();
    if (!isTeacher) {
      existingUsers.forEach(u => {
        if (u.role === 'student' && u.class_id && u.roll_number) {
          dbClassRolls.add(`${u.class_id}_${String(u.roll_number).trim().toLowerCase()}`);
        }
      });
    }

    const toInsert = [];
    for (const student of preProcessedStudents) {
      if (dbUsernames.has(student.username.toLowerCase())) {
        await transaction.rollback();
        return res.status(400).json({ success: false, error: `Username ${student.username} already exists in the system.` });
      }
      
      if (student.admission_no) {
        if (dbAdmissionNos.has(student.admission_no.toLowerCase())) {
          await transaction.rollback();
          return res.status(400).json({ success: false, error: `Admission No. ${student.admission_no} already exists in the system.` });
        }
      }
      
      if (!isTeacher) {
        const crKey = `${student.class_id}_${String(student.roll_number).trim().toLowerCase()}`;
        if (dbClassRolls.has(crKey)) {
          await transaction.rollback();
          return res.status(400).json({ success: false, error: `Duplicate roll number ${student.roll_number} for class ID ${student.class_id}.` });
        }
      }
      
      
      const payload = {
        name: student.name,
        username: student.username,
        password_hash: student.password_hash,
        role,
        tenant_id: tenantId,
        is_active: true,
        email: student.email || null
      };

      if (!isTeacher) {
        payload.roll_number = student.roll_number;
        payload.class_id = student.class_id;
        payload.admission_no = student.admission_no || null;
        payload.apaar_id = student.apaar_id || null;
        payload.admission_date = student.admission_date || null;
        payload.dob = student.dob || null;
        payload.gender = student.gender || null;
        payload.blood_group = student.blood_group || null;
        payload.father_name = student.father_name || null;
        payload.mother_name = student.mother_name || null;
        payload.guardian_phone = student.guardian_phone || null;
        payload.emergency_contact = student.emergency_contact || null;
        payload.address = student.address || null;
      }
      
      toInsert.push(payload);
    }

    logger.info('Executing bulk insert...', { count: toInsert.length });
    await User.bulkCreate(toInsert, { transaction });
    
    if (isTeacher) {
      const insertedUsers = await User.findAll({ where: { tenant_id: tenantId, username: toInsert.map(u => u.username) }, transaction });
      const insertedMap = new Map(insertedUsers.map(u => [u.username, u.id]));
      for (const u of preProcessedStudents) {
        if (u.subject_ids) {
          const uid = insertedMap.get(u.username);
          if (uid) {
            await sequelize.query('UPDATE users SET subject_ids = :sIds WHERE id = :id', {
              replacements: { sIds: u.subject_ids, id: uid },
              transaction
            });
          }
        }
      }
    }

    logger.info('Committing transaction...');
    await transaction.commit();
    logger.info('Transaction committed and connection released.');

    auditLogger.log({
      req,
      tenantId,
      userId: req.user.id,
      role: req.user.role,
      action: isTeacher ? 'Teachers CSV Imported' : 'Students CSV Imported',
      entityType: 'User',
      entityId: null,
      details: { count: toInsert.length, role }
    });

    return res.json({ success: true, message: `Successfully imported ${toInsert.length} ${isTeacher ? 'teachers' : 'students'}.` });

  } catch (err) {
    await transaction.rollback();
    logger.error('Execute CSV import transaction failed, rolling back...', err);
    return res.status(500).json({ success: false, error: 'Internal server error during import' });
  }
  } catch (err) {
    logger.error('Execute CSV import pre-processing failed', err);
    return res.status(500).json({ success: false, error: 'Internal server error during import execution' });
  }
}

async function newTestPage(req, res) {
  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  if (!currentSession) {
    return res.redirect('/admin/dashboard?error=Setup Required: Please create an Academic Session before continuing.');
  }

  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });
  
  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

  res.render('admin/create-test', {
    title: 'Create Test',
    currentSession,
    classes,
    subjects,
    assessmentTypes,
    success: req.query.success,
    error: req.query.error
  });
}

async function createTest(req, res) {
  const transaction = await sequelize.transaction();

  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id, transaction);
  if (!currentSession) {
    await transaction.rollback();
    return res.redirect('/admin/dashboard?error=Setup Required: Please create an Academic Session before continuing.');
  }

  try {
    const { title, subject_id, duration, start_time, end_time, tz_offset } = req.body;

    const questions = normalizeQuestions(req.body.questions);

    const offsetMinutes = Number.isFinite(Number(tz_offset)) ? parseInt(tz_offset, 10) : null;
    
    const class_ids = req.body.class_ids ? (Array.isArray(req.body.class_ids) ? req.body.class_ids : [req.body.class_ids]) : (req.body.class_id ? (Array.isArray(req.body.class_id) ? req.body.class_id : [req.body.class_id]) : []);
    const class_id = class_ids.length > 0 ? class_ids[0] : null;
    
    const assessment_type_id = req.body.assessment_type_id;

    if (!title || !subject_id || !duration || !class_id || !start_time || !end_time || !assessment_type_id || questions.length === 0) {
      await transaction.rollback();
      return res.redirect('/admin/tests/new?error=Test details, assessment type, at least one class, and at least one question are required');
    }

    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction });
    if (!subject) {
      await transaction.rollback();
      return res.redirect('/admin/tests/new?error=Please select a valid subject');
    }

    if (class_ids.length > 0) {
      // Security: Validate that all assigned classes belong to the current tenant
      const validClasses = await Class.count({ where: { id: { [Op.in]: class_ids }, tenant_id: req.user.tenant_id }, transaction });
      if (validClasses !== class_ids.length) {
        await transaction.rollback();
        return res.redirect('/admin/tests/new?error=One or more selected classes are invalid or unauthorized');
      }
    }

    const test = await Test.create({
      title: title.trim(),
      teacher_id: req.user.id,
      subject_id: subject.id,
      subject: subject.subject_name,
      type: 'online_test',
      duration: parseInt(duration, 10),
      class_id: parseInt(class_id, 10),
      assessment_type_id: parseInt(assessment_type_id, 10),
      start_time: parseDateTimeLocal(start_time, offsetMinutes),
      end_time: parseDateTimeLocal(end_time, offsetMinutes),
      session_id: currentSession.id,
      tenant_id: req.user.tenant_id
    }, { transaction });

    const incomingQuestionIds = questions.map(q => q.question_id || q.id).filter(id => id !== null);
    
    if (incomingQuestionIds.length > 0) {
      const validQuestionsCount = await Question.count({ where: { id: { [Op.in]: incomingQuestionIds }, tenant_id: req.user.tenant_id }, transaction });
      if (validQuestionsCount !== incomingQuestionIds.length) {
        await transaction.rollback();
        return res.redirect('/admin/tests/new?error=One or more selected questions are invalid or unauthorized');
      }
    }

    let lockedQids = new Set();
    if (incomingQuestionIds.length > 0) {
      const lockedQuestionsRaw = await sequelize.query(
        `SELECT DISTINCT tq.question_id
         FROM test_questions tq
         JOIN results r ON r.test_id = tq.test_id
         JOIN tests t ON t.id = r.test_id
         WHERE tq.question_id IN (:qids) AND t.type IN ('online_test', 'class_test') AND t.tenant_id = :tenantId`,
        {
          replacements: { qids: incomingQuestionIds, tenantId: req.user.tenant_id },
          type: sequelize.QueryTypes.SELECT,
          transaction
        }
      );
      lockedQids = new Set(lockedQuestionsRaw.map(r => r.question_id));
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const existingQuestionId = q.question_id || q.id;

      const { id, question_id, ...safeQuestionData } = q;
      const questionPayload = {
        ...safeQuestionData,
        image_url: q.image_url ?? null,
        option_a_image_url: q.option_a_image_url ?? null,
        option_b_image_url: q.option_b_image_url ?? null,
        option_c_image_url: q.option_c_image_url ?? null,
        option_d_image_url: q.option_d_image_url ?? null,
        subject_id: subject.id,
        teacher_id: req.user.id,
        tenant_id: req.user.tenant_id
      };

      if (!existingQuestionId) {
        const newQ = await Question.create(questionPayload, { transaction });
        q.id = newQ.id;
      } else {
        q.id = existingQuestionId;
        if (!lockedQids.has(q.id)) {
          const existingQuestion = await Question.findOne({ where: { id: existingQuestionId, tenant_id: req.user.tenant_id }, transaction });
          if (existingQuestion) {
            await existingQuestion.update(questionPayload, { transaction });
          }
        }
      }
    }

    const questionMappings = questions.map((q, index) => ({
      test_id: test.id,
      question_id: q.id,
      sort_order: index
    }));

    await TestQuestion.bulkCreate(questionMappings, { transaction });
    
    if (class_ids.length > 0) {
      const testClassesData = class_ids.map(cid => ({
        test_id: test.id,
        class_id: parseInt(cid, 10)
      }));
      await TestClass.bulkCreate(testClassesData, { transaction });
    }

    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Test Created',
      entityType: 'Test',
      entityId: test.id,
      details: { title: test.title, type: test.type }
    });
    
    return res.redirect('/admin/tests?success=Test created successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Admin create test failed', err);
    return res.redirect('/admin/tests/new?error=Unable to create test');
  }
}

async function testsPage(req, res) {
  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  const sessionFilter = currentSession ? { session_id: currentSession.id } : {};

  const andConditions = [];
  if (req.query.month) {
    andConditions.push(sequelize.where(sequelize.fn('MONTH', sequelize.col('Test.start_time')), req.query.month));
  }
  if (req.query.class_id) {
    const classId = parseInt(req.query.class_id, 10);
    const testClasses = await TestClass.findAll({ where: { class_id: classId }, attributes: ['test_id'] });
    const assignedTestIds = testClasses.map(tc => tc.test_id);
    andConditions.push({
      [Op.or]: [
        { class_id: classId },
        { id: { [Op.in]: assignedTestIds.length > 0 ? assignedTestIds : [-1] } }
      ]
    });
  }

  const whereClause = { type: 'online_test', tenant_id: req.user.tenant_id, ...sessionFilter };
  if (req.query.subject_id) whereClause.subject_id = req.query.subject_id;
  if (req.query.assessment_type_id) whereClause.assessment_type_id = req.query.assessment_type_id;

  if (andConditions.length > 0) {
    whereClause[Op.and] = andConditions;
  }

  const tests = await Test.scope('examOnly').findAll({
    where: whereClause,
    include: [
      { model: Class, attributes: ['id', 'class_name'] },
      { model: AssessmentType, attributes: ['name'] }
    ],
    order: [['created_at', 'DESC']]
  });

  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });
  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

  // OPTIMIZATION: Replaced N+1 query with two single grouped queries
  const testIds = tests.map(t => t.id);
  let testsWithAttempts = tests.map(t => ({ ...t.toJSON(), attemptCount: 0, questionCount: 0, Questions: { length: 0 } }));

  if (testIds.length > 0) {
    const attemptCounts = await Result.scope('examOnly').findAll({
      where: { test_id: { [Op.in]: testIds } },
      group: ['Result.test_id'],
      attributes: ['test_id', [sequelize.fn('COUNT', sequelize.col('Result.id')), 'count']]
    });
    const questionCounts = await TestQuestion.findAll({ where: { test_id: { [Op.in]: testIds } }, group: ['test_id'], attributes: ['test_id', [sequelize.fn('COUNT', sequelize.col('id')), 'count']] });

    const attemptMap = new Map(attemptCounts.map(item => [item.getDataValue('test_id'), item.getDataValue('count')]));
    const questionMap = new Map(questionCounts.map(item => [item.getDataValue('test_id'), item.getDataValue('count')]));

    testsWithAttempts = tests.map(test => {
      const attemptCount = attemptMap.get(test.id) || 0;
      const questionCount = questionMap.get(test.id) || 0;
      return { ...test.toJSON(), attemptCount, questionCount, Questions: { length: questionCount } };
    });
  }

  // Sort: Editable tests first (0 attempts), then Locked tests (>0 attempts)
  const sortedTests = [...testsWithAttempts.filter(t => t.attemptCount === 0), ...testsWithAttempts.filter(t => t.attemptCount > 0)];

  res.render('admin/tests', {
    title: 'Online Test Records',
    tests: sortedTests,
    classes,
    subjects,
    assessmentTypes,
    filters: req.query,
    success: req.query.success,
    error: req.query.error
  });
}

async function publishTest(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/admin/tests?error=Invalid test ID');

  try {
    const test = await Test.scope('examOnly').findOne({ where: { id: testId, tenant_id: req.user.tenant_id } });
    if (!test || !['online_test', 'class_test'].includes(test.type)) {
      return res.redirect('/admin/tests?error=Test not found');
    }
    const redirectUrl = test.type === 'class_test' ? '/admin/class-tests' : '/admin/tests';

    if (test.type === 'online_test') {
      const attemptCount = await Result.scope('examOnly').count({ where: { test_id: test.id } });
      if (attemptCount > 0) {
        return res.redirect(`${redirectUrl}?error=Cannot change publish status after the test is locked`);
      }
    }

    const nextPublished = !test.is_published;
    await test.update({ is_published: nextPublished });
    return res.redirect(`${redirectUrl}?success=${test.type === 'class_test' ? 'Class test' : 'Test'} ${nextPublished ? 'published' : 'unpublished'} successfully`);
  } catch (err) {
    logger.error('Admin publish test failed', err, { testId });
    return res.redirect('/admin/tests?error=Unable to publish test');
  }
}

async function classTestRecordsPage(req, res) {
  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });

  const students = await User.findAll({
    where: { role: 'student', tenant_id: req.user.tenant_id, is_active: true },
    attributes: ['id', 'name', 'roll_number', 'class_id'],
    include: [{ model: Class, attributes: ['id', 'class_name'] }]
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

  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  const sessionFilter = currentSession ? { session_id: currentSession.id } : {};

  const andConditions = [];
  if (req.query.month) {
    andConditions.push(sequelize.where(sequelize.fn('MONTH', sequelize.col('Test.start_time')), req.query.month));
  }
  if (req.query.class_id) {
    const classId = parseInt(req.query.class_id, 10);
    const testClasses = await TestClass.findAll({ where: { class_id: classId }, attributes: ['test_id'] });
    const assignedTestIds = testClasses.map(tc => tc.test_id);
    andConditions.push({
      [Op.or]: [
        { class_id: classId },
        { id: { [Op.in]: assignedTestIds.length > 0 ? assignedTestIds : [-1] } }
      ]
    });
  }

  const whereClause = { type: 'class_test', tenant_id: req.user.tenant_id, ...sessionFilter };
  if (req.query.subject_id) whereClause.subject_id = req.query.subject_id;
  if (req.query.assessment_type_id) whereClause.assessment_type_id = req.query.assessment_type_id;

  if (andConditions.length > 0) {
    whereClause[Op.and] = andConditions;
  }

  // Fetch filtered class tests
  const classTests = await Test.scope('examOnly').findAll({
    where: whereClause,
    include: [{ model: Class, attributes: ['id', 'class_name'] }, { model: AssessmentType, attributes: ['name'] }],
    order: [['created_at', 'DESC']]
  });

  const classTestIds = classTests.map(t => t.id);
  const attemptMap = new Map();
  if (classTestIds.length > 0) {
    const attemptCounts = await Result.scope('examOnly').findAll({
      where: { test_id: { [Op.in]: classTestIds } },
      group: ['Result.test_id'],
      attributes: ['test_id', [sequelize.fn('COUNT', sequelize.col('Result.id')), 'count']]
    });
    attemptCounts.forEach(item => attemptMap.set(item.getDataValue('test_id'), parseInt(item.getDataValue('count'), 10)));
  }

  const classTestsWithAttempts = classTests.map((test) => {
    return { ...test.toJSON(), attemptCount: attemptMap.get(test.id) || 0 };
  });

  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

  res.render('admin/class-test-records', {
    title: 'Class Test Records',
    classes,
    subjects,
    students,
    classTests: classTestsWithAttempts,
    assessmentTypes,
    filters: req.query,
    success: req.query.success,
    error: req.query.error
  });
}

async function createClassTestRecord(req, res) {
  const transaction = await sequelize.transaction();

  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id, transaction);
  if (!currentSession) {
    await transaction.rollback();
    return res.redirect('/admin/class-tests?error=Setup Required: Please create an Academic Session before continuing.');
  }

  try {
    const { title, subject_id, class_id, assessment_type_id, student_records, total_questions, warnings, test_date } = req.body;
    const parsedTotal = parseInt(total_questions, 10);
    const parsedWarnings = warnings || '0'; 

    if (!title || !subject_id || !class_id || !assessment_type_id || !student_records || Number.isNaN(parsedTotal) || !test_date) {
      await transaction.rollback();
      return res.redirect('/admin/class-tests?error=All fields are required');
    }

    const records = Array.isArray(student_records) ? student_records : Object.values(student_records || {});
    if (records.length === 0) {
      await transaction.rollback();
      return res.redirect('/admin/class-tests?error=At least one student record is required');
    }

    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction });
    const testClass = await Class.findOne({ where: { id: class_id, tenant_id: req.user.tenant_id }, transaction });

    if (!subject || !testClass) {
      await transaction.rollback();
      return res.redirect('/admin/class-tests?error=Please select a valid class and subject');
    }

    const testDate = new Date(test_date);
    const test = await Test.create({
      title: title.trim(),
      teacher_id: req.user.id,
      subject_id: subject.id,
      subject: subject.subject_name,
      type: 'class_test',
      duration: 1,
      assessment_type_id: parseInt(assessment_type_id, 10),
      class_id: testClass.id,
      start_time: testDate,
      end_time: testDate,
      session_id: currentSession.id,
      is_published: false,
      tenant_id: req.user.tenant_id
    }, { transaction });

    for (const record of records) {
      const studentId = record.student_id;
      const score = parseInt(record.score, 10);

      if (!studentId || Number.isNaN(score)) {
        await transaction.rollback();
        return res.redirect('/admin/class-tests?error=Invalid student data provided');
      }

      const student = await User.findOne({ where: { id: studentId, role: 'student', tenant_id: req.user.tenant_id }, transaction });
      if (!student || student.class_id !== testClass.id) {
        await transaction.rollback();
        return res.redirect('/admin/class-tests?error=One or more selected students do not belong to the chosen class or are invalid');
      }

      await Result.create({
        user_id: student.id,
        test_id: test.id,
        score: score,
        total_questions: parsedTotal,
        status: 'submitted',
        warnings: parsedWarnings,
        start_time: testDate,
        end_time: testDate,
        answers_json: {},
        question_order_json: [],
        historical_roll_number: student.roll_number,
        historical_class_name: testClass.class_name,
        historical_session_name: currentSession ? currentSession.session_name : null,
        tenant_id: req.user.tenant_id
      }, { transaction });
    }

    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Test Created',
      entityType: 'Test',
      entityId: test.id,
      details: { title: test.title, type: 'class_test' }
    });
    
    return res.redirect('/admin/class-tests?success=Class test records saved successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Create class test record failed', err);
    return res.redirect('/admin/class-tests?error=Unable to save class test records');
  }
}

async function editClassTestPage(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/admin/class-tests?error=Invalid test ID');
  const test = await Test.scope('examOnly').findOne({ where: { id: testId, tenant_id: req.user.tenant_id }, include: [{ model: AssessmentType, attributes: ['name'] }] });
  if (!test || test.type !== 'class_test') {
    return res.redirect('/admin/class-tests?error=Test not found');
  }

  const existingResults = await Result.findAll({
    where: { test_id: test.id },
    include: [{ model: User, attributes: ['id', 'name', 'roll_number'] }]
  });

  existingResults.sort((a, b) => {
    const aRoll = a.historical_roll_number || (a.User ? a.User.roll_number : '');
    const bRoll = b.historical_roll_number || (b.User ? b.User.roll_number : '');
    const numA = parseInt(aRoll, 10);
    const numB = parseInt(bRoll, 10);
    if (!isNaN(numA) && !isNaN(numB)) {
      if (numA === numB) return String(a.User?.name || '').localeCompare(String(b.User?.name || ''));
      return numA - numB;
    }
    return String(aRoll).localeCompare(String(bRoll));
  });

  // Allow editing tests that might contain currently archived classes/subjects
  const selectedClassIds = [test.class_id];
  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });

  const existingResultUserIds = existingResults.map(r => r.user_id);
  const students = await User.findAll({
    where: { 
      role: 'student', 
      tenant_id: req.user.tenant_id, 
      is_active: true,
      [Op.or]: [
        { class_id: test.class_id },
        { id: { [Op.in]: existingResultUserIds.length > 0 ? existingResultUserIds : [-1] } }
      ]
    },
    attributes: ['id', 'name', 'roll_number', 'class_id']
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
  
  const commonWarnings = existingResults.length > 0 ? existingResults[0].warnings : '0';
  const totalMarks = existingResults.length > 0 ? existingResults[0].total_questions : 100;
  
  let formattedDate = '';
  if (test.start_time) {
    const d = new Date(test.start_time);
    const pad = n => String(n).padStart(2, '0');
    formattedDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

  res.render('admin/edit-class-test', {
    title: 'Edit Class Test Record',
    test,
    existingResults,
    commonWarnings,
    totalMarks,
    formattedDate,
    classes,
    subjects,
    students,
    assessmentTypes,
    success: req.query.success,
    error: req.query.error
  });
}

async function updateClassTestRecord(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/admin/class-tests?error=Invalid test ID');
  const transaction = await sequelize.transaction();
  try {
    const test = await Test.scope('examOnly').findOne({ where: { id: testId, tenant_id: req.user.tenant_id }, transaction });
    if (!test || test.type !== 'class_test') {
      await transaction.rollback();
      return res.redirect('/admin/class-tests?error=Test not found');
    }
    const { title, subject_id, class_id, assessment_type_id, student_records, total_questions, warnings, test_date } = req.body;
    const parsedTotal = parseInt(total_questions, 10);
    const parsedWarnings = warnings || '0';
    if (!title || !subject_id || !class_id || !assessment_type_id || !student_records || Number.isNaN(parsedTotal) || !test_date) {
      await transaction.rollback();
      return res.redirect(`/admin/class-tests/${test.id}/edit?error=All fields are required`);
    }
    const records = Array.isArray(student_records) ? student_records : Object.values(student_records || {});
    if (records.length === 0) {
      await transaction.rollback();
      return res.redirect(`/admin/class-tests/${test.id}/edit?error=At least one student record is required`);
    }
    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction });
    const testClass = await Class.findOne({ where: { id: class_id, tenant_id: req.user.tenant_id }, transaction });
    if (!subject || !testClass) {
      await transaction.rollback();
      return res.redirect(`/admin/class-tests/${test.id}/edit?error=Please select a valid class and subject`);
    }

    const currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id }, transaction });
    const testDate = new Date(test_date);
    await test.update({ title: title.trim(), subject_id: subject.id, subject: subject.subject_name, class_id: testClass.id, assessment_type_id: parseInt(assessment_type_id, 10), start_time: testDate, end_time: testDate }, { transaction });
    
    const submittedStudentIds = records.map(r => r.student_id).filter(Boolean);
    if (submittedStudentIds.length > 0) {
      await Result.destroy({ where: { test_id: test.id, user_id: { [Op.notIn]: submittedStudentIds } }, transaction });
    } else {
      await Result.destroy({ where: { test_id: test.id }, transaction });
    }

    for (const record of records) {
      const studentId = record.student_id;
      const score = parseInt(record.score, 10);
      if (!studentId || Number.isNaN(score)) { await transaction.rollback(); return res.redirect(`/admin/class-tests/${test.id}/edit?error=Invalid student data provided`); }
      const student = await User.findOne({ where: { id: studentId, role: 'student', tenant_id: req.user.tenant_id }, transaction });
      if (!student || student.class_id !== testClass.id) { await transaction.rollback(); return res.redirect(`/admin/class-tests/${test.id}/edit?error=One or more selected students do not belong to the chosen class`); }
      
      const existingResult = await Result.findOne({ where: { test_id: test.id, user_id: student.id }, transaction });
      if (existingResult) {
        await existingResult.update({
          score: score,
          total_questions: parsedTotal,
          warnings: parsedWarnings,
          start_time: testDate,
          end_time: testDate,
          historical_roll_number: student.roll_number,
          historical_class_name: testClass.class_name,
          historical_session_name: currentSession ? currentSession.session_name : null
        }, { transaction });
      } else {
        await Result.create({ 
          user_id: student.id, 
          test_id: test.id, 
          score: score, 
          total_questions: parsedTotal, 
          status: 'submitted', 
          warnings: parsedWarnings, 
          start_time: testDate, 
          end_time: testDate, 
          answers_json: {}, 
          question_order_json: [],
          historical_roll_number: student.roll_number,
          historical_class_name: testClass.class_name,
          historical_session_name: currentSession ? currentSession.session_name : null,
          tenant_id: req.user.tenant_id
        }, { transaction });
      }
    }
    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Test Updated',
      entityType: 'Test',
      entityId: test.id,
      details: { title: test.title, type: 'class_test' }
    });
    
    return res.redirect('/admin/class-tests?success=Class test records updated successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Update class test record failed', err);
    return res.redirect(`/admin/class-tests/${req.params.id}/edit?error=Unable to update class test records`);
  }
}

async function deleteTest(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/admin/dashboard?error=Invalid test ID');

  const transaction = await sequelize.transaction();
  try {
    const test = await Test.findOne({ where: { id: testId, tenant_id: req.user.tenant_id }, transaction });
    if (!test) {
      await transaction.rollback();
      return res.redirect('/admin/dashboard?error=Test not found');
    }

    const isClassTest = test.type === 'class_test';

    // Explicitly destroy related questions and results to guarantee no orphans
    await Result.destroy({ where: { test_id: test.id }, transaction });
    await TestQuestion.destroy({ where: { test_id: test.id }, transaction });

    await test.destroy({ transaction });

    await transaction.commit();
    logger.info('Test and related records deleted', { testId: test.id, type: test.type });

    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Test Deleted',
      entityType: 'Test',
      entityId: test.id
    });

    const redirectUrl = isClassTest ? '/admin/class-tests' : '/admin/tests';
    return res.redirect(`${redirectUrl}?success=Test and all associated records deleted permanently`);
  } catch (err) {
    await transaction.rollback();
    logger.error('Delete test failed', err, { testId: req.params.id });
    return res.redirect('/admin/dashboard?error=Unable to delete test');
  }
}

function formatLocalDatetime(value) {
  if (!value) return '';
  const date = new Date(value);
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function editTestPage(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/admin/tests?error=Invalid test ID');
  const test = await Test.scope('examOnly').findOne({
    where: { id: testId, tenant_id: req.user.tenant_id },
    include: [{
        model: TestQuestion,
        include: [{
          model: Question,
          attributes: { exclude: [] }
        }]
    },
    {
      model: TestClass,
      attributes: ['class_id']
    },
    { model: AssessmentType, attributes: ['name'] }]
  });
  if (!test) return res.redirect('/admin/tests?error=Test not found');

  // Convert questions to plain objects so dynamic image_url columns are reliably accessible in EJS
  if (test.TestQuestions) {
    test.Questions = test.TestQuestions.map(tq => fixLegacyUrls(tq.Question.get({ plain: true })));
    test.dataValues.Questions = test.Questions; // For EJS compatibility
  }

  const selectedClassIds = test.TestClasses && test.TestClasses.length > 0 ? test.TestClasses.map(tc => tc.class_id) : [test.class_id];

  const attempts = await Result.scope('examOnly').count({ where: { test_id: test.id } });
  const isLocked = test.type === 'online_test' && attempts > 0;

  const [classes, subjects] = await Promise.all([
    getClasses(req.user.tenant_id, { includeInactive: true }),
    SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] })
  ]);

  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

  res.render('admin/edit-test', {
    title: isLocked ? 'View Test Details' : 'Edit Test',
    test,
    isLocked,
    classes,
    subjects,
    assessmentTypes,
    selectedClassIds,
    testStartTimeLocal: test.start_time ? test.start_time.toISOString() : '',
    testEndTimeLocal: test.end_time ? test.end_time.toISOString() : '',
    success: req.query.success,
    error: req.query.error
  });
}

async function updateTest(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/admin/tests?error=Invalid test ID');
  const transaction = await sequelize.transaction();

  try {
    const test = await Test.scope('examOnly').findOne({
        where: { id: testId, tenant_id: req.user.tenant_id },
        include: [{
            model: TestQuestion,
            include: [{
              model: Question,
              attributes: { exclude: [] }
            }]
        }],
        transaction });
    if (!test) {
      await transaction.rollback();
      return res.redirect('/admin/tests?error=Test not found');
    }

    const attempts = await Result.scope('examOnly').count({ where: { test_id: test.id }, transaction });
    if (test.type === 'online_test' && attempts > 0) {
      await transaction.rollback();
      return res.redirect('/admin/tests?error=Cannot edit a test that already has student attempts');
    }

    const { title, subject_id, duration, start_time, end_time, tz_offset, assessment_type_id } = req.body;

    const questions = normalizeQuestions(req.body.questions);

    const offsetMinutes = Number.isFinite(Number(tz_offset)) ? parseInt(tz_offset, 10) : null;
    
    const class_ids = req.body.class_ids ? (Array.isArray(req.body.class_ids) ? req.body.class_ids : [req.body.class_ids]) : (req.body.class_id ? (Array.isArray(req.body.class_id) ? req.body.class_id : [req.body.class_id]) : []);
    const class_id = class_ids.length > 0 ? class_ids[0] : null;
    
    if (!title || !subject_id || !duration || !class_id || !start_time || !end_time || !assessment_type_id || questions.length === 0) {
      await transaction.rollback();
      return res.redirect(`/admin/tests/${req.params.id}/edit?error=Test details, assessment type, at least one class, and at least one question are required`);
    }

    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction }); // We allow saving if subject was previously archived but unchanged by UI options
    if (!subject) {
      await transaction.rollback();
      return res.redirect(`/admin/tests/${req.params.id}/edit?error=Please select a valid subject`);
    }

    if (class_ids.length > 0) {
      // Security: Validate that all assigned classes belong to the current tenant
      const validClasses = await Class.count({ where: { id: { [Op.in]: class_ids }, tenant_id: req.user.tenant_id }, transaction });
      if (validClasses !== class_ids.length) {
        await transaction.rollback();
        return res.redirect(`/admin/tests/${req.params.id}/edit?error=One or more selected classes are invalid or unauthorized`);
      }
    }

    await test.update({
      title: title.trim(),
      subject_id: subject.id,
      subject: subject.subject_name,
      assessment_type_id: parseInt(assessment_type_id, 10),
      duration: parseInt(duration, 10),
      class_id: parseInt(class_id, 10),
      start_time: parseDateTimeLocal(start_time, offsetMinutes),
      end_time: parseDateTimeLocal(end_time, offsetMinutes)
    }, { transaction });

    const incomingQuestionIds = questions.map(q => q.question_id || q.id).filter(id => id !== null);
    
    if (incomingQuestionIds.length > 0) {
      const validQuestionsCount = await Question.count({ where: { id: { [Op.in]: incomingQuestionIds }, tenant_id: req.user.tenant_id }, transaction });
      if (validQuestionsCount !== incomingQuestionIds.length) {
        await transaction.rollback();
        return res.redirect(`/admin/tests/${req.params.id}/edit?error=One or more selected questions are invalid or unauthorized`);
      }
    }

    let lockedQids = new Set();
    if (incomingQuestionIds.length > 0) {
      const lockedQuestionsRaw = await sequelize.query(
        `SELECT DISTINCT tq.question_id
         FROM test_questions tq
         JOIN results r ON r.test_id = tq.test_id
         JOIN tests t ON t.id = r.test_id
         WHERE tq.question_id IN (:qids) AND t.type IN ('online_test', 'class_test') AND t.tenant_id = :tenantId`,
        {
          replacements: { qids: incomingQuestionIds, tenantId: req.user.tenant_id },
          type: sequelize.QueryTypes.SELECT,
          transaction
        }
      );
      lockedQids = new Set(lockedQuestionsRaw.map(r => r.question_id));
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const existingQuestionId = q.question_id || q.id;

      const { id, question_id, ...safeQuestionData } = q;
      const questionPayload = {
        ...safeQuestionData,
        image_url: q.image_url ?? null,
        option_a_image_url: q.option_a_image_url ?? null,
        option_b_image_url: q.option_b_image_url ?? null,
        option_c_image_url: q.option_c_image_url ?? null,
        option_d_image_url: q.option_d_image_url ?? null,
        subject_id: subject.id,
        teacher_id: req.user.id,
        tenant_id: req.user.tenant_id
      };

      if (!existingQuestionId) {
        const newQ = await Question.create(questionPayload, { transaction });
        q.id = newQ.id;
      } else {
        q.id = existingQuestionId;
        if (!lockedQids.has(q.id)) {
          const existingQuestion = await Question.findOne({ where: { id: existingQuestionId, tenant_id: req.user.tenant_id }, transaction });
          if (existingQuestion) {
            await existingQuestion.update(questionPayload, { transaction });
          }
        }
      }
    }

    const finalQuestionIds = questions.map(q => q.id);
    const existingMappings = await TestQuestion.findAll({ where: { test_id: test.id }, transaction });
    const existingMap = new Map(existingMappings.map(m => [m.question_id, m]));

    const toCreate = [];
    const toUpdate = [];

    finalQuestionIds.forEach((qid, index) => {
      if (existingMap.has(qid)) {
        const existing = existingMap.get(qid);
        if (existing.sort_order !== index) {
          toUpdate.push({ id: existing.id, sort_order: index });
        }
        existingMap.delete(qid);
      } else {
        toCreate.push({ test_id: test.id, question_id: qid, sort_order: index });
      }
    });

    const toDeleteIds = Array.from(existingMap.values()).map(m => m.id);

    if (toDeleteIds.length > 0) {
      await TestQuestion.destroy({ where: { id: { [Op.in]: toDeleteIds } }, transaction });
    }
    if (toCreate.length > 0) {
      await TestQuestion.bulkCreate(toCreate, { transaction });
    }
    for (const up of toUpdate) {
      await TestQuestion.update({ sort_order: up.sort_order }, { where: { id: up.id }, transaction });
    }

    if (class_ids.length > 0) {
      await TestClass.destroy({ where: { test_id: test.id }, transaction });
      const testClassesData = class_ids.map(cid => ({
        test_id: test.id,
        class_id: parseInt(cid, 10)
      }));
      await TestClass.bulkCreate(testClassesData, { transaction });
    }

    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Test Updated',
      entityType: 'Test',
      entityId: test.id,
      details: { title: test.title }
    });
    
    return res.redirect('/admin/tests?success=Test updated successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Update test failed', err);
    return res.redirect(`/admin/tests/${req.params.id}/edit?error=Unable to update test`);
  }
}

async function searchQuestionBank(req, res) {
  try {
    const { query, class_id, subject_id, question_type } = req.query;
    const where = { tenant_id: req.user.tenant_id };
    if (query) {
      where.question = { [Op.like]: `%${query}%` };
    }
    if (question_type) {
      where.question_type = question_type;
    }
    if (subject_id) where.subject_id = subject_id;

    const questions = await Question.findAll({
      where,
      limit: 50,
      order: [['created_at', 'DESC']]
    });

    const qids = questions.map(q => q.id);
    let lockedQids = new Set();
    if (qids.length > 0) {
      const lockedQuestionsRaw = await sequelize.query(
        `SELECT DISTINCT tq.question_id
         FROM test_questions tq
         JOIN results r ON r.test_id = tq.test_id
         JOIN tests t ON t.id = r.test_id
         WHERE tq.question_id IN (:qids) AND t.type IN ('online_test', 'class_test') AND t.tenant_id = :tenantId`,
        { replacements: { qids, tenantId: req.user.tenant_id }, type: sequelize.QueryTypes.SELECT }
      );
      lockedQids = new Set(lockedQuestionsRaw.map(r => r.question_id));
    }

    const allSubjects = await SubjectMaster.findAll({ where: { tenant_id: req.user.tenant_id }, attributes: ['id', 'subject_name'] });
    const subjectMap = new Map(allSubjects.map(s => [s.id, s.subject_name]));

    const questionsWithLock = questions.map(q => {
      const qObj = q.toJSON();
      qObj.is_locked = lockedQids.has(qObj.id);
      qObj.subject_name = subjectMap.get(qObj.subject_id) || 'No Subject';
      return qObj;
    });

    res.json({ questions: questionsWithLock });
  } catch (err) {
    logger.error('Admin search Question Bank error', err);
    res.status(500).json({ error: 'Failed to search questions' });
  }
}

async function resultsPage(req, res) {
  return res.redirect('/admin/performance');
}

async function performancePage(req, res) {
  const tab = req.query.tab ? String(req.query.tab).trim() : 'top_performers';
  const session_name = req.query.session_name ? String(req.query.session_name).trim() : null;
  let subject = req.query.subject ? String(req.query.subject).trim() : null;
  const start_date = req.query.start_date ? String(req.query.start_date).trim() : null;
  const end_date = req.query.end_date ? String(req.query.end_date).trim() : null;
  const student_id = req.query.student_id ? parseInt(req.query.student_id, 10) : null;
  let class_id = req.query.class_id ? parseInt(req.query.class_id, 10) : null;
  const status = req.query.status ? String(req.query.status).trim() : null;
  const test_id = req.query.test_id ? parseInt(req.query.test_id, 10) : null;
  const selectedStudentId = tab === 'student_records' ? student_id : null;
  const selectedTestId = tab === 'student_records' ? null : test_id;
  const selectedStartDate = tab === 'student_records' ? start_date : null;
  const selectedEndDate = tab === 'student_records' ? end_date : null;

  // Default to Current Session to keep the day-to-day flow clean
  const currentSessionObj = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id } });
  let activeSession = session_name || (currentSessionObj ? currentSessionObj.session_name : null);

  // Auto-align session and class based on the selected test if clicking from "Results" button
  if (selectedTestId) {
    const test = await Test.scope('examOnly').findOne({ where: { id: selectedTestId, tenant_id: req.user.tenant_id } });
    if (test) {
      if (!class_id) class_id = test.class_id;
      if (!session_name && test.session_id) {
        const tSess = await AcademicSession.findOne({ where: { id: test.session_id, tenant_id: req.user.tenant_id } });
        if (tSess) activeSession = tSess.session_name;
      }
    }
  }

  const targetSessionObj = await AcademicSession.findOne({ where: { session_name: activeSession, tenant_id: req.user.tenant_id } });
  const targetSessionId = targetSessionObj ? targetSessionObj.id : null;

  // Dynamically derive available subjects based on selected class
  const subjectWhere = { is_published: true, tenant_id: req.user.tenant_id };
  if (class_id) subjectWhere.class_id = class_id;
  if (targetSessionId) {
    subjectWhere.session_id = { [Op.or]: [targetSessionId, null] };
  }
  
  let availableSubjects = [];
  if (student_id && tab === 'student_records') {
    const studentResults = await Result.scope('examOnly').findAll({
      where: { user_id: student_id, status: { [Op.in]: ['submitted', 'expired'] } },
      include: [{ model: Test, where: subjectWhere, attributes: ['subject'] }]
    });
    const allSubjs = studentResults.map(r => r.Test?.subject).filter(Boolean);
    availableSubjects = [...new Set(allSubjs)];
  } else {
    const subjectsQuery = await Test.scope('examOnly').findAll({
      where: subjectWhere,
      attributes: [[sequelize.fn('DISTINCT', sequelize.col('subject')), 'subject']],
      raw: true
    });
    availableSubjects = subjectsQuery.map(s => s.subject).filter(Boolean);
  }

  // Reset selected subject if it is no longer valid for the selected class
  if (subject && !availableSubjects.includes(subject)) {
    subject = '';
  }

  // Handle different tab logic
  let where = { tenant_id: req.user.tenant_id, status: { [Op.in]: ['submitted', 'expired'] } };
  if (activeSession) where.historical_session_name = activeSession;
  let studentsWhere = { role: 'student', tenant_id: req.user.tenant_id };
  let targetClassId = class_id;

  if (tab === 'class_records') {
    // Test Records tab - focus on test/class/subject filtering
    if (selectedTestId) {
      where.test_id = selectedTestId;
      const test = await Test.scope('examOnly').findOne({ where: { id: selectedTestId, tenant_id: req.user.tenant_id } });
      if (test) targetClassId = test.class_id;
    }
    if (class_id) where['$Test.class_id$'] = class_id;
    if (subject) where['$Test.subject$'] = subject;
  } else if (tab === 'student_records') {
    // Student Records tab - focus on one student's growth/history, not a single test.
    if (selectedStudentId) where.user_id = selectedStudentId;
    if (class_id) where['$Test.class_id$'] = class_id;
    if (subject) where['$Test.subject$'] = subject;
    if (selectedStartDate) where.end_time = { ...where.end_time, [Op.gte]: new Date(selectedStartDate) };
    if (selectedEndDate) where.end_time = { ...where.end_time, [Op.lte]: new Date(selectedEndDate) };
  } else {
    // Top Performers tab - rankings by session/class/subject with an optional test.
    if (selectedTestId) {
      where.test_id = selectedTestId;
      const test = await Test.scope('examOnly').findOne({ where: { id: selectedTestId, tenant_id: req.user.tenant_id } });
      if (test) targetClassId = test.class_id;
    }
    if (class_id) where['$Test.class_id$'] = class_id;
    if (subject) where['$Test.subject$'] = subject;
  }

  if (targetClassId) studentsWhere.class_id = targetClassId;

  let rawStudents = await User.findAll({ where: studentsWhere, attributes: ['id', 'name', 'roll_number', 'class_id'], include: [{ model: Class, attributes: ['id', 'class_name'] }], order: [['name', 'ASC']] });
  
  const studentMap = new Map();
  if (activeSession === (currentSessionObj ? currentSessionObj.session_name : null)) {
    rawStudents.forEach(s => studentMap.set(s.id, s.toJSON()));
  }

  const sessionResultsForStudents = await Result.scope('examOnly').findAll({
    where: { historical_session_name: activeSession, status: { [Op.in]: ['submitted', 'expired'] } },
    include: [
      { model: Test, where: { is_published: true, tenant_id: req.user.tenant_id }, attributes: ['class_id'] },
      { model: User, attributes: ['id', 'name', 'roll_number'], include: [{ model: Class, attributes: ['class_name'] }] }
    ]
  });

  sessionResultsForStudents.forEach(r => {
    if (r.User) {
      if (targetClassId && r.Test?.class_id != targetClassId) return;
      studentMap.set(r.user_id, {
        id: r.User.id,
        name: r.User.name,
        roll_number: r.historical_roll_number || r.User.roll_number,
        Class: { class_name: r.historical_class_name || (r.User.Class ? r.User.Class.class_name : 'N/A') }
      });
    }
  });

  let students = Array.from(studentMap.values()).sort((a, b) => {
    const numA = parseInt(a.roll_number, 10);
    const numB = parseInt(b.roll_number, 10);

    if (!isNaN(numA) && !isNaN(numB)) {
      if (numA === numB) {
        return String(a.name || '').localeCompare(String(b.name || ''));
      }
      return numA - numB;
    }

    return String(a.roll_number || '').localeCompare(String(b.roll_number || ''));
  });

  let results = [];
  let notAttemptedStudents = [];
  let attemptedStudents = [];
  let summaryStats = {};
  
  const resultAttributes = selectedTestId ? undefined : { exclude: ['answers_json', 'question_order_json'] };

  const resultOrder = [['end_time', 'DESC']];

  if (tab === 'class_records' && selectedTestId) {
    // For test records, get all results for the selected test
    results = await Result.scope('examOnly').findAll({
      where,
      attributes: resultAttributes,
      include: [
        { model: User, attributes: ['id', 'name', 'roll_number'], include: [{ model: Class, attributes: ['id', 'class_name'] }] },
        { model: Test, where: { is_published: true }, attributes: ['id', 'title', 'subject', 'class_id', 'type'] }
      ],
      order: resultOrder
    });

    // BUG FIX: Apply the zero-score logic for expired, unattempted tests on this tab
    const test = await Test.scope('examOnly').findOne({ where: { id: selectedTestId, tenant_id: req.user.tenant_id } });
    const { getTestLifecycle } = require('../utils/testLifecycle');
    const isExpired = test && getTestLifecycle(test) === 'expired';
    
    const validResultsCount = results.filter(r => r.score !== null && r.total_questions > 0);
    const questionCount = validResultsCount.length > 0 ? validResultsCount[0].total_questions : await TestQuestion.count({ where: { test_id: selectedTestId } });

    const stats = performanceService.calculateClassRecordStats(results, students, isExpired, questionCount);
    attemptedStudents = stats.attemptedStudents;
    notAttemptedStudents = stats.notAttemptedStudents;
    summaryStats = stats.summaryStats;

    const validClassResults = results.filter(r => r.score !== null && r.total_questions > 0);
    let attemptedObtained = 0;
    let attemptedPossible = 0;
    validClassResults.forEach(r => {
      attemptedObtained += r.score;
      attemptedPossible += r.total_questions;
    });
    summaryStats.attemptedAverage = attemptedPossible > 0 ? ((attemptedObtained / attemptedPossible) * 100).toFixed(1) : '0.0';
  } else if (tab === 'student_records' || tab === 'top_performers') {
    // For student records and top performers, get results based on filters
    results = await Result.scope('examOnly').findAll({
      where,
      attributes: resultAttributes,
      include: [
        { model: User, attributes: ['id', 'name', 'roll_number'], include: [{ model: Class, attributes: ['id', 'class_name'] }] },
        { model: Test, where: { is_published: true }, attributes: ['id', 'title', 'subject', 'class_id', 'type'] }
      ],
      order: resultOrder
    });

    const expiredTestWhere = { ...require('../utils/testLifecycle').publishedStudentTestWhere(), tenant_id: req.user.tenant_id, end_time: { [Op.lt]: new Date() }, type: { [Op.in]: ['online_test', 'class_test'] } };
    if (class_id) expiredTestWhere.class_id = class_id;
    if (subject) expiredTestWhere.subject = subject;
    if (targetSessionId) expiredTestWhere.session_id = targetSessionId;
    if (selectedTestId) expiredTestWhere.id = selectedTestId;
    const expiredTests = await Test.scope('examOnly').findAll({ where: expiredTestWhere, include: [{ model: TestQuestion, attributes: [] }], attributes: ['id', 'subject', [sequelize.fn('COALESCE', sequelize.literal(`(SELECT MAX(total_questions) FROM results WHERE results.test_id = Test.id)`), sequelize.fn('COUNT', sequelize.col('TestQuestions.question_id'))), 'questionCount']], group: ['Test.id', 'Test.subject'] });
    
    summaryStats = performanceService.calculateStudentAndTopPerformerStats(results, students, expiredTests, tab, selectedStudentId);

    const validStudentResults = results.filter(r => r.score !== null && r.total_questions > 0);
    let studentAttemptedObtained = 0;
    let studentAttemptedPossible = 0;
    validStudentResults.forEach(r => {
      studentAttemptedObtained += r.score;
      studentAttemptedPossible += r.total_questions;
    });
    summaryStats.attemptedPerformance = studentAttemptedPossible > 0 ? ((studentAttemptedObtained / studentAttemptedPossible) * 100).toFixed(1) : '0.0';
  }

  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  
  let allTests = [];
  const testWhere = { type: { [Op.in]: ['online_test', 'class_test'] }, is_published: true, tenant_id: req.user.tenant_id };
  if (class_id) testWhere.class_id = class_id;
  if (subject) testWhere.subject = subject;
  if (targetSessionId) testWhere.session_id = targetSessionId;

  allTests = await Test.scope('examOnly').findAll({
    where: testWhere,
    attributes: ['id', 'title', 'class_id', 'subject', 'type'],
    order: [['created_at', 'DESC']],
    raw: true
  });

  let selectedTestTitle = '';
  if (selectedTestId) {
    const selectedTest = allTests.find(test => test.id == selectedTestId);
    if (selectedTest) {
      selectedTestTitle = selectedTest.title;
    }
  }

  const sessions = await AcademicSession.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['session_name', 'DESC']] });

  // For analytics, we need to create a temporary list of results that includes
  // a 0-score entry for students who did not attempt an expired test.
  let finalResultsForAnalytics = [...results];
  if (selectedTestId && notAttemptedStudents.length > 0) {
    const test = await Test.scope('examOnly').findOne({ where: { id: selectedTestId, tenant_id: req.user.tenant_id } });
    // Use the testLifecycle utility to check if the test has expired
    const { getTestLifecycle } = require('../utils/testLifecycle');
    if (test && getTestLifecycle(test) === 'expired') {
      const questionCount = await TestQuestion.count({ where: { test_id: selectedTestId } });
      if (questionCount > 0) {
        notAttemptedStudents.forEach(student => {
          // This is an in-memory object for calculation, not a DB record.
          finalResultsForAnalytics.push({ score: 0, total_questions: questionCount, User: student, Test: test });
        });
      }
    }
  }

  const actionableInsights = await getActionableInsights(finalResultsForAnalytics, notAttemptedStudents, selectedTestId);

  // Query attendance summaries for performance page
  let studentAttendance = null;
  let classAttendance = null;

  if (selectedStudentId) {
    studentAttendance = await attendanceAnalyticsService.getStudentAttendanceSummary({
      tenant_id: req.user.tenant_id,
      student_id: selectedStudentId,
      session_id: targetSessionId,
      class_id
    });
  } else if (class_id) {
    const classSummary = await attendanceAnalyticsService.getClassAttendanceSummary({
      tenant_id: req.user.tenant_id,
      class_id,
      session_id: targetSessionId
    });
    if (classSummary.hasData) {
      classAttendance = {
        averageAttendance: classSummary.averageAttendance,
        highestAttendance: classSummary.highestAttendance,
        lowestAttendance: classSummary.lowestAttendance,
        totalStudentsUnder75: classSummary.totalStudentsUnder75
      };
    }
  }

  summaryStats.studentAttendance = studentAttendance;
  summaryStats.classAttendance = classAttendance;

  res.render('admin/performance', {
    title: 'Performance Analytics',
    results,
    students,
    attemptedStudents,
    notAttemptedStudents,
    subjects: availableSubjects,
    classes,
    sessions,
    allTests,
    summaryStats,
    selectedTestTitle,
    actionableInsights,
    currentTab: tab,
    filters: { subject, start_date: selectedStartDate, end_date: selectedEndDate, student_id: selectedStudentId, class_id, status, test_id: selectedTestId, session_name: activeSession },
    success: req.query.success,
    error: req.query.error
  });
}

async function createSession(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const { session_name } = req.body;
    if (!session_name || !session_name.trim()) {
      await transaction.rollback();
      return res.redirect('/admin/dashboard?error=Session name is required');
    }

    const trimmedName = session_name.trim();

    const currentSession = await getOrCreateCurrentSession(req.user.tenant_id, transaction);
    if (currentSession) {
      const match = currentSession.session_name.match(/^(\d{4})/);
      if (match) {
        const currentStartYear = parseInt(match[1], 10);
        const nextStartYear = currentStartYear + 1;
        const nextEndYear = String(nextStartYear + 1).slice(-2);
        const expectedNextSession = `${nextStartYear}-${nextEndYear}`;

        if (trimmedName !== expectedNextSession) {
          await transaction.rollback();
          return res.redirect(`/admin/dashboard?error=Only the next academic session (${expectedNextSession}) can be created.`);
        }
      }
    }

    const existing = await AcademicSession.findOne({ where: { session_name: trimmedName, tenant_id: req.user.tenant_id }, transaction });
    if (existing) {
      await transaction.rollback();
      return res.redirect('/admin/dashboard?error=Academic session already exists');
    }

    const session = await AcademicSession.create({
      session_name: trimmedName,
      is_current: false,
      tenant_id: req.user.tenant_id
    }, { transaction });

    await transaction.commit();

    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Academic Session Created',
      entityType: 'AcademicSession',
      entityId: session.id,
      details: { session_name: trimmedName }
    });

    return res.redirect(`/admin/dashboard?success=Academic session ${trimmedName} created successfully`);
  } catch (err) {
    await transaction.rollback();
    logger.error('Create session failed', err);
    return res.redirect('/admin/dashboard?error=Unable to create academic session');
  }
}

async function promotionsWizardPage(req, res) {
  const [classes, currentSession, maxMasterLevel] = await Promise.all([
    getClassesForPromotion(req.user.tenant_id),
    getOrCreateCurrentSession(req.user.tenant_id),
    sequelize.models.MasterClass.max('level_order', { where: { is_active: true } })
  ]);

  res.render('admin/promotions', {
    title: 'Student Promotion Wizard',
    classes,
    currentSession,
    maxMasterLevel: maxMasterLevel || 0,
    success: req.query.success,
    error: req.query.error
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

async function executePromotion(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const { source_class_id, destination_class_id, student_ids } = req.body;
    
    const srcId = parseInt(source_class_id, 10);
    const destIsAlumni = destination_class_id === 'alumni';
    const destId = destIsAlumni ? null : parseInt(destination_class_id, 10);
    const sIds = Array.isArray(student_ids) ? student_ids.map(id => parseInt(id, 10)).filter(id => !isNaN(id)) : [];

    if (isNaN(srcId) || (!destIsAlumni && isNaN(destId)) || sIds.length === 0) {
      await transaction.rollback();
      return res.redirect('/admin/promotions?error=Invalid input data. Please select classes and students.');
    }

    if (srcId === destId) {
      await transaction.rollback();
      return res.redirect('/admin/promotions?error=Source and Destination classes cannot be identical.');
    }

    const sourceClass = await Class.findOne({ where: { id: srcId, tenant_id: req.user.tenant_id }, include: [{ model: sequelize.models.MasterClass }], transaction });
    const currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id }, transaction });
    
    let destClass = null;
    if (!destIsAlumni) {
      destClass = await Class.findOne({ where: { id: destId, tenant_id: req.user.tenant_id }, include: [{ model: sequelize.models.MasterClass }], transaction });
    }

    if (!sourceClass || (!destIsAlumni && !destClass)) {
      await transaction.rollback();
      return res.redirect('/admin/promotions?error=Invalid or unauthorized classes selected.');
    }

    const srcLevel = sourceClass.MasterClass ? sourceClass.MasterClass.level_order : 0;

    if (!destIsAlumni) {
      const destLevel = destClass.MasterClass ? destClass.MasterClass.level_order : 0;
      if (destLevel !== srcLevel + 1) {
        await transaction.rollback();
        return res.redirect('/admin/promotions?error=Promotion is only allowed to the immediate next academic level.');
      }
    } else {
      const maxMasterLevel = await sequelize.models.MasterClass.max('level_order', { where: { is_active: true }, transaction });
      if (srcLevel < (maxMasterLevel || 0)) {
        await transaction.rollback();
        return res.redirect('/admin/promotions?error=Only the highest academic level can be promoted to Alumni.');
      }
    }

    // Descending Order Verification: Ensure higher classes are promoted first
    if (currentSession) {
      const unpromotedLevelQuery = await sequelize.query(`
        SELECT MAX(mc.level_order) as max_level
        FROM users u
        JOIN classes c ON u.class_id = c.id
        JOIN master_classes mc ON c.master_class_id = mc.id
        WHERE u.role = 'student' AND u.tenant_id = :tenantId AND u.is_active = 1
        AND u.id NOT IN (
          SELECT user_id FROM student_classes WHERE session_id = :sessionId
        )
      `, { replacements: { tenantId: req.user.tenant_id, sessionId: currentSession.id }, type: sequelize.QueryTypes.SELECT, transaction });
      
      const maxUnpromotedLevel = unpromotedLevelQuery[0].max_level;
      if (maxUnpromotedLevel !== null && srcLevel < maxUnpromotedLevel) {
        await transaction.rollback();
        return res.redirect('/admin/promotions?error=Blocked to prevent data mixing: Higher classes must be promoted first.');
      }
    }

    const students = await User.findAll({
      where: { id: { [Op.in]: sIds }, role: 'student', class_id: srcId, tenant_id: req.user.tenant_id, is_active: true },
      transaction
    });

    if (students.length !== sIds.length) {
      await transaction.rollback();
      return res.redirect('/admin/promotions?error=One or more selected students do not currently belong to the source class.');
    }

    if (currentSession) {
      const historyData = students.map(s => ({
        user_id: s.id,
        session_id: currentSession.id,
        class_name: sourceClass.class_name
      }));
      await StudentClass.bulkCreate(historyData, { transaction });
    }

    const validatedStudentIds = students.map(s => s.id);
    try {
      if (destIsAlumni) {
        await User.update(
          { class_id: null, is_active: false, roll_number: null },
          { where: { id: { [Op.in]: validatedStudentIds } }, transaction }
        );
      } else {
        await User.update(
          { class_id: destId },
          { where: { id: { [Op.in]: validatedStudentIds } }, transaction }
        );
      }
    } catch (updateErr) {
      if (updateErr.name === 'SequelizeUniqueConstraintError') {
        await transaction.rollback();
        return res.redirect('/admin/promotions?error=Roll number collision detected in destination class. Please update conflicting roll numbers manually before promotion.');
      }
      throw updateErr;
    }

    await transaction.commit();

    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Student Promotion',
      entityType: 'Class',
      entityId: destIsAlumni ? null : destId,
      details: { source_class: sourceClass.class_name, dest_class: destIsAlumni ? 'Alumni' : destClass.class_name, student_count: sIds.length }
    });

    return res.redirect('/admin/promotions?success=Students successfully promoted.');
  } catch (err) {
    await transaction.rollback();
    logger.error('Execute student promotion failed', err);
    return res.redirect('/admin/promotions?error=Unable to execute student promotion.');
  }
}

async function setCurrentSession(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const { session_name } = req.body;
    if (!session_name) {
      await transaction.rollback();
      return res.redirect('/admin/dashboard?error=Session name is required');
    }

    const session = await AcademicSession.findOne({ where: { session_name, tenant_id: req.user.tenant_id }, transaction });
    if (!session) {
      await transaction.rollback();
      return res.redirect('/admin/dashboard?error=Session not found');
    }

    await AcademicSession.update({ is_current: false }, { where: { is_current: true, tenant_id: req.user.tenant_id }, transaction });
    await session.update({ is_current: true }, { transaction });

    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Academic Session Changed',
      entityType: 'AcademicSession',
      entityId: session.id,
      details: { session_name: session.session_name }
    });
    
    return res.redirect('/admin/dashboard?success=Active session updated successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Set current session failed', err);
    return res.redirect('/admin/dashboard?error=Unable to update active session');
  }
}

async function getOrCreateCurrentSession(tenantId, transaction = null) {
  if (!tenantId) return null;
  try {
    let currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: tenantId }, transaction });
    if (currentSession) return currentSession;

    const sessionName = defaultSessionName();
    let session = await AcademicSession.findOne({ where: { session_name: sessionName, tenant_id: tenantId }, transaction });

    if (session) {
      await AcademicSession.update({ is_current: false }, { where: { is_current: true, tenant_id: tenantId }, transaction });
      await session.update({ is_current: true }, { transaction });
      return session;
    }

    try {
      await AcademicSession.update({ is_current: false }, { where: { is_current: true, tenant_id: tenantId }, transaction });
      session = await AcademicSession.create({ session_name: sessionName, is_current: true, tenant_id: tenantId }, { transaction });
    } catch (createErr) {
      const errMsg = String(createErr.message || '');
      const errName = String(createErr.name || '');
      if (errName.includes('UniqueConstraint') || errName.includes('Validation') || errMsg.includes('Validation') || errMsg.includes('Duplicate')) {
        session = await AcademicSession.findOne({ where: { session_name: sessionName, tenant_id: tenantId }, transaction });
        if (session && !session.is_current) {
          await AcademicSession.update({ is_current: false }, { where: { is_current: true, tenant_id: tenantId }, transaction });
          await session.update({ is_current: true }, { transaction });
        }
      } else {
        throw createErr;
      }
    }
    return session;
  } catch (err) {
    logger.error('Failed to get or create current session', err);
    return null;
  }
}

function unescapeUrl(url) {
  if (!url) return null;
  let str = String(url);
  while (str.includes('&#') || str.includes('&amp;')) {
    const prev = str;
    str = str
      .replace(/&#x2F;/gi, '/')
      .replace(/&#47;/gi, '/')
      .replace(/&#x3A;/gi, ':')
      .replace(/&#58;/gi, ':')
      .replace(/&#x3D;/gi, '=')
      .replace(/&#61;/gi, '=')
      .replace(/&#x3F;/gi, '?')
      .replace(/&#63;/gi, '?')
      .replace(/&amp;/gi, '&');
    if (str === prev) break;
  }
  return str.trim();
}

function fixLegacyUrls(q) {
  ['image_url', 'option_a_image_url', 'option_b_image_url', 'option_c_image_url', 'option_d_image_url'].forEach(k => {
    if (q[k]) q[k] = unescapeUrl(q[k]);
  });
  return q;
}

function normalizeQuestions(input) {
  const rows = Array.isArray(input) ? input : Object.values(input || {});
  const seenQuestionIds = new Set();
  return rows
    .map(row => {
      const type = ['true_false', 'fill_blank', 'numerical', 'assertion_reason', 'match_following'].includes(row.question_type) ? row.question_type : 'mcq';
      
      let correct_answer = ['fill_blank', 'numerical'].includes(type) ? String(row.correct_answer || '').trim() : String(row.correct_answer || '').toUpperCase();
      let match_left_json = null;
      let match_right_json = null;

      if (type === 'match_following') {
        const left = Array.isArray(row.match_left) ? row.match_left.map(s => String(s).trim()) : [];
        const right = Array.isArray(row.match_right) ? row.match_right.map(s => String(s).trim()) : [];
        const mapping = Array.isArray(row.correct_match) ? row.correct_match.map(s => String(s).trim()) : [];
        
        match_left_json = JSON.stringify(left);
        match_right_json = JSON.stringify(right);
        
        const mapObj = {};
        mapping.forEach((val, idx) => { mapObj[idx] = val.toUpperCase(); });
        correct_answer = JSON.stringify(mapObj);
      }
      
      const parsedId = parseInt(row.id, 10);
      const parsedQId = parseInt(row.question_id, 10);
      return {
        id: !isNaN(parsedId) ? parsedId : null, // This is now the master question ID
        question_id: !isNaN(parsedQId) ? parsedQId : null,
        question_type: type,
        question: String(row.question || '').trim(),
        option_a: type === 'mcq' ? String(row.option_a || '').trim() : null,
        image_url: unescapeUrl(row.image_url),
        option_a_image_url: type === 'mcq' ? unescapeUrl(row.option_a_image_url) : null,
        option_b: type === 'mcq' ? String(row.option_b || '').trim() : null,
        option_b_image_url: type === 'mcq' ? unescapeUrl(row.option_b_image_url) : null,
        option_c: type === 'mcq' ? String(row.option_c || '').trim() : null,
        option_c_image_url: type === 'mcq' ? unescapeUrl(row.option_c_image_url) : null,
        option_d: type === 'mcq' ? String(row.option_d || '').trim() : null,
        option_d_image_url: type === 'mcq' ? unescapeUrl(row.option_d_image_url) : null,
        correct_answer,
        numerical_tolerance: type === 'numerical' && row.numerical_tolerance ? parseFloat(row.numerical_tolerance) || null : null,
        numerical_unit: type === 'numerical' ? String(row.numerical_unit || '').trim() : null,
        assertion_text: type === 'assertion_reason' ? String(row.assertion_text || '').trim() : null,
        reason_text: type === 'assertion_reason' ? String(row.reason_text || '').trim() : null,
        match_left_json,
        match_right_json,
        explanation: String(row.explanation || '').trim()
      };
    })
    .filter(row => {
       let isValid = false;
       if (!(row.question || row.image_url || row.assertion_text || row.question_type === 'match_following')) {
         isValid = false;
       } else if (row.question_type === 'mcq') {
         isValid = (row.option_a || row.option_a_image_url) && 
                (row.option_b || row.option_b_image_url) && 
                (row.option_c || row.option_c_image_url) && 
                (row.option_d || row.option_d_image_url) && 
                ['A', 'B', 'C', 'D'].includes(row.correct_answer);
       } else if (row.question_type === 'true_false') {
         isValid = ['TRUE', 'FALSE'].includes(row.correct_answer);
       } else if (row.question_type === 'numerical') {
         isValid = !isNaN(parseFloat(row.correct_answer));
       } else if (row.question_type === 'assertion_reason') {
         isValid = row.assertion_text && row.reason_text && ['A', 'B', 'C', 'D'].includes(row.correct_answer);
       } else if (row.question_type === 'match_following') {
         try {
           const left = JSON.parse(row.match_left_json || '[]');
           const right = JSON.parse(row.match_right_json || '[]');
           const map = JSON.parse(row.correct_answer || '{}');
           isValid = left.length === 4 && left.every(i => i) && right.length === 4 && right.every(i => i) && Object.keys(map).length === 4;
         } catch(e) { isValid = false; }
       } else {
         isValid = row.correct_answer.length > 0;
       }

       if (isValid) {
         const targetId = row.question_id || row.id;
         if (targetId) {
           if (seenQuestionIds.has(targetId)) {
             return false; // Prevent duplicates in backend payload
           }
           seenQuestionIds.add(targetId);
         }
       }

       return isValid;
    });
}

function parseDateTimeLocal(value, offsetMinutes) {
  if (!value) return null;
  if (offsetMinutes == null || Number.isNaN(Number(offsetMinutes))) {
    return new Date(value);
  }

  const [datePart, timePart] = String(value).split('T');
  if (!datePart || !timePart) return new Date(value);

  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute] = timePart.split(':').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day, hour, minute));
  utcDate.setMinutes(utcDate.getMinutes() + Number(offsetMinutes));
  return utcDate;
}

function defaultSessionName() {
  const now = new Date();
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${year}-${String(year + 1).slice(-2)}`;
}

async function resetPassword(req, res) {
  const userId = parseInt(req.params.id, 10);
  if (isNaN(userId)) return res.redirect('/admin/students?error=Invalid user ID');
  const transaction = await sequelize.transaction();

  try {
    const user = await User.findOne({ where: { id: userId, tenant_id: req.user.tenant_id }, transaction });
    if (!user) {
      await transaction.rollback();
      return res.redirect('/admin/students?error=User not found');
    }

    const {
      name, username, class_id, roll_number, password, is_active, subject_ids, email,
      admission_no, apaar_id, admission_date, dob, gender, blood_group, father_name,
      mother_name, guardian_phone, emergency_contact, student_photo_url, address, erp_access,
      erp_permissions: rawErpPermissions
    } = req.body;
    const updateData = {};

    if (name) updateData.name = name.trim();

    if (username && username.trim() !== user.username) {
      const existing = await User.findOne({ where: { username: username.trim(), tenant_id: req.user.tenant_id, id: { [Op.not]: user.id } }, transaction });
      if (existing) {
        await transaction.rollback();
        return res.redirect('/admin/students?error=A user with this Login ID already exists.');
      }
      updateData.username = username.trim();
    }

    if (is_active !== undefined) {
      updateData.is_active = is_active === 'true';
    }

    if (updateData.is_active === true && user.is_active === false) {
      const limitCheck = await checkPlanLimit(req.user.tenant_id, user.role, transaction);
      if (!limitCheck.allowed) {
        await transaction.rollback();
        return res.redirect('/admin/students?error=Plan limit reached. Please upgrade your plan or reduce active users.');
      }
    }

    if (user.role === 'student') {
      const [promotionsCount, attendanceCount, resultsCount, certsCount] = await Promise.all([
        StudentClass.count({ where: { user_id: user.id }, transaction }),
        AttendanceEntry.count({ where: { student_id: user.id }, transaction }),
        Result.count({ where: { user_id: user.id }, transaction }),
        CertificateIssues.count({ where: { student_id: user.id }, transaction })
      ]);
      const hasAcademicRecords = (promotionsCount + attendanceCount + resultsCount + certsCount) > 0;
      
      if (hasAcademicRecords) {
        // Validate Alumni Reactivation: Re-entering the active roster must be performed using Student Promotion/class assignment workflows.
        if (updateData.is_active === true && !user.is_active && !user.class_id) {
          await transaction.rollback();
          return res.redirect('/admin/students?error=Reactivating Alumni must be performed using Student Promotion or class assignment workflows.');
        }
      } else {
        // Fresh student: Allow class_id updates
        if (class_id) {
          const targetClassId = parseInt(class_id, 10);
          const validClass = await Class.findOne({ where: { id: targetClassId, tenant_id: req.user.tenant_id }, transaction });
          if (!validClass) {
            await transaction.rollback();
            return res.redirect('/admin/students?error=Selected class is invalid or archived');
          }
          updateData.class_id = targetClassId;
        }

        // Validate Alumni Reactivation for fresh students
        if (updateData.is_active === true && !user.is_active && !user.class_id) {
          if (!class_id || roll_number === undefined || String(roll_number).trim() === '') {
            await transaction.rollback();
            return res.redirect('/admin/students?error=Class assignment and Roll Number are required when reactivating an Alumni.');
          }
        }
      }
      
      if (roll_number !== undefined) {
        const newRoll = roll_number.trim();
        if (newRoll === '') {
          updateData.roll_number = null;
        } else if (newRoll !== user.roll_number || (updateData.class_id && updateData.class_id !== user.class_id)) {
          const targetClassId = updateData.class_id || user.class_id;
          if (targetClassId) {
            const existing = await User.findOne({
              where: { roll_number: newRoll, class_id: targetClassId, role: 'student', tenant_id: req.user.tenant_id, id: { [Op.not]: user.id } },
              transaction
            });
            if (existing) {
              await transaction.rollback();
              return res.redirect('/admin/students?error=Roll number already exists in this class');
            }
          }
          updateData.roll_number = newRoll;
        }
      }

      if (admission_no !== undefined) {
        const newAdmissionNo = admission_no.trim();
        if (newAdmissionNo && newAdmissionNo !== user.admission_no) {
          const existing = await User.findOne({ where: { admission_no: newAdmissionNo, tenant_id: req.user.tenant_id, id: { [Op.not]: user.id } }, transaction });
          if (existing) {
            await transaction.rollback();
            return res.redirect('/admin/students?error=A user with this Admission No. already exists.');
          }
          updateData.admission_no = newAdmissionNo;
        } else if (!newAdmissionNo) {
          updateData.admission_no = null;
        }
      }
      if (apaar_id !== undefined) updateData.apaar_id = apaar_id.trim() || null;
      if (admission_date !== undefined) updateData.admission_date = admission_date || null;
      if (dob !== undefined) updateData.dob = dob || null;
      if (gender !== undefined) updateData.gender = gender || null;
      if (blood_group !== undefined) updateData.blood_group = blood_group || null;
      if (father_name !== undefined) updateData.father_name = father_name.trim() || null;
      if (mother_name !== undefined) updateData.mother_name = mother_name.trim() || null;
      if (guardian_phone !== undefined) updateData.guardian_phone = guardian_phone.trim() || null;
      if (emergency_contact !== undefined) updateData.emergency_contact = emergency_contact.trim() || null;
      if (student_photo_url !== undefined) updateData.student_photo_url = student_photo_url || null;
      if (address !== undefined) updateData.address = address.trim() || null;
    }

    if (email !== undefined) updateData.email = email.trim() || null;

    if (user.role === 'teacher') {
      if (subject_ids !== undefined) {
        if (subject_ids) {
          // Security: Validate that all assigned subjects belong to the current tenant
          const sIdsArray = Array.isArray(subject_ids) ? subject_ids : [subject_ids];
          const validSubjects = await SubjectMaster.count({ where: { id: { [Op.in]: sIdsArray }, tenant_id: req.user.tenant_id }, transaction });
          if (validSubjects !== sIdsArray.length) {
            await transaction.rollback();
            return res.redirect('/admin/students?error=One or more selected subjects are invalid or unauthorized.');
          }
        }
        const sIds = subject_ids ? (Array.isArray(subject_ids) ? subject_ids.join(',') : subject_ids) : null;
        await sequelize.query('UPDATE users SET subject_ids = :sIds WHERE id = :id', {
          replacements: { sIds, id: user.id },
          transaction
        });
      } else if (name !== undefined || is_active !== undefined) {
        await sequelize.query('UPDATE users SET subject_ids = NULL WHERE id = :id', {
          replacements: { id: user.id },
          transaction
        });
      }
    }

    if (password && password.trim() !== '') {
      const pwdError = validatePassword(password);
      if (pwdError) {
        await transaction.rollback();
        return res.redirect(`/admin/students?error=${encodeURIComponent(pwdError)}`);
      }
      updateData.password_hash = await bcrypt.hash(password, 12);
    }

    const oldPhotoUrl = user.student_photo_url;

    if (Object.keys(updateData).length > 0) {
      await user.update(updateData, { transaction });
    }

    // Update ERP Access (Admin and Super Admin bypass assignments)
    if (user.role !== 'admin' && user.role !== 'super_admin') {
      const selectedModuleIds = erp_access
        ? (Array.isArray(erp_access) ? erp_access : [erp_access])
        : [];

      // Normalise per-module permission arrays submitted as erp_permissions[module_key][]
      const erpPermissions = rawErpPermissions && typeof rawErpPermissions === 'object' ? rawErpPermissions : {};
      const normalisePerms = (val) => !val ? [] : (Array.isArray(val) ? val : [val]);

      // Delete existing records
      await UserERPAccess.destroy({
        where: { user_id: user.id, tenant_id: req.user.tenant_id },
        transaction
      });

      // Bulk create new records, attaching permissions for modules that support them
      if (selectedModuleIds.length > 0) {
        const activeModules = await ERPModule.findAll({
          where: { id: { [Op.in]: selectedModuleIds }, is_active: true },
          transaction
        });

        if (activeModules.length > 0) {
          const accessRecords = activeModules.map(mod => ({
            tenant_id: req.user.tenant_id,
            user_id: user.id,
            module_id: mod.id,
            granted_by: req.user.id,
            permissions: normalisePerms(erpPermissions[mod.module_key])
          }));

          await UserERPAccess.bulkCreate(accessRecords, { transaction });
        }
      }
    }

    await transaction.commit();
    logger.info('User details updated', { userId: user.id });

    // Safe deletion of replaced student photo asset
    if (oldPhotoUrl && updateData.student_photo_url !== undefined && updateData.student_photo_url !== oldPhotoUrl) {
      try {
        const { deleteTenantAsset } = require('../utils/tenantUpload');
        deleteTenantAsset(oldPhotoUrl);
      } catch (err) {
        logger.error('Failed to delete old student photo asset', err);
      }
    }
    
    auditLogger.log({
      req,
      tenantId: req.user.tenant_id,
      userId: req.user.id,
      role: req.user.role,
      action: user.role === 'teacher' ? 'Teacher Updated' : 'Student Updated',
      entityType: 'User',
      entityId: user.id
    });
    
    return res.redirect('/admin/students?success=User details updated successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Update user details failed', err, { userId: req.params.id });
    return res.redirect('/admin/students?error=Unable to update user details');
  }
}

async function getQuestionsLockStatus(req, res) {
  try {
    const { questionIds } = req.body;
    if (!questionIds || !Array.isArray(questionIds) || questionIds.length === 0) {
      return res.json({ lockedIds: [] });
    }
    const lockedQuestionsRaw = await sequelize.query(
      `SELECT DISTINCT tq.question_id
       FROM test_questions tq
       JOIN results r ON r.test_id = tq.test_id
       JOIN tests t ON t.id = r.test_id
       WHERE tq.question_id IN (:qids) AND t.type IN ('online_test', 'class_test') AND t.tenant_id = :tenantId`,
      { replacements: { qids: questionIds, tenantId: req.user.tenant_id }, type: sequelize.QueryTypes.SELECT }
    );
    const lockedIds = lockedQuestionsRaw.map(r => r.question_id);
    res.json({ lockedIds });
  } catch (err) {
    logger.error('Admin getQuestionsLockStatus error', err);
    res.status(500).json({ error: 'Failed to fetch lock status', lockedIds: [] });
  }
}

async function exportClassTestCsv(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.status(400).json({ error: 'Invalid test ID' });

  try {
    const test = await Test.findOne({ where: { id: testId, tenant_id: req.user.tenant_id } });
    if (!test || test.type !== 'class_test') {
      return res.status(404).json({ error: 'Test not found' });
    }

    const results = await Result.findAll({
      where: { test_id: test.id },
      include: [{ model: User, attributes: ['name', 'roll_number', 'username'] }]
    });

    results.sort((a, b) => {
      const aRoll = a.historical_roll_number || (a.User ? a.User.roll_number : '');
      const bRoll = b.historical_roll_number || (b.User ? b.User.roll_number : '');
      
      const aNum = parseInt(aRoll, 10);
      const bNum = parseInt(bRoll, 10);
      
      if (!isNaN(aNum) && !isNaN(bNum)) {
        if (aNum === bNum) return String(aRoll).localeCompare(String(bRoll));
        return aNum - bNum;
      }
      return String(aRoll).localeCompare(String(bRoll));
    });

    const csvRows = ['Roll No,Admission No,Student Name,Marks'];
    results.forEach(r => {
      const roll = r.historical_roll_number || (r.User ? r.User.roll_number : 'N/A');
      const adm = r.User?.username || 'N/A';
      const name = `"${(r.User?.name || 'Unknown').replace(/"/g, '""')}"`;
      const score = r.score !== null ? r.score : 'N/A';
      csvRows.push(`${roll},${adm},${name},${score}`);
    });

    const csvContent = csvRows.join('\n');
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="class-test-${test.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.csv"`);
    return res.send(csvContent);
  } catch (err) {
    logger.error('Admin export CSV failed', err);
    return res.status(500).json({ error: 'Unable to export CSV' });
  }
}

async function settingsPage(req, res) {
  try {
    const subscription = await TenantSubscription.findOne({
      where: { tenant_id: req.user.tenant_id },
      include: [Plan],
      order: [['created_at', 'DESC']]
    });
    const planName = subscription && subscription.Plan ? subscription.Plan.name : 'No Plan';
    const isBrandingEnabled = planName.toLowerCase().includes('professional') || planName.toLowerCase().includes('enterprise');

    const settings = await TenantSetting.findOne({ where: { tenant_id: req.user.tenant_id } });

    res.render('admin/settings', {
      title: 'School Profile Management',
      settings,
      planName,
      isBrandingEnabled,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Settings page error', err);
    res.redirect('/admin/dashboard?error=Unable to load settings');
  }
}

async function updateSettings(req, res) {
  try {
    const subscription = await TenantSubscription.findOne({
      where: { tenant_id: req.user.tenant_id },
      include: [Plan],
      order: [['created_at', 'DESC']]
    });
    const planName = subscription && subscription.Plan ? subscription.Plan.name : 'No Plan';
    const isBrandingEnabled = planName.toLowerCase().includes('professional') || planName.toLowerCase().includes('enterprise');

    let settings = await TenantSetting.findOne({ where: { tenant_id: req.user.tenant_id } });
    if (!settings) {
      settings = await TenantSetting.create({ tenant_id: req.user.tenant_id });
    }

    const { profile, errors } = buildSchoolProfilePayload(req.body || {});
    if (errors.length > 0) {
      return res.redirect(`/admin/settings?error=Invalid profile values: ${errors.join(', ')}`);
    }

    const files = req.files || {};
    const hasBrandingFileChanges = Boolean(
      (files.logo && files.logo[0]) ||
      (files.report_card_logo && files.report_card_logo[0]) ||
      (files.favicon && files.favicon[0]) ||
      (files.school_stamp && files.school_stamp[0]) ||
      (files.principal_signature && files.principal_signature[0]) ||
      req.body.remove_logo === '1' ||
      req.body.remove_report_card_logo === '1' ||
      req.body.remove_favicon === '1' ||
      req.body.remove_school_stamp === '1' ||
      req.body.remove_principal_signature === '1'
    );

    if (hasBrandingFileChanges && !isBrandingEnabled) {
      return res.redirect('/admin/settings?error=Branding uploads are available on Professional and Enterprise plans.');
    }

    const existing = settings.get({ plain: true });
    const nextValues = {
      school_name: profile.school_name || existing.school_name || null,
      school_short_name: profile.school_short_name,
      board_name: profile.board_name,
      affiliation_no: profile.affiliation_no,
      school_code: profile.school_code,
      udise_code: profile.udise_code,
      contact_email: profile.contact_email,
      contact_phone: profile.contact_phone,
      school_office_phone: profile.school_office_phone,
      school_website_url: profile.school_website_url,
      school_address: profile.school_address,
      city: profile.city,
      state: profile.state,
      country: profile.country,
      pincode: profile.pincode,
      principal_name: profile.principal_name,
      principal_email: profile.principal_email,
      principal_phone: profile.principal_phone,
      school_motto: profile.school_motto,
      established_year: profile.established_year,
      timezone: profile.timezone
    };

    async function updateAssetField({
      existingUrl,
      removeFlag,
      file,
      prefix,
      folderName = 'branding',
      format = 'webp',
      resize = null,
      quality = 90
    }) {
      if (file && !isBrandingEnabled) {
        return existingUrl || null;
      }

      if (file) {
        logger.debug('Tenant asset upload field received', {
          tenantId: req.user.tenant_id,
          originalFilename: file.originalname,
          hasBuffer: Boolean(file.buffer),
          folderName,
          prefix
        });
        const newUrl = await saveTenantImage({
          tenantId: req.user.tenant_id,
          file,
          folderName,
          prefix,
          format,
          resize,
          quality
        });
        if (existingUrl && existingUrl !== newUrl) {
          deleteTenantAsset(existingUrl);
        }
        return newUrl;
      }

      if (removeFlag === '1') {
        if (existingUrl) deleteTenantAsset(existingUrl);
        return null;
      }

      return existingUrl || null;
    }

    nextValues.logo_url = await updateAssetField({
      fieldName: 'logo_url',
      existingUrl: existing.logo_url,
      removeFlag: req.body.remove_logo,
      file: files.logo && files.logo[0],
      prefix: 'logo',
      folderName: 'branding',
      format: 'webp',
      resize: { height: 120, withoutEnlargement: true },
      quality: 90
    });

    nextValues.report_card_logo_url = await updateAssetField({
      fieldName: 'report_card_logo_url',
      existingUrl: existing.report_card_logo_url,
      removeFlag: req.body.remove_report_card_logo,
      file: files.report_card_logo && files.report_card_logo[0],
      prefix: 'report-card-logo',
      folderName: 'report-cards',
      format: 'webp',
      resize: null,
      quality: 96
    });

    nextValues.favicon_url = await updateAssetField({
      fieldName: 'favicon_url',
      existingUrl: existing.favicon_url,
      removeFlag: req.body.remove_favicon,
      file: files.favicon && files.favicon[0],
      prefix: 'favicon',
      folderName: 'favicons',
      format: 'png',
      resize: { width: 64, height: 64, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }
    });

    nextValues.school_stamp_url = await updateAssetField({
      fieldName: 'school_stamp_url',
      existingUrl: existing.school_stamp_url,
      removeFlag: req.body.remove_school_stamp,
      file: files.school_stamp && files.school_stamp[0],
      prefix: 'school-stamp',
      folderName: 'stamps',
      format: 'webp',
      resize: null,
      quality: 96
    });

    nextValues.principal_signature_url = await updateAssetField({
      fieldName: 'principal_signature_url',
      existingUrl: existing.principal_signature_url,
      removeFlag: req.body.remove_principal_signature,
      file: files.principal_signature && files.principal_signature[0],
      prefix: 'principal-signature',
      folderName: 'signatures',
      format: 'webp',
      resize: null,
      quality: 96
    });

    await settings.update(nextValues);

    invalidateTenantSettingsCache(req.app, req.user.tenant_id);

    res.redirect('/admin/settings?success=School profile updated successfully');
  } catch (err) {
    logger.error('Update settings failed', err);
    res.redirect('/admin/settings?error=Unable to update school profile');
  }
}

async function reportCardsPage(req, res) {
  try {
    res.render('admin/report-cards/index', {
      title: 'Report Card Center',
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Report Cards page error', err);
    res.redirect('/admin/dashboard?error=Unable to load Report Card Center');
  }
}

async function reportCardTermsPage(req, res) {
  try {
    const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
    if (!currentSession) return res.redirect('/admin/dashboard?error=Setup Required');

    const terms = await ReportCardTerm.findAll({
      where: { tenant_id: req.user.tenant_id },
      order: [['display_order', 'ASC'], ['id', 'ASC']]
    });

    res.render('admin/report-cards/terms', {
      title: 'Report Card Terms',
      terms,
      currentSession,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Report Card Terms page error', err);
    res.redirect('/admin/report-cards?error=Unable to load terms');
  }
}

async function createReportCardTerm(req, res) {
  try {
    const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
    if (!currentSession) return res.redirect('/admin/dashboard?error=Setup Required');

    const { term_name, display_order } = req.body;
    if (!term_name) return res.redirect('/admin/report-cards/terms?error=Term name is required');

    const existing = await ReportCardTerm.findOne({
      where: {
        tenant_id: req.user.tenant_id,
        term_name: term_name.trim()
      }
    });
    if (existing) return res.redirect('/admin/report-cards/terms?error=A term with this name already exists');

    await ReportCardTerm.create({
      term_name: term_name.trim(),
      display_order: parseInt(display_order, 10) || 0,
      tenant_id: req.user.tenant_id
    });

    res.redirect('/admin/report-cards/terms?success=Term created successfully');
  } catch (err) {
    logger.error('Create term error', err);
    res.redirect('/admin/report-cards/terms?error=Unable to create term');
  }
}

async function updateReportCardTerm(req, res) {
  try {
    const term = await ReportCardTerm.findOne({ where: { id: req.params.id, tenant_id: req.user.tenant_id } });
    if (!term) return res.redirect('/admin/report-cards/terms?error=Term not found');

    const { term_name, display_order } = req.body;
    if (!term_name) return res.redirect('/admin/report-cards/terms?error=Term name is required');

    if (term_name.trim() !== term.term_name) {
      const existing = await ReportCardTerm.findOne({
        where: { tenant_id: req.user.tenant_id, term_name: term_name.trim() }
      });
      if (existing) return res.redirect('/admin/report-cards/terms?error=A term with this name already exists');
    }

    await term.update({
      term_name: term_name.trim(),
      display_order: parseInt(display_order, 10) || 0
    });
    res.redirect('/admin/report-cards/terms?success=Term updated successfully');
  } catch (err) {
    logger.error('Update term error', err);
    res.redirect('/admin/report-cards/terms?error=Unable to update term');
  }
}

async function toggleReportCardTerm(req, res) {
    try {
        const term = await ReportCardTerm.findOne({ where: { id: req.params.id, tenant_id: req.user.tenant_id } });
        if (!term) return res.redirect('/admin/report-cards/terms?error=Term not found');
        await term.update({ is_active: !term.is_active });
        res.redirect('/admin/report-cards/terms?success=Term status updated');
    } catch (err) {
        res.redirect('/admin/report-cards/terms?error=Unable to update term');
    }
}

async function deleteReportCardTerm(req, res) {
    try {
        const term = await ReportCardTerm.findOne({ where: { id: req.params.id, tenant_id: req.user.tenant_id } });
        if (!term) return res.redirect('/admin/report-cards/terms?error=Term not found');
        await term.destroy();
        res.redirect('/admin/report-cards/terms?success=Term deleted successfully');
    } catch (err) {
        res.redirect('/admin/report-cards/terms?error=Unable to delete term');
    }
}

async function reportCardMappingPage(req, res) {
    try {
        const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
        if (!currentSession) return res.redirect('/admin/dashboard?error=Setup Required');

        const terms = await ReportCardTerm.findAll({
            where: { tenant_id: req.user.tenant_id, is_active: true },
            order: [['display_order', 'ASC']]
        });

        const assessmentTypes = await AssessmentType.findAll({
            where: { tenant_id: req.user.tenant_id, is_active: true },
            order: [['name', 'ASC']]
        });

        const termCategories = await ReportCardTermCategory.findAll({
            where: { tenant_id: req.user.tenant_id },
            include: [
                { model: ReportCardTerm, attributes: [] },
                { model: ReportCardAssessmentMapping }
            ],
            order: [['display_order', 'ASC'], ['id', 'ASC']]
        });

        const categoriesByTerm = {}; 
        terms.forEach(t => categoriesByTerm[t.id] = []);
        termCategories.forEach(cat => {
            if (categoriesByTerm[cat.term_id]) {
                const catObj = cat.toJSON();
                catObj.mapped_assessment_ids = cat.ReportCardAssessmentMappings ? cat.ReportCardAssessmentMappings.map(m => m.assessment_type_id) : [];
                categoriesByTerm[cat.term_id].push(catObj);
            }
        });

        res.render('admin/report-cards/mapping', {
            title: 'Assessment Mapping',
            terms,
            assessmentTypes,
            categoriesByTerm,
            success: req.query.success,
            error: req.query.error
        });
    } catch (err) {
        logger.error('Report Card Mapping page error', err);
        res.redirect('/admin/report-cards?error=Unable to load mapping configuration');
    }
}

async function updateReportCardMapping(req, res) {
    logger.info('RAW BODY', req.body);

    // --- PHASE 1: PARSE & VALIDATE (BEFORE TRANSACTION) ---
    const categoriesInput = req.body.category || {};
    const categoriesData = {};
    
    for (const catId of Object.keys(categoriesInput)) {
        const cat = categoriesInput[catId];
        const termIdStr = cat.term_id;
        if (!termIdStr) continue;
        
        if (!categoriesData[termIdStr]) categoriesData[termIdStr] = {};
        categoriesData[termIdStr][catId] = cat;
    }
    
    logger.info('PARSED CATEGORIES', categoriesData);

    try {
        const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
        if (!currentSession) {
            return res.redirect('/admin/dashboard?error=Setup Required');
        }
        const terms = await ReportCardTerm.findAll({ where: { tenant_id: req.user.tenant_id }});
        const termIds = new Set(terms.map(t => t.id));

        for (const termIdStr of Object.keys(categoriesData)) {
            const termId = parseInt(termIdStr, 10);
            if (!termIds.has(termId)) continue; // Ignore malicious/stale term data

            const termCats = categoriesData[termIdStr];
            let totalWeightage = 0;

            for (const catKey of Object.keys(termCats)) {
                const catData = termCats[catKey];

                if (!catData.name || !catData.name.trim()) {
                    throw new Error(`A category is missing a name.`);
                }

                const allowedRules = ['DIRECT', 'BEST_OF', 'RAW_SUM', 'AVERAGE'];
                if (!catData.rule || !allowedRules.includes(catData.rule)) {
                    throw new Error(`Category "${catData.name.trim()}" has an invalid rule type. Allowed values are: ${allowedRules.join(', ')}.`);
                }

                const weightage = parseFloat(catData.weightage_max);
                if (isNaN(weightage) || weightage <= 0) {
                    throw new Error(`Category "${catData.name.trim()}" must have a positive weightage.`);
                }
                totalWeightage += weightage;

                const assessments = Array.isArray(catData.assessments) ? catData.assessments : (catData.assessments ? [catData.assessments] : []);

                if (assessments.length === 0) {
                    throw new Error(`Category "${catData.name.trim()}" must have at least one assessment mapped.`);
                }

                if (catData.rule === 'BEST_OF') {
                    const ruleValue = parseInt(catData.rule_value, 10);
                    if (isNaN(ruleValue) || ruleValue < 1) {
                        throw new Error(`Rule "BEST_OF" for category "${catData.name.trim()}" requires a positive Rule Value (N).`);
                    }
                    if (ruleValue > assessments.length) {
                        throw new Error(`Rule "BEST_OF ${ruleValue}" for category "${catData.name.trim()}" is invalid. The rule value (N) cannot be greater than the number of mapped assessments.`);
                    }
                }

                if (catData.rule === 'DIRECT') {
                    if (assessments.length !== 1) {
                        throw new Error(`Rule "DIRECT" for category "${catData.name.trim()}" must have exactly one assessment mapped.`);
                    }
                }
            }

            if (Object.keys(termCats).length > 0 && Math.abs(totalWeightage - 100) > 0.01) {
                const term = terms.find(t => t.id === termId);
                throw new Error(`Total weightage for term "${term.term_name}" must be exactly 100. Current total is ${totalWeightage}.`);
            }
        }
    } catch (validationError) {
        logger.warn('Report Card Mapping Validation Failed:', { error: validationError.message, tenantId: req.user.tenant_id });
        return res.redirect(`/admin/report-cards/mapping?error=${encodeURIComponent(validationError.message)}`);
    }

    // --- PHASE 2: PERSIST (AFTER VALIDATION) ---
    const transaction = await sequelize.transaction();
    try {
        const currentSession = await getOrCreateCurrentSession(req.user.tenant_id, transaction);
        const terms = await ReportCardTerm.findAll({ where: { tenant_id: req.user.tenant_id }, transaction });
        const termIds = terms.map(t => t.id);

        // Now it's safe to destroy
        await ReportCardAssessmentMapping.destroy({
            where: { tenant_id: req.user.tenant_id, term_id: { [Op.in]: termIds } },
            transaction
        });
        await ReportCardTermCategory.destroy({
            where: { tenant_id: req.user.tenant_id, term_id: { [Op.in]: termIds } },
            transaction
        });

        for (const termIdStr of Object.keys(categoriesData)) {
            const termId = parseInt(termIdStr, 10);
            if (!termIds.includes(termId)) continue;
            
            const termCats = categoriesData[termIdStr];
            let displayOrder = 1;

            for (const catKey of Object.keys(termCats)) {
                const catData = termCats[catKey];
                
                logger.info('CATEGORY CREATE PAYLOAD', catData);

                const newCat = await ReportCardTermCategory.create({
                    tenant_id: req.user.tenant_id,
                    term_id: termId,
                    category_name: catData.name.trim(),
                    calculation_rule: catData.rule,
                    rule_value: (catData.rule === 'BEST_OF') ? parseInt(catData.rule_value, 10) : null,
                    weightage_max: parseFloat(catData.weightage_max),
                    display_order: displayOrder++
                }, { transaction });

                const assessments = Array.isArray(catData.assessments) ? catData.assessments : (catData.assessments ? [catData.assessments] : []);
                if (assessments.length > 0) {
                    const toInsertMappings = assessments.map(typeIdStr => {
                        const typeId = parseInt(typeIdStr, 10);
                        if (isNaN(typeId)) return null;
                        return {
                            tenant_id: req.user.tenant_id,
                            term_id: termId,
                            term_category_id: newCat.id,
                            assessment_type_id: typeId
                        };
                    }).filter(Boolean);
                    
                    logger.info('MAPPING CREATE PAYLOAD', toInsertMappings);

                    if (toInsertMappings.length > 0) {
                        await ReportCardAssessmentMapping.bulkCreate(toInsertMappings, { transaction });
                    }
                }
            }
        }

        await transaction.commit();
        res.redirect('/admin/report-cards/mapping?success=Assessment mapping updated successfully');
    } catch (err) {
        await transaction.rollback();
        logger.error('Update mapping error', err);
        res.redirect('/admin/report-cards/mapping?error=Unable to update assessment mapping. A server error occurred.');
    }
}

module.exports = {
  dashboard,
  classesPage,
  createClass,
  deleteClass,
  assessmentTypesPage,
  createAssessmentType,
  updateAssessmentType,
  toggleAssessmentType,
  deleteAssessmentType,
  subjectsPage,
  createSubject,
  deleteSubject,
  importStudentsPage,
  downloadSampleCsv,
  validateStudentsCsv,
  executeStudentsImport,
  studentsPage,
  createStudent,
  deleteStudent,
  newTestPage,
  createTest,
  testsPage,
  publishTest,
  editTestPage,
  updateTest,
  deleteTest,
  resultsPage,
  performancePage,
  promotionsWizardPage,
  fetchClassStudents,
  executePromotion,
  resetPassword,
  setCurrentSession,
  createSession,
  classTestRecordsPage,
  createClassTestRecord,
  editClassTestPage,
  updateClassTestRecord,
  searchQuestionBank,
  getQuestionsLockStatus,
  exportClassTestCsv,
  settingsPage,
  updateSettings,
  reportCardsPage,
  reportCardTermsPage,
  createReportCardTerm,
  updateReportCardTerm,
  toggleReportCardTerm,
  deleteReportCardTerm,
  reportCardMappingPage,
  updateReportCardMapping
};
