const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { sequelize, User, Class, SubjectMaster, Test, Question, TestQuestion, Result, AcademicSession, TestClass, AssessmentType, AttendanceSummary } = require('../models');
const logger = require('../utils/logger');
const { getActionableInsights } = require('../utils/analytics');
const { getClasses } = require('../services/classService');
const subjectAccess = require('../utils/subjectAccess');
const auditLogger = require('../utils/auditLogger');
const performanceService = require('../services/performanceService');
const attendanceAnalyticsService = require('../services/attendanceAnalyticsService');

async function getTeacherWithSubjects(userId) {
  return subjectAccess.getUserWithAssignedSubjects(userId);
}

async function dashboard(req, res) {
  const currentUser = await getTeacherWithSubjects(req.user.id);
  const teacherFilter = getTeacherFilter(currentUser);
  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  const sessionFilter = currentSession ? { session_id: currentSession.id } : {};
  const sessionResultFilter = currentSession ? { historical_session_name: currentSession.session_name } : {};

  const [onlineTestsCount, classTestsCount, totalAttempts, activeTestsCount, recentResults] = await Promise.all([
    Test.scope('examOnly').count({ where: { ...teacherFilter, tenant_id: req.user.tenant_id, type: 'online_test', ...sessionFilter } }),
    Test.scope('examOnly').count({ where: { ...teacherFilter, tenant_id: req.user.tenant_id, type: 'class_test', ...sessionFilter } }),
    Result.scope('examOnly').count({
      where: { tenant_id: req.user.tenant_id, ...sessionResultFilter },
      include: [{ model: Test, where: { ...teacherFilter, ...sessionFilter }, attributes: [] }]
    }),
    Test.scope('examOnly').count({ 
      where: { 
        ...teacherFilter, 
        tenant_id: req.user.tenant_id,
        type: 'online_test',
        start_time: { [Op.lte]: new Date() },
        end_time: { [Op.gt]: new Date() }, 
        ...sessionFilter 
      } 
    }),
    Result.scope('examOnly').findAll({
      where: { status: { [Op.in]: ['submitted', 'expired'] }, ...sessionResultFilter },
      include: [
        { model: Test, where: { ...teacherFilter, tenant_id: req.user.tenant_id }, attributes: ['title', 'type'], include: [{ model: AssessmentType, attributes: ['name'] }] },
        { model: User, attributes: ['name'] }
      ],
      order: [['end_time', 'DESC']],
      limit: 5
    })
  ]);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const testsEndingToday = await Test.scope('examOnly').findAll({
    where: {
      ...teacherFilter,
      tenant_id: req.user.tenant_id,
      type: 'online_test',
      end_time: { [Op.between]: [startOfToday, endOfToday] },
      ...sessionFilter
    },
    attributes: ['title', 'end_time'],
    include: [{ model: AssessmentType, attributes: ['name'] }]
  });

  res.render('teacher/dashboard', {
    title: 'Teacher Dashboard',
    currentUser: req.user,
    currentSession,
    onlineTestsCount,
    classTestsCount,
    totalAttempts,
    activeTestsCount,
    recentResults,
    testsEndingToday,
    success: req.query.success,
    error: req.query.error
  });
}

async function testsPage(req, res) {
  const currentUser = await getTeacherWithSubjects(req.user.id);
  const teacherFilter = getTeacherFilter(currentUser);
  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { ...subjectAccess.assignedSubjectWhere(currentUser), tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });
  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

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
  if (Object.keys(teacherFilter).length > 0) {
    andConditions.push(teacherFilter);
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

  // Sort: Editable tests first (0 attempts and owned by user), then Locked tests
  const sortedTests = [
    ...testsWithAttempts.filter(t => t.attemptCount === 0 && t.teacher_id === req.user.id), 
    ...testsWithAttempts.filter(t => t.attemptCount > 0 || t.teacher_id !== req.user.id)
  ];

  res.render('teacher/tests', {
    title: 'Online Test Records',
    currentUser: req.user,
    currentSession,
    classes,
    subjects,
    assessmentTypes,
    filters: req.query,
    tests: sortedTests,
    success: req.query.success,
    error: req.query.error
  });
}

