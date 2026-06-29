/**
 * Performance Service
 * 
 * Centralizes in-memory calculations and aggregations for student and class performance.
 * Currently serves the interactive Performance Dashboard and will power the upcoming Reports module.
 * 
 * TODO (Future Architecture Phase):
 * Split this centralized service into specialized domain services to improve maintainability:
 * - classPerformanceService
 * - studentPerformanceService
 * - topPerformerService
 */

/**
 * Extracts and calculates performance statistics for a specific class and test.
 * Provides reusable aggregation for the 'class_records' view and future Class Reports.
 * 
 * TODO: Relocate to classPerformanceService
 */
function calculateClassRecordStats(results, students, isExpired, testQuestionCount) {
  const attemptedMap = new Map();
  results.forEach(r => {
    if (r.User && !attemptedMap.has(r.user_id)) {
      attemptedMap.set(r.user_id, {
        id: r.User.id,
        name: r.User.name,
        roll_number: r.historical_roll_number || r.User.roll_number,
        Class: { class_name: r.historical_class_name || (r.User.Class ? r.User.Class.class_name : 'N/A') }
      });
    }
  });
  
  const attemptedStudents = Array.from(attemptedMap.values());
  const notAttemptedStudents = students.filter(student => !attemptedMap.has(student.id));

  const validResults = results.filter(r => r.score !== null && r.total_questions > 0);
  let totalObtained = 0;
  let totalPossible = 0;
  validResults.forEach(r => {
    totalObtained += r.score;
    totalPossible += r.total_questions;
  });

  if (isExpired && notAttemptedStudents.length > 0) {
    if (testQuestionCount > 0) {
      totalPossible += testQuestionCount * notAttemptedStudents.length;
    }
  }

  const scores = validResults.map(r => r.score);
  const summaryStats = {
    totalStudents: students.length,
    attempted: attemptedStudents.length,
    notAttempted: notAttemptedStudents.length,
    overallPerformance: totalPossible > 0 ? ((totalObtained / totalPossible) * 100).toFixed(1) : '0.0',
    performanceTooltip: 'Includes missed expired tests as 0 marks',
    highestScore: scores.length ? Math.max(...scores) : 0,
    lowestScore: isExpired && notAttemptedStudents.length > 0 ? 0 : (scores.length ? Math.min(...scores) : 0)
  };

  return { attemptedStudents, notAttemptedStudents, summaryStats };
}

/**
 * Extracts and calculates aggregated student statistics and top performer rankings.
 * Provides reusable aggregation for 'student_records', 'top_performers', and future Student Reports.
 * 
 * TODO: Split logic and relocate to studentPerformanceService and topPerformerService
 */
