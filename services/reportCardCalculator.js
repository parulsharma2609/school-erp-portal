/**
 * Returns an academic grade based on a standard 9-point percentage scale.
 */
function getGrade(percentage) {
  if (percentage >= 91) return 'A1';
  if (percentage >= 81) return 'A2';
  if (percentage >= 71) return 'B1';
  if (percentage >= 61) return 'B2';
  if (percentage >= 51) return 'C1';
  if (percentage >= 41) return 'C2';
  if (percentage >= 33) return 'D';
  return 'E';
}

/**
 * Helper: Evaluates a single category's results using Strategy rules.
 */
function calculateCategory(category, subjectResults) {
  const mappedTypeIds = category.ReportCardAssessmentMappings ? category.ReportCardAssessmentMappings.map(m => m.assessment_type_id) : [];
  const catResults = subjectResults.filter(r => mappedTypeIds.includes(r.Test.assessment_type_id));

  const standardized = catResults.map(r => {
    const obtained = r.score !== null ? r.score : 0;
    const max = r.total_questions > 0 ? r.total_questions : 1;
    return { obtained, max, percentage: (obtained / max) * 100 };
  });

  let rawObtained = 0;
  let rawMax = 0;
  let finalPct = 0;

  if (standardized.length > 0) {
    if (category.calculation_rule === 'BEST_OF') {
      standardized.sort((a, b) => b.percentage - a.percentage);
      const topN = standardized.slice(0, category.rule_value || 1);
      rawObtained = topN.reduce((sum, s) => sum + s.obtained, 0);
      rawMax = topN.reduce((sum, s) => sum + s.max, 0);
      finalPct = rawMax > 0 ? (rawObtained / rawMax) * 100 : 0;
    } else if (category.calculation_rule === 'AVERAGE') {
      const sumPct = standardized.reduce((sum, s) => sum + s.percentage, 0);
      finalPct = sumPct / standardized.length;
      rawObtained = finalPct;
      rawMax = 100;
    } else {
      // DIRECT and RAW_SUM
      rawObtained = standardized.reduce((sum, s) => sum + s.obtained, 0);
      rawMax = standardized.reduce((sum, s) => sum + s.max, 0);
      finalPct = rawMax > 0 ? (rawObtained / rawMax) * 100 : 0;
    }
  }

  const weightage = parseFloat(category.weightage_max);
  let scaledObtained = rawObtained;
  let scaledMax = rawMax;

  if (!isNaN(weightage) && weightage > 0) {
    scaledMax = weightage;
    scaledObtained = (finalPct / 100) * weightage;
  }

  return {
    categoryId: category.id,
    categoryName: category.category_name,
    rule: category.calculation_rule,
    rawObtained: Number.isInteger(rawObtained) ? rawObtained : parseFloat(rawObtained.toFixed(2)),
    rawMaximum: Number.isInteger(rawMax) ? rawMax : parseFloat(rawMax.toFixed(2)),
    percentage: Number.isInteger(finalPct) ? finalPct : parseFloat(finalPct.toFixed(2)),
    scaledObtained: Number.isInteger(scaledObtained) ? scaledObtained : parseFloat(scaledObtained.toFixed(2)),
    scaledMaximum: Number.isInteger(scaledMax) ? scaledMax : parseFloat(scaledMax.toFixed(2))
  };
}

/**
 * Main Entry: Computes grand totals and category breakdowns for the Report Card
 */
function calculateReportCard(results, categories) {
  const reportData = [];
  let grandTotalObtained = 0;
  let grandTotalMax = 0;

  const mappedAssessmentTypeIds = categories.flatMap(c => c.ReportCardAssessmentMappings ? c.ReportCardAssessmentMappings.map(m => m.assessment_type_id) : []);
  const validResults = results.filter(r => r.Test && mappedAssessmentTypeIds.includes(r.Test.assessment_type_id));

  const subjectsMap = new Map();
  validResults.forEach(r => {
    const subjName = r.Test.subject || 'Unknown Subject';
    if (!subjectsMap.has(subjName)) {
      subjectsMap.set(subjName, subjName);
    }
  });

  for (const [subjectName, _] of subjectsMap.entries()) {
    const subjectResults = validResults.filter(r => (r.Test.subject || 'Unknown Subject') === subjectName);

    let subjTotalObtained = 0;
    let subjTotalMax = 0;
    const breakdown = {};

    for (const category of categories) {
      const catCalc = calculateCategory(category, subjectResults);
      breakdown[category.id] = catCalc;
      
      subjTotalObtained += catCalc.scaledObtained;
      subjTotalMax += catCalc.scaledMaximum;
    }

    const percentage = subjTotalMax > 0 ? (subjTotalObtained / subjTotalMax) * 100 : 0;
    
    reportData.push({ 
      subjectName, 
      breakdown, 
      totalObtained: Number.isInteger(subjTotalObtained) ? subjTotalObtained : parseFloat(subjTotalObtained.toFixed(2)), 
      totalMax: Number.isInteger(subjTotalMax) ? subjTotalMax : parseFloat(subjTotalMax.toFixed(2)), 
      percentage: percentage.toFixed(1), 
      grade: getGrade(percentage) 
    });

    grandTotalObtained += subjTotalObtained;
    grandTotalMax += subjTotalMax;
  }

  reportData.sort((a, b) => a.subjectName.localeCompare(b.subjectName));
  const overallPercentage = grandTotalMax > 0 ? (grandTotalObtained / grandTotalMax) * 100 : 0;

  return { 
    reportData, 
    grandTotalObtained: Number.isInteger(grandTotalObtained) ? grandTotalObtained : parseFloat(grandTotalObtained.toFixed(2)), 
    grandTotalMax: Number.isInteger(grandTotalMax) ? grandTotalMax : parseFloat(grandTotalMax.toFixed(2)), 
    overallPercentage: overallPercentage.toFixed(1), 
    overallGrade: getGrade(overallPercentage) 
  };
}

module.exports = { calculateReportCard, getGrade };