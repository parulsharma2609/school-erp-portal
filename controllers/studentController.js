const { Op, Sequelize } = require('sequelize');
const { sequelize, Test, Question, TestQuestion, Result, AcademicSession, User, Class, TestClass, AssessmentType, AttendanceSummary } = require('../models');
const logger = require('../utils/logger');
const subjectAccess = require('../utils/subjectAccess');
const testLifecycle = require('../utils/testLifecycle');
const { formatDateTime } = require('../utils/dateTime');
const performanceService = require('../services/performanceService');
const attendanceAnalyticsService = require('../services/attendanceAnalyticsService');

function fixLegacyUrls(q) {
  ['image_url', 'option_a_image_url', 'option_b_image_url', 'option_c_image_url', 'option_d_image_url'].forEach(k => {
    if (q[k]) q[k] = String(q[k]).replace(/&#x2F;/g, '/').replace(/&amp;/g, '&');
  });
  return q;
}

async function dashboard(req, res) {
  try {
    const currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id } });
    const sessionFilter = currentSession ? { session_id: currentSession.id } : {};
    
    const testClasses = await TestClass.findAll({ where: { class_id: req.user.class_id }, attributes: ['test_id'] });
    const assignedTestIds = testClasses.map(tc => tc.test_id);
    const classCondition = {
      [Op.or]: [
        { class_id: req.user.class_id },
        { id: { [Op.in]: assignedTestIds.length > 0 ? assignedTestIds : [-1] } }
      ]
    };
    
    const baseTestWhere = { ...classCondition, tenant_id: req.user.tenant_id, type: 'online_test', ...testLifecycle.publishedStudentTestWhere(), ...sessionFilter };
    
    const resultWhere = { user_id: req.user.id };
    if (currentSession) resultWhere.historical_session_name = currentSession.session_name;

    // 1. Fetch all student results
    const results = await Result.scope('examOnly').findAll({
      where: resultWhere,
      include: [{ 
        model: Test, 
        where: testLifecycle.publishedStudentTestWhere(), 
        attributes: ['id', 'type', 'title', 'subject', 'end_time', 'duration'],
        include: [{ model: AssessmentType, attributes: ['name'] }]
      }],
      order: [['end_time', 'DESC']]
    });
    
    const attemptedTestIds = new Set(results.map(r => r.test_id));
    const uniqueAttemptedTestIds = [...attemptedTestIds];
    const attemptedCount = uniqueAttemptedTestIds.length;
    
    // Stats Calculation
    let totalObtained = 0, totalPossible = 0, subjectStats = {};
    let latestScore = null, previousScore = null;
    
    const validResults = results.filter(r => r.score !== null && r.total_questions > 0);
    validResults.forEach((r, idx) => {
      totalObtained += r.score;
      totalPossible += r.total_questions;
      const subj = r.Test?.subject || 'Unknown';
      if (!subjectStats[subj]) subjectStats[subj] = { obtained: 0, possible: 0, attempts: 0, totalTests: 0, latestScore: 0, latestTime: 0 };
      subjectStats[subj].obtained += r.score;
      subjectStats[subj].possible += r.total_questions;
      subjectStats[subj].attempts += 1;
      subjectStats[subj].totalTests += 1;
      
      const pct = (r.score / r.total_questions) * 100;
      const endTime = r.end_time ? new Date(r.end_time).getTime() : 0;
      if (endTime > subjectStats[subj].latestTime) {
        subjectStats[subj].latestTime = endTime;
        subjectStats[subj].latestScore = pct;
      }

      if (idx === 0) latestScore = pct;
      else if (idx === 1) previousScore = pct;
    });
    
    // NEW: Account for expired, unattempted tests as 0 marks in performance stats
    const expiredUnattemptedTests = await Test.scope('examOnly').findAll({
      where: {
        ...classCondition,
        tenant_id: req.user.tenant_id,
        type: { [Op.in]: ['online_test', 'class_test'] },
        ...sessionFilter,
        id: { [Op.notIn]: uniqueAttemptedTestIds.length > 0 ? uniqueAttemptedTestIds : [-1] },
        ...testLifecycle.publishedStudentTestWhere(),
        end_time: { [Op.lt]: new Date() }
      },
      include: [{ model: TestQuestion, attributes: [] }],
      attributes: [
        'id', 'subject',
        [sequelize.fn('COALESCE', sequelize.literal(`(SELECT MAX(total_questions) FROM results WHERE results.test_id = Test.id)`), sequelize.fn('COUNT', sequelize.col('TestQuestions.question_id'))), 'questionCount']
      ],
      group: ['Test.id', 'Test.subject']
    });

    expiredUnattemptedTests.forEach(test => {
      const questionCount = parseInt(test.get('questionCount'), 10);
      if (questionCount > 0) {
        totalPossible += questionCount;
        const subj = test.subject || 'Unknown';
        if (!subjectStats[subj]) subjectStats[subj] = { obtained: 0, possible: 0, attempts: 0, totalTests: 0, latestScore: 0, latestTime: 0 };
        subjectStats[subj].possible += questionCount;
        subjectStats[subj].totalTests += 1;
      }
    });

    const totalPerformanceTests = attemptedCount + expiredUnattemptedTests.length;

    const avgPct = totalPossible > 0 ? (totalObtained / totalPossible) * 100 : 0;
    let bestSubject = '-';
    let bestSubjData = null;
    Object.entries(subjectStats).forEach(([subj, data]) => {
      data.avg = data.possible > 0 ? (data.obtained / data.possible) * 100 : 0;
      if (!bestSubjData || data.avg > bestSubjData.avg || 
          (data.avg === bestSubjData.avg && data.attempts > bestSubjData.attempts) ||
          (data.avg === bestSubjData.avg && data.attempts === bestSubjData.attempts && data.latestScore > bestSubjData.latestScore) ||
          (data.avg === bestSubjData.avg && data.attempts === bestSubjData.attempts && data.latestScore === bestSubjData.latestScore && data.latestTime > bestSubjData.latestTime)) {
        bestSubjData = data; bestSubject = subj;
      }
    });
    
    let trend = '—';
    if (latestScore !== null && previousScore !== null) {
      if (latestScore > previousScore + 1) trend = '↑';
      else if (latestScore < previousScore - 1) trend = '↓';
    }

    // 2. Fetch Upcoming/Available Tests (Top 4 Preview)
    const pendingTestsWhere = { ...baseTestWhere };
    if (uniqueAttemptedTestIds.length > 0) pendingTestsWhere.id = { [Op.notIn]: uniqueAttemptedTestIds };
    const previewTests = await Test.scope('examOnly').findAll({
      where: pendingTestsWhere,
      include: [{ model: TestQuestion, include: [Question] }, { model: AssessmentType, attributes: ['name'] }],
      order: [['start_time', 'ASC'], ['created_at', 'DESC'], ['id', 'DESC']]
    });
    
    const previewBuckets = testLifecycle.splitTestsByLifecycle(previewTests);
    const upcomingTests = previewBuckets.active.concat(previewBuckets.upcoming).slice(0, 4);
    upcomingTests.forEach(test => {
      test.dataValues.lifecycleStatus = testLifecycle.getTestLifecycle(test);
    });
    upcomingTests.forEach(test => {
      if (test.TestQuestions) {
        test.Questions = test.TestQuestions.map(tq => tq.Question);
        test.dataValues.Questions = test.Questions;
      }
    });

    // 3. Fetch Recent Attempts (Top 4 Preview)
    const recentResultsTop = validResults.filter(r => r.Test?.type === 'online_test').slice(0, 4);
    
    // 4. Leaderboard Aggregation
    let leaderboardData = { 'All': [] };
    let leaderboardSubjects = [];
    let currentRank = 'Not Ranked';

    if (req.user.class_id) {
      const classResultWhere = { status: { [Op.in]: ['submitted', 'expired'] } };
      if (currentSession) classResultWhere.historical_session_name = currentSession.session_name;

      const classResults = await Result.scope('examOnly').findAll({
        where: classResultWhere,
        include: [
          { model: User, where: { class_id: req.user.class_id, role: 'student' }, attributes: ['id', 'name'] },
          { model: Test, where: { ...testLifecycle.publishedStudentTestWhere(), tenant_id: req.user.tenant_id }, attributes: ['subject'] }
        ]
      });

      leaderboardSubjects = [...new Set(classResults.map(r => r.Test?.subject).filter(Boolean))].sort();

      // NEW: Get all expired tests for this class to factor in unattempted ones for ranking
      const expiredClassTests = await Test.scope('examOnly').findAll({
        where: {
          ...classCondition,
          tenant_id: req.user.tenant_id,
          type: { [Op.in]: ['online_test', 'class_test'] },
          ...sessionFilter,
          ...testLifecycle.publishedStudentTestWhere(),
          end_time: { [Op.lt]: new Date() }
        },
        include: [{ model: TestQuestion, attributes: [] }],
        attributes: [
          'id', 'subject',
        [sequelize.fn('COALESCE', sequelize.literal(`(SELECT MAX(total_questions) FROM results WHERE results.test_id = Test.id)`), sequelize.fn('COUNT', sequelize.col('TestQuestions.question_id'))), 'questionCount']
        ],
        group: ['Test.id', 'Test.subject']
      });

      function buildLeaderboard(resultsToRank, testsToConsider) {
        const stats = {};
        // Initialize stats for all students who took at least one test
        resultsToRank.forEach(r => {
          if (!r.User) return;
          const sid = r.user_id;
          if (!stats[sid]) stats[sid] = { id: sid, name: r.User.name.trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' '), totalObtained: 0, totalPossible: 0, attempts: 0, latestTime: 0, latestScore: 0, attemptedTestIds: new Set() };
        });

        // 1. Process actual results
        resultsToRank.forEach(r => {
          if (!r.User || r.score === null || r.total_questions === 0) return;
          const sid = r.user_id;
          stats[sid].totalObtained += r.score;
          stats[sid].totalPossible += r.total_questions;
          stats[sid].attempts++;
          stats[sid].attemptedTestIds.add(r.test_id);
          const pct = (r.score / r.total_questions) * 100;
          const endTime = r.end_time ? new Date(r.end_time).getTime() : 0;
          if (endTime > stats[sid].latestTime) { stats[sid].latestTime = endTime; stats[sid].latestScore = pct; }
        });

        // 2. Process expired, unattempted tests for each student in the leaderboard
        testsToConsider.forEach(test => {
          const questionCount = parseInt(test.get('questionCount'), 10);
          if (questionCount > 0) {
            Object.values(stats).forEach(studentStat => {
              if (!studentStat.attemptedTestIds.has(test.id)) {
                studentStat.totalPossible += questionCount;
              }
            });
          }
        });

        const ranked = Object.values(stats)
          .filter(s => s.attempts >= 1)
          .map(s => { s.avg = (s.totalObtained / s.totalPossible) * 100; return s; })
          .sort((a, b) => b.avg - a.avg || b.attempts - a.attempts || b.latestScore - a.latestScore || b.latestTime - a.latestTime);
        
        let rank = 1;
        ranked.forEach((s) => { s.rank = rank++; });
        return ranked;
      }
      
      leaderboardData['All'] = buildLeaderboard(classResults, expiredClassTests);
      leaderboardSubjects.forEach(sub => { leaderboardData[sub] = buildLeaderboard(classResults.filter(r => r.Test?.subject === sub), expiredClassTests.filter(t => t.subject === sub)); });
      
      const myRankObj = leaderboardData['All'].find(s => s.id === req.user.id);
      if (myRankObj) currentRank = `#${myRankObj.rank}`;
    }

    res.render('student/dashboard', {
      title: 'Student Dashboard',
      currentUser: req.user,
      stats: {
        attempted: attemptedCount,
        totalPerformanceTests,
        overallPerformance: avgPct.toFixed(1),
        overallPerformanceTooltip: 'Missed exams count as 0 marks',
        bestSubject,
        latestScore: latestScore !== null ? latestScore.toFixed(1) : '-',
        trend,
        currentRank,
        subjectStats
      },
      upcomingTests,
      formatDateTime,
      recentResultsTop,
      leaderboardData,
      leaderboardSubjects,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Student dashboard error', err);
    res.redirect('/student/tests?error=Unable to load dashboard');
  }
}