function calculateStudentAndTopPerformerStats(results, students, expiredTests, tab, selectedStudentId = null) {
  const validResults = results.filter(r => r.score !== null && r.total_questions > 0);
  let totalObtained = 0;
  let totalPossible = 0;
  const subjectScores = {};
  const studentAttemptMap = new Map();
  const studentStats = {}; 

  validResults.forEach(r => {
    totalObtained += r.score;
    totalPossible += r.total_questions;
    const pct = (r.score / r.total_questions) * 100;
    const endTime = r.end_time ? new Date(r.end_time).getTime() : 0;
    const subj = r.Test?.subject || 'Unknown';

    if (r.User) {
      if (!studentAttemptMap.has(r.user_id)) studentAttemptMap.set(r.user_id, new Set());
      studentAttemptMap.get(r.user_id).add(r.test_id);
    } else if (selectedStudentId && !r.User) {
      if (!studentAttemptMap.has(selectedStudentId)) studentAttemptMap.set(selectedStudentId, new Set());
      studentAttemptMap.get(selectedStudentId).add(r.test_id);
    }
    
    if (!subjectScores[subj]) subjectScores[subj] = { obtained: 0, possible: 0, attempts: 0, latestScore: 0, latestTime: 0 };
    subjectScores[subj].obtained += r.score;
    subjectScores[subj].possible += r.total_questions;
    subjectScores[subj].attempts += 1;
    if (endTime > subjectScores[subj].latestTime) {
      subjectScores[subj].latestTime = endTime;
      subjectScores[subj].latestScore = pct;
    }

    if (tab === 'top_performers') {
      const sid = r.user_id;
      if (!studentStats[sid]) {
        studentStats[sid] = {
          id: sid, name: r.User ? r.User.name : 'Unknown', roll: r.historical_roll_number || (r.User ? r.User.roll_number : '-'),
          className: r.historical_class_name || (r.User && r.User.Class ? r.User.Class.class_name : '-'),
          testsAttempted: 0, totalObtained: 0, totalPossible: 0, subjectScores: {}, latestDate: new Date(0), latestScorePct: 0
        };
      }
      studentStats[sid].testsAttempted++;
      studentStats[sid].totalObtained += r.score;
      studentStats[sid].totalPossible += r.total_questions;
      if (!studentStats[sid].subjectScores[subj]) studentStats[sid].subjectScores[subj] = { obtained: 0, possible: 0 };
      studentStats[sid].subjectScores[subj].obtained += r.score;
      studentStats[sid].subjectScores[subj].possible += r.total_questions;
      if (endTime > studentStats[sid].latestDate.getTime()) {
        studentStats[sid].latestDate = new Date(endTime);
        studentStats[sid].latestScorePct = pct;
      }
    }
  });

  if (expiredTests && expiredTests.length > 0) {
    const relevantStudents = selectedStudentId ? students.filter(s => s.id === selectedStudentId) : students;
    expiredTests.forEach(test => {
      const questionCount = parseInt(test.get ? test.get('questionCount') : test.questionCount, 10);
      if (questionCount > 0) {
        relevantStudents.forEach(student => {
          const attemptedTests = studentAttemptMap.get(student.id);
          if (!attemptedTests || !attemptedTests.has(test.id)) {
            totalPossible += questionCount;
            const subj = test.subject || 'Unknown';
            if (!subjectScores[subj]) subjectScores[subj] = { obtained: 0, possible: 0, attempts: 0, latestScore: 0, latestTime: 0 };
            subjectScores[subj].possible += questionCount;

            if (tab === 'top_performers' && studentStats[student.id]) {
              studentStats[student.id].totalPossible += questionCount;
              if (!studentStats[student.id].subjectScores[subj]) {
                studentStats[student.id].subjectScores[subj] = { obtained: 0, possible: 0 };
              }
              studentStats[student.id].subjectScores[subj].possible += questionCount;
            }
          }
        });
      }
    });
  }

  let bestSubject = '-';
  let weakestSubject = '-';
  let bestSubjData = null;
  let weakestSubjData = null;
  Object.entries(subjectScores).forEach(([subj, data]) => {
    data.avg = data.possible > 0 ? (data.obtained / data.possible) * 100 : 0;
    if (data.attempts > 0) {
      if (!bestSubjData || data.avg > bestSubjData.avg || (data.avg === bestSubjData.avg && data.attempts > bestSubjData.attempts) || (data.avg === bestSubjData.avg && data.attempts === bestSubjData.attempts && data.latestScore > bestSubjData.latestScore) || (data.avg === bestSubjData.avg && data.attempts === bestSubjData.attempts && data.latestScore === bestSubjData.latestScore && data.latestTime > bestSubjData.latestTime)) { bestSubjData = data; bestSubject = subj; }
      if (!weakestSubjData || data.avg < weakestSubjData.avg || (data.avg === weakestSubjData.avg && data.attempts < weakestSubjData.attempts) || (data.avg === weakestSubjData.avg && data.attempts === weakestSubjData.attempts && data.latestScore < weakestSubjData.latestScore) || (data.avg === weakestSubjData.avg && data.attempts === weakestSubjData.attempts && data.latestScore === weakestSubjData.latestScore && data.latestTime < weakestSubjData.latestTime)) { weakestSubjData = data; weakestSubject = subj; }
    }
  });

  const submitted = results.filter(r => r.status === 'submitted');
  const lastAttempt = submitted.length > 0 ? submitted.sort((a,b) => new Date(b.end_time) - new Date(a.end_time))[0].end_time : null;
  
  const summaryStats = { 
    totalTaken: submitted.length, 
    overallPerformance: totalPossible > 0 ? ((totalObtained / totalPossible) * 100).toFixed(1) : '0.0', 
    performanceTooltip: 'Includes missed expired tests as 0 marks', 
    bestSubject: bestSubjData ? bestSubject : '-', 
    weakestSubject: weakestSubjData ? weakestSubject : '-', 
    lastAttemptDate: lastAttempt ? new Date(lastAttempt).toLocaleDateString() : '-' 
  };
  
  if (selectedStudentId) {
    const studentAttemptedSet = studentAttemptMap.get(selectedStudentId) || new Set();
    const missedExpiredTests = (expiredTests||[]).filter(t => !studentAttemptedSet.has(t.id));
    summaryStats.completedCount = studentAttemptedSet.size;
    summaryStats.totalPerformanceTests = studentAttemptedSet.size + missedExpiredTests.length;
    summaryStats.subjectScores = subjectScores;
    delete summaryStats.totalTaken;
  }

  if (tab === 'top_performers') {
    const minAttemptsRequired = 1;
    summaryStats.topPerformers = Object.values(studentStats)
      .filter(s => s.testsAttempted >= minAttemptsRequired)
      .map(s => {
        s.averagePercentage = s.totalPossible > 0 ? (s.totalObtained / s.totalPossible) * 100 : 0;
        let bestSubj = '-'; let maxSubjAvg = -1;
        Object.entries(s.subjectScores).forEach(([sName, data]) => {
          const avg = data.possible > 0 ? (data.obtained / data.possible) * 100 : 0;
          if (avg > maxSubjAvg) { maxSubjAvg = avg; bestSubj = sName; }
        });
        s.bestSubject = bestSubj; return s;
      })
      .sort((a, b) => b.averagePercentage - a.averagePercentage);
    summaryStats.minAttemptsRequired = minAttemptsRequired;
  }

  return summaryStats;
}

module.exports = {
  calculateClassRecordStats,
  calculateStudentAndTopPerformerStats
};