async function publishTest(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/teacher/tests?error=Invalid test ID');

  try {
    const test = await Test.scope('examOnly').findOne({ where: { id: testId, tenant_id: req.user.tenant_id } });
    const currentUser = await getTeacherWithSubjects(req.user.id);
    if (!test || !hasTeacherAccess(currentUser, test) || !['online_test', 'class_test'].includes(test.type)) {
      return subjectAccess.forbidden(res, 'Unauthorized');
    }
    if (test.teacher_id !== req.user.id) {
      return subjectAccess.forbidden(res, 'Unauthorized');
    }
    const redirectUrl = test.type === 'class_test' ? '/teacher/class-tests' : '/teacher/tests';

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
    logger.error('Teacher publish test failed', err, { userId: req.user.id, testId });
    return res.redirect('/teacher/tests?error=Unable to publish test');
  }
}

async function newTestPage(req, res) {
  const currentUser = await getTeacherWithSubjects(req.user.id);
  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  if (!currentSession) {
    return res.redirect('/teacher/dashboard?error=Setup Required: Academic Session is missing. Please contact your administrator.');
  }

  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { ...subjectAccess.assignedSubjectWhere(currentUser), tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });

  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

  res.render('teacher/create-test', {
    title: 'Create Test',
    currentSession,
    classes,
    subjects,
    assessmentTypes,
    success: req.query.success,
    error: req.query.error
  });
}

async function classTestRecordsPage(req, res) {
  const currentUser = await getTeacherWithSubjects(req.user.id);
  const teacherFilter = getTeacherFilter(currentUser);
  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id);
  const sessionFilter = currentSession ? { session_id: currentSession.id } : {};

  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { ...subjectAccess.assignedSubjectWhere(currentUser), tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });
  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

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
  if (Object.keys(teacherFilter).length > 0) {
    andConditions.push(teacherFilter);
  }

  const whereClause = { type: 'class_test', tenant_id: req.user.tenant_id, ...sessionFilter };
  if (req.query.subject_id) whereClause.subject_id = req.query.subject_id;
  if (req.query.assessment_type_id) whereClause.assessment_type_id = req.query.assessment_type_id;

  if (andConditions.length > 0) {
    whereClause[Op.and] = andConditions;
  }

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
    const testAgeDays = (new Date() - new Date(test.start_time || test.createdAt || test.created_at)) / (1000 * 60 * 60 * 24);
    const isLocked = testAgeDays > 15;
    return { ...test.toJSON(), attemptCount: attemptMap.get(test.id) || 0, isLocked };
  });

  res.render('teacher/class-test-records', {
    title: 'Class Test Records',
    currentUser: req.user,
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
    return res.redirect('/teacher/dashboard?error=Setup Required: Academic Session is missing. Please contact your administrator.');
  }

  try {
    const { title, subject_id, class_id, assessment_type_id, student_records, total_questions, warnings, test_date } = req.body;
    const parsedTotal = parseInt(total_questions, 10);
    const parsedWarnings = warnings || '0'; // Allow string values like "cheating" or numbers

    if (!title || !subject_id || !class_id || !assessment_type_id || !student_records || Number.isNaN(parsedTotal) || !test_date) {
      await transaction.rollback();
      return res.redirect('/teacher/class-tests?error=All fields are required');
    }

    const records = Array.isArray(student_records) ? student_records : Object.values(student_records || {});
    if (records.length === 0) {
      await transaction.rollback();
      return res.redirect('/teacher/class-tests?error=At least one student record is required');
    }

    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction });
    const testClass = await Class.findOne({ where: { id: class_id, tenant_id: req.user.tenant_id }, transaction });

    if (!subject || !testClass) {
      await transaction.rollback();
      return res.redirect('/teacher/class-tests?error=Please select a valid class and subject');
    }
    
    const currentUser = await getTeacherWithSubjects(req.user.id);
    if (!subjectAccess.canAccessSubject(currentUser, subject.id)) {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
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
        return res.redirect('/teacher/class-tests?error=Invalid student data provided');
      }

      const student = await User.findOne({ where: { id: studentId, role: 'student', tenant_id: req.user.tenant_id }, transaction });
      if (!student || student.class_id !== testClass.id) {
        await transaction.rollback();
        return res.redirect('/teacher/class-tests?error=One or more selected students do not belong to the chosen class or are invalid');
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
    
    return res.redirect('/teacher/class-tests?success=Class test records saved successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Create class test record failed', err);
    return res.redirect('/teacher/class-tests?error=Unable to save class test records');
  }
}