async function testsPage(req, res) {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 4; // Paginate tests to prevent UI lag on large counts
    const offset = (page - 1) * limit;

    const currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id } });
    const sessionFilter = currentSession
      ? { session_id: currentSession.id }
      : {};

    const testClasses = await TestClass.findAll({ where: { class_id: req.user.class_id }, attributes: ['test_id'] });
    const assignedTestIds = testClasses.map(tc => tc.test_id);
    const classCondition = {
      [Op.or]: [
        { class_id: req.user.class_id },
        { id: { [Op.in]: assignedTestIds.length > 0 ? assignedTestIds : [-1] } }
      ]
    };

    const baseTestWhere = {
      ...classCondition,
      tenant_id: req.user.tenant_id,
      type: 'online_test',
      ...testLifecycle.publishedStudentTestWhere(),
      ...sessionFilter
    };

    const resultWhere = { user_id: req.user.id };
    if (currentSession) {
      resultWhere.historical_session_name = currentSession.session_name;
    }

    // 1. Fetch all student results to determine attempt history
    const results = await Result.scope('examOnly').findAll({
      where: resultWhere,
      attributes: ['id', 'test_id', 'status', 'score', 'total_questions', 'start_time', 'end_time', 'attempt_number'],
      include: [{ model: Test, where: { ...testLifecycle.publishedStudentTestWhere(), tenant_id: req.user.tenant_id }, attributes: ['id', 'type'], include: [{ model: AssessmentType, attributes: ['name'] }] }]
    });
    const resultByTest = new Map(results.map(result => [result.test_id, result]));

    // Include BOTH online and offline/manual tests in the Attempted count
    const allAttemptedTestIds = results
      .filter(r => ['submitted', 'expired'].includes(r.status))
      .map(r => r.test_id);
    const uniqueAttemptedTestIds = [...new Set(allAttemptedTestIds)];

    // 2. Count total published assigned tests and calculate stats
    const totalAssignedTests = await Test.scope('examOnly').count({ 
      where: { 
        ...classCondition,
        tenant_id: req.user.tenant_id,
        ...testLifecycle.publishedStudentTestWhere(),
        ...sessionFilter 
      } 
    });
    const attemptedCount = uniqueAttemptedTestIds.length;
    const notAttemptedCount = Math.max(0, totalAssignedTests - attemptedCount);

    // 3. Fetch visible online tests and split them by lifecycle
    const pendingTestsWhere = { ...baseTestWhere };
    if (uniqueAttemptedTestIds.length > 0) {
      pendingTestsWhere.id = { [Op.notIn]: uniqueAttemptedTestIds };
    }

    const pendingTests = await Test.scope('examOnly').findAll({
      where: pendingTestsWhere,
      include: [{ model: TestQuestion, include: [Question] }, { model: AssessmentType, attributes: ['name'] }],
      distinct: true,
      order: [['start_time', 'ASC'], ['created_at', 'DESC'], ['id', 'DESC']]
    });
    
    pendingTests.forEach(test => {
      if (test.TestQuestions) {
        test.Questions = test.TestQuestions.map(tq => tq.Question);
        test.dataValues.Questions = test.Questions;
      }
    });
    const lifecycleBuckets = testLifecycle.splitTestsByLifecycle(pendingTests);
    const activeTests = lifecycleBuckets.active;
    const upcomingTests = lifecycleBuckets.upcoming;
    const expiredTests = lifecycleBuckets.expired;
    const totalPages = 1;

    // 4. Fetch Recent Attempts with Pagination (limit to 4 per page)
    const recentPage = parseInt(req.query.recentPage) || 1;
    const recentLimit = 4;
    const allRecentResults = results
      .filter(r => ['submitted', 'expired'].includes(r.status) && r.Test?.type === 'online_test')
      .sort((a, b) => {
        const timeA = a.end_time ? new Date(a.end_time).getTime() : 0;
        const timeB = b.end_time ? new Date(b.end_time).getTime() : 0;
        return timeB - timeA || (b.id || 0) - (a.id || 0);
      });
      
    const recentTotalPages = Math.ceil(allRecentResults.length / recentLimit);
    const recentResults = allRecentResults.slice((recentPage - 1) * recentLimit, recentPage * recentLimit);
    const recentTestIds = recentResults.map(r => r.test_id);

    let recentTests = [];
    if (recentTestIds.length > 0) {
      recentTests = await Test.scope('examOnly').findAll({
        where: { id: { [Op.in]: recentTestIds } },
        include: [{ model: TestQuestion, include: [Question] }, { model: AssessmentType, attributes: ['name'] }]
      });
      // Restore exact chronological sort order for recent attempts
      recentTests.forEach(test => {
        if (test.TestQuestions) {
          test.Questions = test.TestQuestions.map(tq => tq.Question);
          test.dataValues.Questions = test.Questions;
        }
      });
      recentTests.sort((a, b) => recentTestIds.indexOf(a.id) - recentTestIds.indexOf(b.id));
    }

    // Support "Load More" / lazy loading via AJAX
    if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
      // Convert the Map to a plain object so it survives JSON serialization
      const resultsObj = {};
      resultByTest.forEach((value, key) => {
        resultsObj[key] = value;
      });

      if (req.query.fetch_recent === 'true') {
        return res.json({
          recentTests,
          results: resultsObj,
          recentPagination: { page: recentPage, totalPages: recentTotalPages, hasNext: recentPage < recentTotalPages }
        });
      }

      return res.json({
        tests: activeTests,
        activeTests,
        upcomingTests,
        expiredTests,
        results: resultsObj,
        stats: { attempted: attemptedCount, notAttempted: notAttemptedCount },
        pagination: { page, totalPages, hasNext: false, hasPrev: false }
      });
    }

    res.render('student/tests', {
      title: 'Available Tests',
      tests: activeTests,
      activeTests,
      upcomingTests,
      expiredTests,
      recentTests,         // Separated recent attempts
      resultByTest,
      stats: { attempted: attemptedCount, notAttempted: notAttemptedCount },
      pagination: { page, totalPages, hasNext: false, hasPrev: false },
      recentPagination: { page: recentPage, totalPages: recentTotalPages, hasNext: recentPage < recentTotalPages },
      formatDateTime,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Student testsPage error', err);
    res.render('student/tests', {
      title: 'Available Tests',
      tests: [],
      activeTests: [],
      upcomingTests: [],
      expiredTests: [],
      formatDateTime,
      recentTests: [],
      resultByTest: new Map(),
      stats: { attempted: 0, notAttempted: 0 },
      pagination: { page: 1, totalPages: 1, hasNext: false, hasPrev: false },
      success: req.query.success,
      error: 'Unable to load tests. Please try again later.'
    });
  }
}

