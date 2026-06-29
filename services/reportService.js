const { Op } = require('sequelize');
const { sequelize, User, Class, Test, Result, TestQuestion, TestClass, AttendanceSummary, AcademicSession } = require('../models');
const performanceService = require('./performanceService');
const testLifecycle = require('../utils/testLifecycle');
const { getAcademicGrade, getPerformanceBand } = require('../utils/reportHelpers');
const attendanceAnalyticsService = require('./attendanceAnalyticsService');

/**
 * Extracts data necessary for generating a Student Performance Report, leveraging
 * the existing in-memory calculations from performanceService to ensure accuracy.
 */
async function generateStudentReport(tenantId, filters, userScope, testScope) {
  const class_id = filters.class_id ? parseInt(filters.class_id, 10) : null;
  const student_id = filters.student_id ? parseInt(filters.student_id, 10) : null;
  const { period, subject, start_date, end_date } = filters;
  
  let classCondition = {};
  if (class_id) {
    const testClassRecords = await TestClass.findAll({ where: { class_id: class_id }, attributes: ['test_id'] });
    const assignedTestIds = testClassRecords.map(tc => tc.test_id);
    classCondition = {
      [Op.or]: [
        { class_id: class_id },
        { id: { [Op.in]: assignedTestIds.length > 0 ? assignedTestIds : [-1] } }
      ]
    };
  }

  let where = { tenant_id: tenantId, user_id: student_id, status: { [Op.in]: ['submitted', 'expired'] }, ...userScope };
  if (period) where.historical_session_name = period;
  
  if (subject) {
    where['$Test.subject$'] = Array.isArray(subject) ? { [Op.in]: subject } : subject;
  }

  if (start_date || end_date) {
    where.end_time = { ...where.end_time };
    if (start_date) where.end_time[Op.gte] = new Date(start_date);
    if (end_date) where.end_time[Op.lte] = new Date(end_date + 'T23:59:59.999Z');
  }

  const testWhere = { is_published: true, ...testScope, ...classCondition };

  const results = await Result.scope('examOnly').findAll({
    where,
    include: [
      { model: User, attributes: ['id', 'name', 'roll_number'], include: [{ model: Class, attributes: ['id', 'class_name'] }] },
      { model: Test, where: testWhere, attributes: ['id', 'title', 'subject', 'class_id', 'type'] }
    ],
    order: [['end_time', 'DESC']]
  });

  const now = new Date();
  const expiredTestWhere = { 
    ...testLifecycle.publishedStudentTestWhere(), 
    tenant_id: tenantId, 
    end_time: { [Op.lt]: now }, 
    type: { [Op.in]: ['online_test', 'class_test'] },
    ...testScope,
    ...classCondition
  };
  if (subject) expiredTestWhere.subject = Array.isArray(subject) ? { [Op.in]: subject } : subject;
  if (period) expiredTestWhere.session_id = (await sequelize.models.AcademicSession.findOne({ where: { session_name: period, tenant_id: tenantId } }))?.id || null;
  
  if (start_date || end_date) {
    if (start_date) expiredTestWhere.end_time[Op.gte] = new Date(start_date);
    if (end_date) {
      const parsedEnd = new Date(end_date + 'T23:59:59.999Z');
      if (parsedEnd < now) {
         expiredTestWhere.end_time[Op.lte] = parsedEnd;
         delete expiredTestWhere.end_time[Op.lt]; // Remove lt since lte is stricter bounds
      }
    }
  }

  const expiredTests = await Test.scope('examOnly').findAll({
    where: expiredTestWhere,
    include: [{ model: TestQuestion, attributes: [] }],
    attributes: ['id', 'title', 'subject', 'end_time', [sequelize.fn('COALESCE', sequelize.literal(`(SELECT MAX(total_questions) FROM results WHERE results.test_id = Test.id)`), sequelize.fn('COUNT', sequelize.col('TestQuestions.question_id'))), 'questionCount']],
    group: ['Test.id', 'Test.title', 'Test.subject', 'Test.end_time']
  });

  const students = await User.findAll({ where: { id: student_id, tenant_id: tenantId }, include: [{ model: Class, attributes: ['class_name'] }] });

  // Rely entirely on performanceService to process rankings and subject streaks
  const summaryStats = performanceService.calculateStudentAndTopPerformerStats(results, students, expiredTests, 'student_records', student_id);

  // Calculate true attempted performance accuracy for the report cards
  const validStudentResults = results.filter(r => r.score !== null && r.total_questions > 0);
  let studentAttemptedObtained = 0;
  let studentAttemptedPossible = 0;
  validStudentResults.forEach(r => {
    studentAttemptedObtained += r.score;
    studentAttemptedPossible += r.total_questions;
  });
  summaryStats.attemptedPerformance = studentAttemptedPossible > 0 ? ((studentAttemptedObtained / studentAttemptedPossible) * 100).toFixed(1) : '0.0';

  // Calculate Class Rank dynamically
  let classRank = null;
  if (class_id) {
    const classStudents = await User.findAll({ where: { class_id, role: 'student', tenant_id: tenantId, is_active: true }, attributes: ['id'] });
    const cStudentIds = classStudents.map(s => s.id);
    
    const crWhere = { tenant_id: tenantId, status: { [Op.in]: ['submitted', 'expired'] } };
    crWhere.user_id = { [Op.in]: cStudentIds.length > 0 ? cStudentIds : [-1] };
    if (period) crWhere.historical_session_name = period;
    if (start_date || end_date) {
      crWhere.end_time = { ...crWhere.end_time };
      if (start_date) crWhere.end_time[Op.gte] = new Date(start_date);
      if (end_date) crWhere.end_time[Op.lte] = new Date(end_date + 'T23:59:59.999Z');
    }

    const classResults = await Result.scope('examOnly').findAll({
      where: crWhere,
      include: [{ model: Test, where: testWhere, attributes: ['id', 'subject'] }],
      attributes: ['user_id', 'test_id', 'score', 'total_questions', 'end_time']
    });

    const crExpiredWhere = { 
      ...testLifecycle.publishedStudentTestWhere(), 
      tenant_id: tenantId, 
      end_time: { [Op.lt]: now }, 
      type: { [Op.in]: ['online_test', 'class_test'] },
      ...testScope,
      ...classCondition
    };
    if (period) crExpiredWhere.session_id = (await sequelize.models.AcademicSession.findOne({ where: { session_name: period, tenant_id: tenantId } }))?.id || null;
    if (start_date) crExpiredWhere.end_time[Op.gte] = new Date(start_date);
    if (end_date) {
      const parsedEnd = new Date(end_date + 'T23:59:59.999Z');
      if (parsedEnd < now) { crExpiredWhere.end_time[Op.lte] = parsedEnd; delete crExpiredWhere.end_time[Op.lt]; }
    }

    const classExpiredTests = await Test.scope('examOnly').findAll({
      where: crExpiredWhere,
      include: [{ model: TestQuestion, attributes: [] }],
      attributes: ['id', [sequelize.fn('COALESCE', sequelize.literal(`(SELECT MAX(total_questions) FROM results WHERE results.test_id = Test.id)`), sequelize.fn('COUNT', sequelize.col('TestQuestions.question_id'))), 'questionCount']],
      group: ['Test.id']
    });

    const sStats = {};
    classStudents.forEach(s => { sStats[s.id] = { id: s.id, obtained: 0, possible: 0, attempts: 0, latestTime: 0, latestScore: 0, attemptSet: new Set() }; });

    classResults.forEach(r => {
      if (r.score === null || r.total_questions === 0 || !sStats[r.user_id]) return;
      sStats[r.user_id].obtained += r.score;
      sStats[r.user_id].possible += r.total_questions;
      sStats[r.user_id].attempts += 1;
      sStats[r.user_id].attemptSet.add(r.test_id);
      const pct = (r.score / r.total_questions) * 100;
      const time = r.end_time ? new Date(r.end_time).getTime() : 0;
      if (time > sStats[r.user_id].latestTime) { sStats[r.user_id].latestTime = time; sStats[r.user_id].latestScore = pct; }
    });

    classExpiredTests.forEach(t => {
      const qCount = parseInt(t.get ? t.get('questionCount') : t.questionCount, 10);
      if (qCount > 0) classStudents.forEach(s => { if (!sStats[s.id].attemptSet.has(t.id)) sStats[s.id].possible += qCount; });
    });

    const ranked = Object.values(sStats).filter(s => s.attempts > 0).map(s => {
      s.overall = s.possible > 0 ? (s.obtained / s.possible) * 100 : 0;
      const totalTests = s.attemptSet.size + classExpiredTests.filter(t => !s.attemptSet.has(t.id)).length;
      s.participation = totalTests > 0 ? (s.attemptSet.size / totalTests) * 100 : 0;
      return s;
    }).sort((a, b) => { if (Math.abs(b.overall - a.overall) > 0.01) return b.overall - a.overall; if (Math.abs(b.participation - a.participation) > 0.01) return b.participation - a.participation; if (b.attempts !== a.attempts) return b.attempts - a.attempts; return b.latestScore - a.latestScore; });

    const rankIndex = ranked.findIndex(s => s.id === student_id);
    if (rankIndex !== -1) classRank = { rank: rankIndex + 1, total: ranked.length };
  }
  summaryStats.classRank = classRank;

  // Query student attendance summary (respect session and class filters)
  const sessionObj = period ? await AcademicSession.findOne({ where: { session_name: period, tenant_id: tenantId } }) : null;
  const studentAttendance = await attendanceAnalyticsService.getStudentAttendanceSummary({
    tenant_id: tenantId,
    student_id,
    session_id: sessionObj ? sessionObj.id : null,
    class_id
  });

  return {
    student: students[0],
    results,
    expiredTests,
    summaryStats,
    studentAttendance
  };
}