async function createTest(req, res) {
  const transaction = await sequelize.transaction();

  const currentSession = await getOrCreateCurrentSession(req.user.tenant_id, transaction);
  if (!currentSession) {
    await transaction.rollback();
    return res.redirect('/teacher/dashboard?error=Setup Required: Academic Session is missing. Please contact your administrator.');
  }

  try {
    const { title, subject_id, duration, start_time, end_time, tz_offset, assessment_type_id } = req.body;

    const questions = normalizeQuestions(req.body.questions);

    const offsetMinutes = Number.isFinite(Number(tz_offset)) ? parseInt(tz_offset, 10) : null;
    
    const class_ids = req.body.class_ids ? (Array.isArray(req.body.class_ids) ? req.body.class_ids : [req.body.class_ids]) : (req.body.class_id ? (Array.isArray(req.body.class_id) ? req.body.class_id : [req.body.class_id]) : []);
    const class_id = class_ids.length > 0 ? class_ids[0] : null;
    
    if (!title || !subject_id || !duration || !class_id || !start_time || !end_time || !assessment_type_id || questions.length === 0) {
      await transaction.rollback();
      return res.redirect('/teacher/tests/new?error=Test details, assessment type, at least one class, and at least one question are required');
    }

    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction });
    if (!subject) {
      await transaction.rollback();
      return res.redirect('/teacher/tests/new?error=Please select a valid subject');
    }
    
    if (class_ids.length > 0) {
      const validClasses = await Class.count({ where: { id: { [Op.in]: class_ids }, tenant_id: req.user.tenant_id }, transaction });
      if (validClasses !== class_ids.length) {
        await transaction.rollback();
        return res.redirect('/teacher/tests/new?error=One or more selected classes are invalid or unauthorized');
      }
    }

    const currentUser = await getTeacherWithSubjects(req.user.id);
    if (!subjectAccess.canAccessSubject(currentUser, subject.id)) {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
    }

    const unauthorizedQuestionId = await findUnauthorizedQuestionId(questions, currentUser, transaction);
    if (unauthorizedQuestionId) {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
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
        const existingQuestion = await Question.findOne({ where: { id: existingQuestionId, tenant_id: req.user.tenant_id }, transaction });
        if (existingQuestion) {
          await existingQuestion.update(questionPayload, { transaction });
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
    
    return res.redirect('/teacher/dashboard?success=Test created successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Teacher create test failed', err);
    return res.redirect('/teacher/tests/new?error=Unable to create test');
  }
}