async function startTest(req, res) {
  try {
    const testId = parseInt(req.params.id, 10);
    if (isNaN(testId)) return res.redirect('/student/tests?error=Invalid test ID');
    const test = await Test.scope('examOnly').findOne({ where: { id: testId, tenant_id: req.user.tenant_id }, include: [{ model: TestQuestion, include: [Question] }] });
    if (!test) return res.status(404).render('error', { title: 'Test not found', message: 'Test not found' });
    if (test.TestQuestions) {
      test.Questions = test.TestQuestions.map(tq => tq.Question);
      test.dataValues.Questions = test.Questions;
    }

    const testClassRecords = await TestClass.findAll({ where: { test_id: test.id }, attributes: ['class_id'] });
    const testClassIds = testClassRecords.map(tc => tc.class_id);
    const isClassAssigned = test.class_id === req.user.class_id || testClassIds.includes(req.user.class_id);

    if (test.type !== 'online_test' || !isClassAssigned) { 
      logger.warn('Authorization Failure: Unauthorized Test Access', { req, testId });
      return res.status(403).render('error', { title: 'Unauthorized', message: 'Unauthorized' });
    }
    const accessError = testLifecycle.studentAccessError(test);
    if (accessError) {
      if (accessError.status === 410) {
        const expiredAttempt = await Result.findOne({
          where: { user_id: req.user.id, test_id: test.id, status: 'in_progress' },
          order: [['created_at', 'DESC']]
        });
        if (expiredAttempt) await finalizeExpiredAttempt(expiredAttempt, test);
      }
      return res.status(accessError.status).render('error', { title: accessError.message, message: accessError.message });
    }

    if (!test.Questions || !test.Questions.length) return res.redirect('/student/tests?error=This test has no questions yet');

    const attemptCount = await Result.scope('examOnly').count({
      where: {
        user_id: req.user.id,
        test_id: test.id,
        status: { [Op.in]: ['submitted', 'expired'] }
      }
    });
    if (attemptCount >= test.max_attempts) return res.redirect('/student/tests?error=Maximum attempts reached for this test');

    const submitted = await Result.scope('examOnly').findOne({
      where: {
        user_id: req.user.id,
        test_id: test.id,
        status: { [Op.in]: ['submitted', 'expired'] }
      },
      order: [['created_at', 'DESC']]
    });
    if (submitted) return res.redirect(`/student/result/${submitted.id}`);

    let result = await Result.scope('examOnly').findOne({
      where: { user_id: req.user.id, test_id: test.id, status: 'in_progress' },
      order: [['created_at', 'DESC']]
    });

    if (!result) {
      const orderedIds = shuffle(test.Questions.map(question => question.id));
      
      const currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id } });
      const student = await User.findOne({ where: { id: req.user.id, tenant_id: req.user.tenant_id }, include: [{ model: Class }] });

      result = await Result.create({
        user_id: req.user.id,
        test_id: test.id,
        total_questions: test.Questions.length,
        question_order_json: orderedIds,
        start_time: new Date(),
        status: 'in_progress',
        attempt_number: attemptCount + 1,
        historical_roll_number: student ? student.roll_number : null,
        historical_class_name: student && student.Class ? student.Class.class_name : null,
        historical_session_name: currentSession ? currentSession.session_name : null,
        tenant_id: req.user.tenant_id
      });
    }

    const expiresAt = new Date(new Date(result.start_time).getTime() + test.duration * 60 * 1000);
    if (expiresAt <= new Date()) {
      await finalizeExpiredAttempt(result, test);
      return res.redirect(`/student/result/${result.id}?error=Time expired`);
    }

    const questionMap = new Map(test.Questions.map(question => [question.id, fixLegacyUrls(question.get ? question.get({ plain: true }) : question)]));
    const questions = result.question_order_json.map(id => questionMap.get(id)).filter(Boolean);

    res.render('student/exam', {
      title: test.title,
      test,
      questions,
      result,
      expiresAt: expiresAt.toISOString()
    });
  } catch (err) {
    logger.error('Start test failed', err, { userId: req.user.id, testId: req.params.id });
    return res.redirect('/student/tests?error=Unable to start test');
  }
}