/**
 * Extracts data necessary for generating a Class Performance Report.
 */
async function generateClassReport(tenantId, filters, userScope, testScope) {
  const { class_id, period, start_date, end_date, subject } = filters;
  
  let classCondition = {};
  if (class_id) {
    const testClassRecords = await TestClass.findAll({ where: { class_id: class_id }, attributes: ['test_id'] });
    const assignedTestIds = testClassRecords.map(tc => tc.test_id);
    classCondition = {
      [Op.or]: [
        { class_id: class_id },
        { id: { [Op.in]: assignedTestIds.length > 0 ? assignedTestIds : [-1] } }
      ]
    };
  }

  const students = await User.findAll({ 
    where: { class_id: class_id, role: 'student', tenant_id: tenantId, is_active: true },
    include: [{ model: Class, attributes: ['id', 'class_name'] }]
  });

  students.sort((a, b) => {
    const numA = parseInt(a.roll_number, 10);
    const numB = parseInt(b.roll_number, 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA === numB ? String(a.name).localeCompare(String(b.name)) : numA - numB;
    return String(a.roll_number || '').localeCompare(String(b.roll_number || ''));
  });

  let where = { tenant_id: tenantId, status: { [Op.in]: ['submitted', 'expired'] }, ...userScope };
  if (period) where.historical_session_name = period;
  if (class_id) {
    const studentIds = students.map(s => s.id);
    where.user_id = { [Op.in]: studentIds.length > 0 ? studentIds : [-1] };
  }
  
  if (subject) {
    where['$Test.subject$'] = Array.isArray(subject) ? { [Op.in]: subject } : subject;
  }

  if (start_date || end_date) {
    where.end_time = { ...where.end_time };
    if (start_date) where.end_time[Op.gte] = new Date(start_date);
    if (end_date) where.end_time[Op.lte] = new Date(end_date + 'T23:59:59.999Z');
  }

  const testWhere = { is_published: true, ...testScope, ...classCondition };

  const results = await Result.scope('examOnly').findAll({
    where,
    include: [
      { model: User, attributes: ['id', 'name', 'roll_number'], include: [{ model: Class, attributes: ['id', 'class_name'] }] },
      { model: Test, where: testWhere, attributes: ['id', 'title', 'subject', 'class_id', 'type'] }
    ],
    order: [['end_time', 'DESC']]
  });

  const now = new Date();
  const crExpiredWhere = { 
    ...testLifecycle.publishedStudentTestWhere(), 
    tenant_id: tenantId, 
    end_time: { [Op.lt]: now }, 
    type: { [Op.in]: ['online_test', 'class_test'] },
    ...testScope,
    ...classCondition
  };
  if (period) crExpiredWhere.session_id = (await sequelize.models.AcademicSession.findOne({ where: { session_name: period, tenant_id: tenantId } }))?.id || null;
  if (subject) crExpiredWhere.subject = Array.isArray(subject) ? { [Op.in]: subject } : subject;
  
  if (start_date || end_date) {
    if (start_date) crExpiredWhere.end_time[Op.gte] = new Date(start_date);
    if (end_date) {
      const parsedEnd = new Date(end_date + 'T23:59:59.999Z');
      if (parsedEnd < now) { crExpiredWhere.end_time[Op.lte] = parsedEnd; delete crExpiredWhere.end_time[Op.lt]; }
    }
  }

  const classExpiredTests = await Test.scope('examOnly').findAll({
    where: crExpiredWhere,
    include: [{ model: TestQuestion, attributes: [] }],
    attributes: ['id', [sequelize.fn('COALESCE', sequelize.literal(`(SELECT MAX(total_questions) FROM results WHERE results.test_id = Test.id)`), sequelize.fn('COUNT', sequelize.col('TestQuestions.question_id'))), 'questionCount']],
    group: ['Test.id']
  });

  const studentStats = {};
  students.forEach(s => {
    studentStats[s.id] = { id: s.id, name: s.name, roll_number: s.roll_number, totalObtained: 0, totalPossible: 0, attemptedPossible: 0, attempts: 0, avg: 0, latestTime: 0, latestScore: 0, attemptSet: new Set() };
  });

  const subjectStats = {};
  const validResults = results.filter(r => r.score !== null && r.total_questions > 0);

  validResults.forEach(r => {
    if (studentStats[r.user_id]) {
      studentStats[r.user_id].totalObtained += r.score;
      studentStats[r.user_id].totalPossible += r.total_questions;
      studentStats[r.user_id].attemptedPossible += r.total_questions;
      studentStats[r.user_id].attempts += 1;
      studentStats[r.user_id].attemptSet.add(r.test_id);

      const pct = (r.score / r.total_questions) * 100;
      const time = r.end_time ? new Date(r.end_time).getTime() : 0;
      if (time > studentStats[r.user_id].latestTime) { 
        studentStats[r.user_id].latestTime = time; 
        studentStats[r.user_id].latestScore = pct; 
      }

      const subj = r.Test?.subject || 'Unknown';
      if (!subjectStats[subj]) subjectStats[subj] = { subject: subj, totalObtained: 0, totalPossible: 0, attempts: 0, maxScore: 0, minScore: 100, uniqueStudents: new Set() };
      
      subjectStats[subj].totalObtained += r.score;
      subjectStats[subj].totalPossible += r.total_questions;
      subjectStats[subj].attempts += 1;
      subjectStats[subj].uniqueStudents.add(r.user_id);
      
      if (pct > subjectStats[subj].maxScore) subjectStats[subj].maxScore = pct;
      if (pct < subjectStats[subj].minScore) subjectStats[subj].minScore = pct;
    }
  });

  classExpiredTests.forEach(t => {
    const qCount = parseInt(t.get ? t.get('questionCount') : t.questionCount, 10);
    if (qCount > 0) {
      students.forEach(s => {
        if (!studentStats[s.id].attemptSet.has(t.id)) {
          studentStats[s.id].totalPossible += qCount;
        }
      });
    }
  });

  const allClassTestIds = new Set([...validResults.map(r => r.test_id), ...classExpiredTests.map(t => t.id)]);
  const totalAssessments = allClassTestIds.size;

  const rankings = Object.values(studentStats)
    .filter(s => s.attempts > 0)
    .map(s => { 
      s.avg = s.totalPossible > 0 ? (s.totalObtained / s.totalPossible) * 100 : 0; 
      s.attemptedAvg = s.attemptedPossible > 0 ? (s.totalObtained / s.attemptedPossible) * 100 : 0; 
      const sTotalTests = s.attemptSet.size + classExpiredTests.filter(t => !s.attemptSet.has(t.id)).length;
      s.participationPct = sTotalTests > 0 ? (s.attemptSet.size / sTotalTests) * 100 : 0;
      return s; 
    })
    .sort((a, b) => { 
      if (Math.abs(b.avg - a.avg) > 0.01) return b.avg - a.avg; 
      if (Math.abs(b.participationPct - a.participationPct) > 0.01) return b.participationPct - a.participationPct; 
      if (b.attempts !== a.attempts) return b.attempts - a.attempts; 
      return b.latestScore - a.latestScore; 
    });

  const gradeCounts = { 'Outstanding': 0, 'Excellent': 0, 'Very Good': 0, 'Good': 0, 'Average': 0, 'Needs Work': 0, 'At Risk': 0 };
  rankings.forEach((s, idx) => {
      s.rank = idx + 1;
      s.gradeObj = getPerformanceBand(s.avg);
      if (gradeCounts[s.gradeObj.grade] !== undefined) gradeCounts[s.gradeObj.grade]++;
  });

  const consistentStudents = [...rankings].sort((a, b) => {
    if (Math.abs(b.participationPct - a.participationPct) > 0.01) {
      return b.participationPct - a.participationPct;
    }
    return b.avg - a.avg;
  });

  const subjects = Object.values(subjectStats).map(s => {
      s.avg = s.totalPossible > 0 ? (s.totalObtained / s.totalPossible) * 100 : 0;
      s.participationRate = students.length > 0 ? (s.uniqueStudents.size / students.length) * 100 : 0;
      if (s.attempts === 0) s.minScore = 0;
      s.gradeObj = getAcademicGrade(s.avg);
      return s;
  }).sort((a, b) => b.avg - a.avg);

  const overallClassObtained = Object.values(studentStats).reduce((sum, s) => sum + s.totalObtained, 0);
  const overallClassPossible = Object.values(studentStats).reduce((sum, s) => sum + s.totalPossible, 0);
  const overallPerformance = overallClassPossible > 0 ? ((overallClassObtained / overallClassPossible) * 100).toFixed(1) : '0.0';

  const participantObtained = validResults.reduce((sum, r) => sum + r.score, 0);
  const participantPossible = validResults.reduce((sum, r) => sum + r.total_questions, 0);
  const participantAverage = participantPossible > 0 ? ((participantObtained / participantPossible) * 100).toFixed(1) : '0.0';

  const attempted = rankings.length;

  // Query class attendance summaries (respect session and class filters)
  const sessionObj = period ? await AcademicSession.findOne({ where: { session_name: period, tenant_id: tenantId } }) : null;
  const classAttendance = await attendanceAnalyticsService.getClassAttendanceSummary({
    tenant_id: tenantId,
    class_id,
    session_id: sessionObj ? sessionObj.id : null
  });

  return {
    results,
    students,
    summaryStats: {
      totalStudents: students.length,
      attempted,
      notAttempted: students.length - attempted,
      overallPerformance,
      participantAverage,
      participationRate: students.length > 0 ? ((attempted / students.length) * 100).toFixed(1) : '0.0',
      gradeCounts,
      bestSubject: subjects.length > 0 ? subjects[0].subject : '-',
      weakestSubject: subjects.length > 0 ? subjects[subjects.length - 1].subject : '-',
      totalAssessments
    },
    rankings,
    consistentStudents: consistentStudents.slice(0, 10),
    topPerformers: rankings.slice(0, 10),
    subjects,
    classAttendance
  };
}

module.exports = { generateStudentReport, generateClassReport };