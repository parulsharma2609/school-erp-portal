function getAcademicGrade(pct) {
  if (pct >= 90) return { grade: 'A+', color: '#10b981' };
  if (pct >= 80) return { grade: 'A', color: '#34d399' };
  if (pct >= 70) return { grade: 'B', color: '#3b82f6' };
  if (pct >= 60) return { grade: 'C', color: '#6366f1' };
  if (pct >= 50) return { grade: 'D', color: '#f59e0b' };
  if (pct >= 33) return { grade: 'E', color: '#f97316' };
  return { grade: 'F', color: '#ef4444' };
}

function getPerformanceBand(pct) {
  if (pct >= 90) return { grade: 'Outstanding', color: '#10b981' };
  if (pct >= 80) return { grade: 'Excellent', color: '#3b82f6' };
  if (pct >= 70) return { grade: 'Very Good', color: '#6366f1' };
  if (pct >= 60) return { grade: 'Good', color: '#06b6d4' };
  if (pct >= 50) return { grade: 'Average', color: '#f59e0b' };
  if (pct >= 33) return { grade: 'Needs Work', color: '#f97316' };
  return { grade: 'At Risk', color: '#ef4444' };
}

function generateTeacherRemarks(attPct, participationRate, missedCount, bestSubject, weakestSubject, attemptedSubjectsCount) {
  let remark = '';
  if (attPct >= 90) remark = "Outstanding performance. Demonstrates excellent understanding and consistency.";
  else if (attPct >= 80) remark = "Very good performance with strong academic achievement.";
  else if (attPct >= 70) remark = "Good progress. Continued effort can lead to even stronger results.";
  else if (attPct >= 60) remark = "Satisfactory performance. Additional practice is recommended.";
  else if (attPct >= 50) remark = "Needs improvement in consistency and assessment preparation.";
  else remark = "Requires focused academic support and regular revision.";

  if (participationRate < 70) remark += " Assessment participation should be improved.";
  if (missedCount > 0) remark += " One or more assessments were missed during the reporting period.";
  if (bestSubject !== '-' && attemptedSubjectsCount >= 2) remark += ` Particular strength observed in ${bestSubject}.`;
  if (weakestSubject !== '-' && weakestSubject !== bestSubject && attemptedSubjectsCount >= 2) remark += ` Additional attention is recommended in ${weakestSubject}.`;

  return remark;
}

module.exports = { getAcademicGrade, getPerformanceBand, generateTeacherRemarks };