async function submitTest(req, res) {
  try {
    const testId = parseInt(req.params.id, 10);
    if (isNaN(testId)) return res.redirect('/student/tests?error=Invalid test ID');
    const test = await Test.scope('examOnly').findOne({ where: { id: testId, tenant_id: req.user.tenant_id }, include: [{ model: TestQuestion, include: [Question] }] });
    
    if (test && test.TestQuestions) {
      test.Questions = test.TestQuestions.map(tq => tq.Question);
    }
    
    if (!test) return res.status(404).render('error', { title: 'Test not found', message: 'Test not found' });
    
    const testClassRecords = await TestClass.findAll({ where: { test_id: test.id }, attributes: ['class_id'] });
    const testClassIds = testClassRecords.map(tc => tc.class_id);
    const isClassAssigned = test.class_id === req.user.class_id || testClassIds.includes(req.user.class_id);
    if (test.type !== 'online_test' || !isClassAssigned) { 
      logger.warn('Authorization Failure: Unauthorized Test Submit', { req, testId });
      return res.status(403).render('error', { title: 'Unauthorized', message: 'Unauthorized' });
    }
    const accessError = testLifecycle.studentAccessError(test);
    if (accessError && accessError.status !== 410) {
      return res.status(accessError.status).render('error', { title: accessError.message, message: accessError.message });
    }

    const resultId = parseInt(req.body.result_id, 10);
    if (isNaN(resultId)) return res.redirect('/student/tests?error=Invalid attempt');

    const result = await Result.scope('examOnly').findOne({
      where: {
        id: resultId,
        user_id: req.user.id,
        test_id: test.id,
        status: 'in_progress'
      }
    });

    if (!result) return res.redirect('/student/tests?error=Attempt not found or already submitted');

    logger.info('Student submit test payload', {
      userId: req.user.id,
      testId: req.params.id,
      resultId: req.body.result_id,
      body: req.body
    });

    const answers = normalizeSubmittedAnswers(req.body);
    logger.info('Student submit parsed answers', {
      userId: req.user.id,
      testId: req.params.id,
      answerKeys: Object.keys(answers),
      answers
    });

    const warnings = Number(req.body.warnings || 0);
    const expiresAt = new Date(new Date(result.start_time).getTime() + test.duration * 60 * 1000);
    const now = new Date();
    const expired = expiresAt < now || testLifecycle.getTestLifecycle(test, now) === 'expired';
    const score = calculateScore(test.Questions, answers);

    await result.update({
      score,
      answers_json: answers,
      warnings,
      end_time: new Date(),
      status: expired ? 'expired' : 'submitted'
    });

    return res.redirect(`/student/result/${result.id}?success=Test submitted successfully`);
  } catch (err) {
    logger.error('Submit test failed', err, { userId: req.user.id, testId: req.params.id });
    return res.redirect('/student/tests?error=Unable to submit test');
  }
}