async function editTestPage(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/teacher/tests?error=Invalid test ID');
  const test = await Test.findOne({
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
  const currentUser = await getTeacherWithSubjects(req.user.id);
  if (!hasTeacherAccess(currentUser, test)) {
    return subjectAccess.forbidden(res, 'Unauthorized');
  }

  if (test.TestQuestions) {
    test.Questions = test.TestQuestions.map(tq => fixLegacyUrls(tq.Question.get({ plain: true })));
    test.dataValues.Questions = test.Questions;
  }

  const attempts = await Result.scope('examOnly').count({ where: { test_id: test.id } });
  const isLocked = (test.type === 'online_test' && attempts > 0) || (test.teacher_id !== req.user.id);

  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { ...subjectAccess.assignedSubjectWhere(currentUser), tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });

  const selectedClassIds = test.TestClasses && test.TestClasses.length > 0 ? test.TestClasses.map(tc => tc.class_id) : [test.class_id];

  const assessmentTypes = await AssessmentType.findAll({ where: { tenant_id: req.user.tenant_id, is_active: true }, order: [['name', 'ASC']] });

  res.render('teacher/edit-test', {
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

async function editClassTestPage(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/teacher/class-tests?error=Invalid test ID');
  const test = await Test.findOne({ where: { id: testId, tenant_id: req.user.tenant_id }, include: [{ model: AssessmentType, attributes: ['name'] }] });
  const currentUser = await getTeacherWithSubjects(req.user.id);
  if (!hasTeacherAccess(currentUser, test) || test.type !== 'class_test') {
    return subjectAccess.forbidden(res, 'Unauthorized');
  }

  if (test.teacher_id !== req.user.id) {
    return res.redirect('/teacher/class-tests?error=Access denied: You can only edit class test records you created');
  }
    
    const testAgeDays = (new Date() - new Date(test.start_time || test.createdAt || test.created_at)) / (1000 * 60 * 60 * 24);
    if (testAgeDays > 15) {
      return res.redirect('/teacher/class-tests?error=Access denied: Editing is locked 15 days after the test date. Please contact an Admin.');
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

  const selectedClassIds = [test.class_id];
  const classes = await getClasses(req.user.tenant_id, { includeInactive: true });
  const subjects = await SubjectMaster.findAll({ where: { ...subjectAccess.assignedSubjectWhere(currentUser), tenant_id: req.user.tenant_id }, order: [['subject_name', 'ASC']] });
  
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

  res.render('teacher/edit-class-test', {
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
  if (isNaN(testId)) return res.redirect('/teacher/class-tests?error=Invalid test ID');
  const transaction = await sequelize.transaction();
  try {
    const test = await Test.findOne({ where: { id: testId, tenant_id: req.user.tenant_id }, transaction });
    const currentUser = await getTeacherWithSubjects(req.user.id);
    if (!hasTeacherAccess(currentUser, test) || test.type !== 'class_test') {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
    }

    if (test.teacher_id !== req.user.id) {
      await transaction.rollback();
      return res.redirect('/teacher/class-tests?error=Access denied: You can only edit class test records you created');
    }

    const testAgeDays = (new Date() - new Date(test.start_time || test.createdAt || test.created_at)) / (1000 * 60 * 60 * 24);
    if (testAgeDays > 15) {
      await transaction.rollback();
      return res.redirect('/teacher/class-tests?error=Access denied: Editing is locked 15 days after the test date. Please contact an Admin.');
    }

    const { title, subject_id, class_id, assessment_type_id, student_records, total_questions, warnings, test_date } = req.body;
    const parsedTotal = parseInt(total_questions, 10);
    const parsedWarnings = warnings || '0';
    if (!title || !subject_id || !class_id || !assessment_type_id || !student_records || Number.isNaN(parsedTotal) || !test_date) {
      await transaction.rollback();
      return res.redirect(`/teacher/class-tests/${test.id}/edit?error=All fields are required`);
    }
    const records = Array.isArray(student_records) ? student_records : Object.values(student_records || {});
    if (records.length === 0) {
      await transaction.rollback();
      return res.redirect(`/teacher/class-tests/${test.id}/edit?error=At least one student record is required`);
    }
    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction });
    const testClass = await Class.findOne({ where: { id: class_id, tenant_id: req.user.tenant_id }, transaction });
    if (!subject || !testClass) {
      await transaction.rollback();
      return res.redirect(`/teacher/class-tests/${test.id}/edit?error=Please select a valid class and subject`);
    }

    if (!subjectAccess.canAccessSubject(currentUser, subject.id)) {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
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
      if (!studentId || Number.isNaN(score)) { await transaction.rollback(); return res.redirect(`/teacher/class-tests/${test.id}/edit?error=Invalid student data provided`); }
      const student = await User.findOne({ where: { id: studentId, role: 'student', tenant_id: req.user.tenant_id }, transaction });
      if (!student || student.class_id !== testClass.id) { await transaction.rollback(); return res.redirect(`/teacher/class-tests/${test.id}/edit?error=One or more selected students do not belong to the chosen class`); }
      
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
    
    return res.redirect('/teacher/class-tests?success=Class test records updated successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Update class test record failed', err);
    return res.redirect(`/teacher/class-tests/${req.params.id}/edit?error=Unable to update class test records`);
  }
}

async function updateTest(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.redirect('/teacher/tests?error=Invalid test ID');
  const transaction = await sequelize.transaction();

  try {
    const test = await Test.findOne({
        where: { id: testId, tenant_id: req.user.tenant_id },
        include: [{
            model: TestQuestion,
            include: [{
              model: Question,
              attributes: { exclude: [] }
            }]
        }],
        transaction });
    const currentUser = await getTeacherWithSubjects(req.user.id);
    if (!hasTeacherAccess(currentUser, test)) {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
    }

    if (test.teacher_id !== req.user.id) {
      await transaction.rollback();
      return res.redirect('/teacher/tests?error=Access denied: You can only edit tests you created');
    }

    const attempts = await Result.scope('examOnly').count({ where: { test_id: test.id }, transaction });
    if (test.type === 'online_test' && attempts > 0) {
      await transaction.rollback();
      return res.redirect('/teacher/tests?error=Cannot edit a test that already has student attempts');
    }

    const { title, subject_id, duration, start_time, end_time, tz_offset, assessment_type_id } = req.body;

    const questions = normalizeQuestions(req.body.questions);

    const offsetMinutes = Number.isFinite(Number(tz_offset)) ? parseInt(tz_offset, 10) : null;
    
    const class_ids = req.body.class_ids ? (Array.isArray(req.body.class_ids) ? req.body.class_ids : [req.body.class_ids]) : (req.body.class_id ? (Array.isArray(req.body.class_id) ? req.body.class_id : [req.body.class_id]) : []);
    const class_id = class_ids.length > 0 ? class_ids[0] : null;
    
    if (!title || !subject_id || !duration || !class_id || !start_time || !end_time || !assessment_type_id || questions.length === 0) {
      await transaction.rollback();
      return res.redirect(`/teacher/tests/${req.params.id}/edit?error=Test details, assessment type, at least one class, and at least one question are required`);
    }

    const subject = await SubjectMaster.findOne({ where: { id: subject_id, tenant_id: req.user.tenant_id }, transaction });
    if (!subject) {
      await transaction.rollback();
      return res.redirect(`/teacher/tests/${req.params.id}/edit?error=Please select a valid subject`);
    }
    
    if (class_ids.length > 0) {
      const validClasses = await Class.count({ where: { id: { [Op.in]: class_ids }, tenant_id: req.user.tenant_id }, transaction });
      if (validClasses !== class_ids.length) {
        await transaction.rollback();
        return res.redirect(`/teacher/tests/${req.params.id}/edit?error=One or more selected classes are invalid or unauthorized`);
      }
    }

    if (!subjectAccess.canAccessSubject(currentUser, subject.id)) {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
    }

    const unauthorizedQuestionId = await findUnauthorizedQuestionId(questions, currentUser, transaction);
    if (unauthorizedQuestionId) {
      await transaction.rollback();
      return subjectAccess.forbidden(res, 'Unauthorized');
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
        await Question.update(questionPayload, { where: { id: existingQuestionId, tenant_id: req.user.tenant_id }, transaction });
      }
    }

    const incomingQuestionIds = questions.map(q => q.id).filter(id => id !== null);

    const existingMappings = await TestQuestion.findAll({ where: { test_id: test.id }, transaction });
    const existingMap = new Map(existingMappings.map(m => [m.question_id, m]));

    const toCreate = [];
    const toUpdate = [];

    incomingQuestionIds.forEach((qid, index) => {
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
    
    return res.redirect('/teacher/tests?success=Test updated successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Teacher update test failed', err);
    return res.redirect(`/teacher/tests/${req.params.id}/edit?error=Unable to update test`);
  }
}

async function searchQuestionBank(req, res) {
  try {
    const { query, class_id, subject_id, question_type } = req.query;
    const where = { tenant_id: req.user.tenant_id };
    const currentUser = await getTeacherWithSubjects(req.user.id);

    if (subject_id && !subjectAccess.canAccessSubject(currentUser, subject_id)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (query) {
      where.question = { [Op.like]: `%${query}%` };
    }
    if (question_type) {
      where.question_type = question_type;
    }
    Object.assign(where, subjectAccess.teacherQuestionWhere(currentUser));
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
    logger.error('Teacher search Question Bank error', err);
    res.status(500).json({ error: 'Failed to search questions' });
  }
}

async function getQuestionsLockStatus(req, res) {
  try {
    const { questionIds } = req.body;
    if (!questionIds || !Array.isArray(questionIds) || questionIds.length === 0) {
      return res.json({ lockedIds: [] });
    }
    const currentUser = await getTeacherWithSubjects(req.user.id);
    const unauthorizedQuestionId = await findUnauthorizedQuestionId(
      questionIds.map(id => ({ id })),
      currentUser
    );
    if (unauthorizedQuestionId) {
      return res.status(403).json({ error: 'Unauthorized', lockedIds: [] });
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
    logger.error('Teacher getQuestionsLockStatus error', err);
    res.status(500).json({ error: 'Failed to fetch lock status', lockedIds: [] });
  }
}

async function resultsPage(req, res) {
  return res.redirect('/teacher/performance');
}

async function performancePage(req, res) {
  const currentUser = await getTeacherWithSubjects(req.user.id);
  const query = req.query || {};
  const tab = query.tab ? String(query.tab).trim() : 'top_performers';
  const session_name = query.session_name ? String(query.session_name).trim() : null;
  let subject = query.subject ? String(query.subject).trim() : null;
  const start_date = query.start_date ? String(query.start_date).trim() : null;
  const end_date = query.end_date ? String(query.end_date).trim() : null;
  const student_id = query.student_id ? parseInt(query.student_id, 10) : null;
  let class_id = query.class_id ? parseInt(query.class_id, 10) : null;
  const status = query.status ? String(query.status).trim() : null;
  const test_id = query.test_id ? parseInt(query.test_id, 10) : null;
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
      if (!subjectAccess.canAccessTest(currentUser, test)) {
        return subjectAccess.forbidden(res, 'Unauthorized');
      }
      if (!class_id) class_id = test.class_id;
      if (!session_name && test.session_id) {
        const tSess = await AcademicSession.findOne({ where: { id: test.session_id, tenant_id: req.user.tenant_id } });
        if (tSess) activeSession = tSess.session_name;
      }
    }
  }

  const targetSessionObj = await AcademicSession.findOne({ where: { session_name: activeSession, tenant_id: req.user.tenant_id } });
  const targetSessionId = targetSessionObj ? targetSessionObj.id : null;

  // Dynamically derive available subjects based on selected class and student
  const subjectWhere = getTeacherFilter(currentUser);
  subjectWhere.is_published = true;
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

  // Reset selected subject if it is no longer valid
  if (subject && !availableSubjects.includes(subject)) {
    subject = '';
  }

  // Handle different tab logic
  let where = { tenant_id: req.user.tenant_id, status: { [Op.in]: ['submitted', 'expired'] } };
  if (activeSession) where.historical_session_name = activeSession;
  let studentsWhere = { role: 'student', tenant_id: req.user.tenant_id };
  let targetClassId = class_id;

  const tFilter = getTeacherFilter(currentUser);
  Object.assign(where, getTeacherResultFilter(currentUser));

  let results = [];
  let notAttemptedStudents = [];
  let attemptedStudents = [];
  let summaryStats = {};
  
  const resultAttributes = selectedTestId ? undefined : { exclude: ['answers_json', 'question_order_json'] };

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
      { model: Test, where: { ...tFilter, is_published: true, tenant_id: req.user.tenant_id }, attributes: ['class_id'] },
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

  const resultOrder = [['end_time', 'DESC']];

  if (tab === 'class_records' && selectedTestId) {
    // For test records, get all results for the selected test
    results = await Result.scope('examOnly').findAll({
      where,
      attributes: resultAttributes,
      include: [
        { model: User, attributes: ['id', 'name', 'roll_number'], include: [{ model: Class, attributes: ['id', 'class_name'] }] },
        { model: Test, where: { ...tFilter, is_published: true }, attributes: ['id', 'title', 'subject', 'class_id', 'type'] }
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
        { model: Test, where: { ...tFilter, is_published: true }, attributes: ['id', 'title', 'subject', 'class_id', 'type'] }
      ],
      order: resultOrder
    });

    const expiredTestWhere = { ...tFilter, ...require('../utils/testLifecycle').publishedStudentTestWhere(), tenant_id: req.user.tenant_id, end_time: { [Op.lt]: new Date() }, type: { [Op.in]: ['online_test', 'class_test'] } };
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

  if (tFilter[Op.or]) {
    testWhere[Op.or] = tFilter[Op.or];
  } else if (tFilter.subject_id) {
    testWhere.subject_id = tFilter.subject_id;
  } else if (tFilter.teacher_id) {
    testWhere.teacher_id = tFilter.teacher_id;
  }

  allTests = await Test.scope('examOnly').findAll({
    where: testWhere,
    attributes: ['id', 'title', 'class_id', 'subject', 'type'],
    order: [['created_at', 'DESC']],
    raw: true
  });

  const sessions = await AcademicSession.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['session_name', 'DESC']] });

  // Get selected test title if a purpose-specific tab allows test filtering.
  let selectedTestTitle = '';
  if (selectedTestId) {
    const selectedTest = allTests.find(test => test.id == selectedTestId);
    if (selectedTest) {
      selectedTestTitle = selectedTest.title;
    }
  }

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

  const actionableInsights = await getActionableInsights(finalResultsForAnalytics, notAttemptedStudents, selectedTestId, req.user.id);

  res.render('teacher/performance', {
    title: 'Performance Analytics',
    results,
    students,
    attemptedStudents: attemptedStudents || [],
    notAttemptedStudents: notAttemptedStudents || [],
    subjects: availableSubjects,
    classes,
    sessions,
    allTests,
    summaryStats,
    actionableInsights,
    selectedTestTitle,
    currentTab: tab || 'top_performers',
    filters: { subject, start_date: selectedStartDate, end_date: selectedEndDate, student_id: selectedStudentId, class_id, status, test_id: selectedTestId, session_name: activeSession },
    success: req.query.success,
    error: req.query.error
  });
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

function fixLegacyUrls(q) {
  ['image_url', 'option_a_image_url', 'option_b_image_url', 'option_c_image_url', 'option_d_image_url'].forEach(k => {
    if (q[k]) q[k] = unescapeUrl(q[k]);
  });
  return q;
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
      return {
        id: !isNaN(parsedId) ? parsedId : null,
        question_id: row.question_id ? parseInt(row.question_id, 10) : null,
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

async function findUnauthorizedQuestionId(questions, currentUser, transaction = null) {
  const questionIds = [...new Set(questions
    .map(q => q.question_id || q.id)
    .filter(id => id !== null && id !== undefined)
    .map(id => parseInt(id, 10))
    .filter(id => !Number.isNaN(id)))];

  if (questionIds.length === 0) return null;

  const existingQuestions = await Question.findAll({
    where: { id: { [Op.in]: questionIds }, tenant_id: currentUser.tenant_id },
    attributes: ['id', 'subject_id'],
    transaction
  });
  const questionById = new Map(existingQuestions.map(question => [question.id, question]));

  for (const questionId of questionIds) {
    const question = questionById.get(questionId);
    if (!question || !subjectAccess.canAccessSubject(currentUser, question.subject_id)) {
      return questionId;
    }
  }

  return null;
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

function formatLocalDatetime(value) {
  if (!value) return '';
  const date = new Date(value);
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getTeacherFilter(currentUser) {
  return subjectAccess.teacherTestWhere(currentUser);
}

function getTeacherResultFilter(currentUser) {
  return subjectAccess.teacherResultWhere(currentUser);
}

function hasTeacherAccess(currentUser, test) {
  return subjectAccess.canAccessTest(currentUser, test);
}

function parseSubjectIds(currentUser) {
  return subjectAccess.parseSubjectIds(currentUser);
}

function parseSubjectNames(currentUser) {
  return subjectAccess.parseSubjectNames(currentUser);
}

async function exportClassTestCsv(req, res) {
  const testId = parseInt(req.params.id, 10);
  if (isNaN(testId)) return res.status(400).json({ error: 'Invalid test ID' });

  try {
    const test = await Test.findOne({ where: { id: testId, tenant_id: req.user.tenant_id } });
    const currentUser = await getTeacherWithSubjects(req.user.id);
    
    if (!test || test.type !== 'class_test' || !hasTeacherAccess(currentUser, test)) {
      return res.status(403).json({ error: 'Unauthorized or test not found' });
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
    logger.error('Teacher export CSV failed', err);
    return res.status(500).json({ error: 'Unable to export CSV' });
  }
}

module.exports = {
  dashboard,
  testsPage,
  newTestPage,
  createTest,
  publishTest,
  classTestRecordsPage,
  createClassTestRecord,
  editTestPage,
  updateTest,
  resultsPage,
  performancePage,
  editClassTestPage,
  updateClassTestRecord,
  searchQuestionBank,
  getQuestionsLockStatus,
  exportClassTestCsv
};