async function resultPage(req, res) {
  const resultId = parseInt(req.params.id, 10);
  if (isNaN(resultId)) return res.redirect('/student/tests?error=Invalid result ID');

  let result = null;

  if (resultId !== 0) {
    const whereClause = { id: resultId };
    if (req.user.role === 'student') {
      whereClause.user_id = req.user.id;
    }
    result = await Result.scope('examOnly').findOne({
      where: { ...whereClause, tenant_id: req.user.tenant_id },
      include: [
        { model: Test, include: [{ model: TestQuestion, include: [Question] }, { model: AssessmentType, attributes: ['name'] }] },
        { model: User, attributes: ['name', 'roll_number'] }
      ]
    });
  } else if (req.query.test_id) {
    const testId = parseInt(req.query.test_id, 10);
    if (!isNaN(testId)) {
      const test = await Test.scope('examOnly').findOne({ where: { id: testId, tenant_id: req.user.tenant_id },
        include: [{ model: TestQuestion, include: [Question] }] 
      });
      
      const testClassRecords = await TestClass.findAll({ where: { test_id: test.id }, attributes: ['class_id'] });
      const testClassIds = testClassRecords.map(tc => tc.class_id);
      const isClassAssigned = test.class_id === req.user.class_id || testClassIds.includes(req.user.class_id);

      // Security check: is the test actually expired and belongs to the student's class?
      if (test && isClassAssigned && testLifecycle.getTestLifecycle(test) === 'expired') {
        // Another check: did the student actually NOT attempt it?
        const existingResult = await Result.scope('examOnly').findOne({ where: { user_id: req.user.id, test_id: test.id }});
        if (!existingResult) {
            const currentUser = await User.findOne({ where: { id: req.user.id, tenant_id: req.user.tenant_id } });
            // Create a mock result object in memory
            result = {
              id: 0,
              user_id: req.user.id,
              test_id: test.id,
              score: 0,
              total_questions: test.TestQuestions ? test.TestQuestions.length : 0,
              answers_json: {},
              status: 'expired',
              isMockResult: true,
              start_time: null,
              end_time: null,
              Test: test,
              User: { name: currentUser ? currentUser.name : 'Unknown', roll_number: currentUser ? currentUser.roll_number : '-' }
            };
        } else {
            // If they did attempt it, redirect to their actual result page.
            return res.redirect(`/student/result/${existingResult.id}`);
        }
      }
    }
  }

  if (!result) {
    const fallbackPath = req.user.role === 'student' ? '/student/tests' : `/${req.user.role}/performance`;
    return res.redirect(`${fallbackPath}?error=Result not found`);
  }

  if (result.Test && result.Test.TestQuestions) {
    result.Test.Questions = result.Test.TestQuestions.map(tq => fixLegacyUrls(tq.Question.get({ plain: true })));
    result.Test.dataValues.Questions = result.Test.Questions;
  }

  // If the user is a teacher, ensure they own the test the result belongs to
  if (req.user.role === 'teacher') {
    const currentUser = await subjectAccess.getUserWithAssignedSubjects(req.user.id);
    if (!subjectAccess.canAccessTest(currentUser, result.Test)) {
      return subjectAccess.forbidden(res, 'Unauthorized');
    }
  }

  // Determine back URL preserving referrer/source query
  let backUrl = req.query.returnTo;
  if (!backUrl) {
    const referer = req.get('Referrer');
    if (referer) {
      try {
        const refUrl = new URL(referer, `http://${req.headers.host}`);
        if (refUrl.pathname.includes('/performance')) {
          backUrl = refUrl.pathname + refUrl.search;
        }
      } catch(e) {}
    }
  }
  if (!backUrl) {
    backUrl = req.user.role === 'student' ? '/student/tests' : `/${req.user.role}/performance?tab=student_records`;
  }
  const backLabel = req.user.role === 'student' ? 'Back to tests' : 'Back to Performance';

  res.render('student/result', {
    title: req.user.role === 'student' ? 'Result' : `${result.User?.name || 'Student'}'s Result`,
    result,
    test: result.Test,
    backUrl,
    backLabel,
    success: req.query.success,
    error: req.query.error
  }, (err, html) => {
    if (err) {
      logger.error('Result page render error', err);
      return res.redirect(`${backUrl}?error=Unable to load result`);
    }
    // Intercept and replace hardcoded student links/labels for teachers and admins
    if (req.user.role !== 'student') {
      html = html.replace(/href="\/student\/tests"/g, `href="${backUrl}"`);
      html = html.replace(/>\s*Back to tests\s*</g, `>${backLabel}<`);
      html = html.replace(/href="\/student\/dashboard"/g, `href="${backUrl}"`);
    }
    res.send(html);
  });
}

async function performancePage(req, res) {
  const session_name = req.query.session_name ? String(req.query.session_name).trim() : null;
  let subject = req.query.subject ? String(req.query.subject).trim() : null;
  const start_date = req.query.start_date ? String(req.query.start_date).trim() : null;
  const end_date = req.query.end_date ? String(req.query.end_date).trim() : null;
  const test_id = req.query.test_id ? parseInt(req.query.test_id, 10) : null;

  const currentSessionObj = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id } });
  const activeSession = session_name || (currentSessionObj ? currentSessionObj.session_name : null);

  const where = { user_id: req.user.id, status: { [Op.in]: ['submitted', 'expired'] } };
  if (activeSession) where.historical_session_name = activeSession;
  if (subject) where['$Test.subject$'] = subject;
  if (start_date) where.end_time = { ...where.end_time, [Op.gte]: new Date(start_date) };
  if (end_date) where.end_time = { ...where.end_time, [Op.lte]: new Date(end_date) };
  if (test_id) where.test_id = test_id;

  const results = await Result.scope('examOnly').findAll({
    where,
    include: [{ model: Test, where: { ...testLifecycle.publishedStudentTestWhere(), tenant_id: req.user.tenant_id }, attributes: ['id', 'title', 'subject', 'type'], include: [{ model: AssessmentType, attributes: ['name'] }] }],
    order: [['end_time', 'DESC']]
  });

  let expiredTests = [];
  // Only factor in unattempted tests if viewing the current active session
  if (activeSession === (currentSessionObj ? currentSessionObj.session_name : null)) {
      const testClasses = await TestClass.findAll({ where: { class_id: req.user.class_id }, attributes: ['test_id'] });
      const assignedTestIds = testClasses.map(tc => tc.test_id);
      const classCondition = {
        [Op.or]: [
          { class_id: req.user.class_id },
          { id: { [Op.in]: assignedTestIds.length > 0 ? assignedTestIds : [-1] } }
        ]
      };

      const expiredTestWhere = {
        ...classCondition,
        tenant_id: req.user.tenant_id,
        type: { [Op.in]: ['online_test', 'class_test'] },
        ...testLifecycle.publishedStudentTestWhere(),
        end_time: { [Op.lt]: new Date() }
      };
      if (currentSessionObj) expiredTestWhere.session_id = currentSessionObj.id;
      if (subject) expiredTestWhere.subject = subject;
      if (test_id) expiredTestWhere.id = test_id;

      expiredTests = await Test.scope('examOnly').findAll({
        where: expiredTestWhere,
        include: [{ model: TestQuestion, attributes: [] }],
        attributes: ['id', 'subject', [sequelize.fn('COALESCE', sequelize.literal(`(SELECT MAX(total_questions) FROM results WHERE results.test_id = Test.id)`), sequelize.fn('COUNT', sequelize.col('TestQuestions.question_id'))), 'questionCount']],
        group: ['Test.id', 'Test.subject']
      });
  }

  const summaryStats = performanceService.calculateStudentAndTopPerformerStats(results, [{ id: req.user.id }], expiredTests, 'student_records', req.user.id);

  const validStudentResults = results.filter(r => r.score !== null && r.total_questions > 0);
  let studentAttemptedObtained = 0;
  let studentAttemptedPossible = 0;
  validStudentResults.forEach(r => {
    studentAttemptedObtained += r.score;
    studentAttemptedPossible += r.total_questions;
  });
  summaryStats.attemptedPerformance = studentAttemptedPossible > 0 ? ((studentAttemptedObtained / studentAttemptedPossible) * 100).toFixed(1) : '0.0';

  // Query student attendance summaries for performance page
  const targetSessionObj = activeSession ? await AcademicSession.findOne({ where: { session_name: activeSession, tenant_id: req.user.tenant_id } }) : null;
  const targetSessionId = targetSessionObj ? targetSessionObj.id : null;

  const studentAttendance = await attendanceAnalyticsService.getStudentAttendanceSummary({
    tenant_id: req.user.tenant_id,
    student_id: req.user.id,
    session_id: targetSessionId
  });
  summaryStats.studentAttendance = studentAttendance;

  const baseWhereForSubjects = { user_id: req.user.id, status: { [Op.in]: ['submitted', 'expired'] } };
  if (activeSession) baseWhereForSubjects.historical_session_name = activeSession;
  const allUserResults = await Result.scope('examOnly').findAll({
    where: baseWhereForSubjects,
    include: [{ model: Test, where: { ...testLifecycle.publishedStudentTestWhere(), tenant_id: req.user.tenant_id }, attributes: ['subject'] }]
  });
  const availableSubjects = [...new Set(allUserResults.map(r => r.Test?.subject).filter(Boolean))];

  // Fetch all unique tests this student has attempted for the dropdown
  const allTestsWhere = { user_id: req.user.id, status: { [Op.in]: ['submitted', 'expired'] } };
  if (activeSession) allTestsWhere.historical_session_name = activeSession;

  const allTests = await Result.scope('examOnly').findAll({
    where: allTestsWhere,
    attributes: [[Sequelize.fn('DISTINCT', Sequelize.col('test_id')), 'id']],
    include: [{ model: Test, where: { ...testLifecycle.publishedStudentTestWhere(), tenant_id: req.user.tenant_id }, attributes: ['title'] }],
    raw: true
  }).then(res => res.map(r => ({ id: r.id, title: r['Test.title'] })));

  let selectedTestTitle = '';
  if (test_id) {
    const selectedTest = allTests.find(test => test.id == test_id);
    if (selectedTest) {
      selectedTestTitle = selectedTest.title;
    }
  }

  const sessions = await AcademicSession.findAll({ where: { tenant_id: req.user.tenant_id }, order: [['session_name', 'DESC']] });

  res.render('student/performance', {
    title: 'My Performance',
    results,
    subjects: availableSubjects,
    allTests,
    sessions,
    selectedTestTitle,
    summaryStats,
    filters: { subject, start_date, end_date, test_id, session_name: activeSession },
    success: req.query.success,
    error: req.query.error
  });
}

function calculateScore(questions, answers) {
  return questions.reduce((score, question) => {
    const submitted = String(answers[question.id] || '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!submitted) return score;

    if (question.question_type === 'fill_blank') {
      const correctAnswers = String(question.correct_answer || '').split(',').map(ans => ans.replace(/\s+/g, ' ').trim().toUpperCase());
      return score + (correctAnswers.includes(submitted) ? 1 : 0);
    } else if (question.question_type === 'numerical') {
      const studentVal = parseFloat(submitted);
      const correctVal = parseFloat(question.correct_answer);
      if (isNaN(studentVal) || isNaN(correctVal)) return score;
      const tolerance = parseFloat(question.numerical_tolerance) || 0;
      return score + (Math.abs(studentVal - correctVal) <= tolerance + 1e-9 ? 1 : 0);
    } else if (question.question_type === 'match_following') {
      try {
        const cleanSubmitted = String(submitted || '{}').replace(/&QUOT;/ig, '"').replace(/&#34;/ig, '"').replace(/&#X22;/ig, '"');
        const studentMap = JSON.parse(cleanSubmitted);
        const correctMap = JSON.parse(String(question.correct_answer || '{}').toUpperCase());
        let isMatchCorrect = true;
        for (let i = 0; i < 4; i++) {
          if (studentMap[i] !== correctMap[i]) {
            isMatchCorrect = false; break;
          }
        }
        return score + (isMatchCorrect && Object.keys(studentMap).length === 4 ? 1 : 0);
      } catch(e) { return score; }
    } else {
      return score + (submitted === String(question.correct_answer || '').replace(/\s+/g, ' ').trim().toUpperCase() ? 1 : 0);
    }
  }, 0);
}

function normalizeSubmittedAnswers(body) {
  const answers = {};
  Object.entries(body).forEach(([key, value]) => {
    const match = key.match(/^answers_(.+)$/);
    if (match) {
      let val = String(value || '').replace(/\s+/g, ' ').trim();
      
      // Safely unescape quotes that might have been modified by the XSS sanitizeRequest middleware
      val = val.replace(/&quot;/ig, '"').replace(/&#34;/ig, '"').replace(/&#x22;/ig, '"');
      
      answers[match[1]] = val.toUpperCase();
    }
  });

  return answers;
}

async function finalizeExpiredAttempt(result, test) {
  if (result.status !== 'in_progress') return result;

  const answers = result.answers_json || {};
  const score = calculateScore(test.Questions, answers);
  
  const expiresAt = new Date(new Date(result.start_time).getTime() + test.duration * 60 * 1000);
  
  await result.update({
    score,
    total_questions: test.Questions.length,
    end_time: expiresAt,
    status: 'expired'
  });

  return result;
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[randomIndex]] = [copy[randomIndex], copy[index]];
  }
  return copy;
}

module.exports = {
  dashboard,
  testsPage,
  startTest,
  submitTest,
  resultPage,
  performancePage
};
