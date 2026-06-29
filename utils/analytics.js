const { Op } = require('sequelize');
// const { Result, Test, Question, User, Class } = require('../models');
const { Result, Test, TestQuestion, Question, User, Class } = require('../models');

async function getActionableInsights(results, notAttemptedStudents, test_id, teacher_id = null) {
    // 1. Not attempted
    const notAttempted = notAttemptedStudents.map(s => ({
        Name: s.name || s.User?.name,
        Roll_Number: s.roll_number || s.User?.roll_number,
        Class: s.Class?.class_name || (s.class_id ? `Class ${s.class_id}` : 'N/A'),
        Phone: 'N/A'
    }));

    // 2. Below 40%
    const below40 = results
        .filter(r => r.total_questions > 0 && (r.score / r.total_questions) < 0.4)
        .map(r => ({
            Name: r.User.name,
            Roll_Number: r.User.roll_number,
            Class: r.User.Class?.class_name || 'N/A',
            Phone: 'N/A',
            Score: `${r.score}/${r.total_questions}`,
            Percentage: Math.round((r.score / r.total_questions) * 100) + '%'
        }));

    // 3. Top Performers (Top 10)
    const topPerformers = [...results]
        .filter(r => r.total_questions > 0)
        .sort((a, b) => (b.score / b.total_questions) - (a.score / a.total_questions))
        .slice(0, 10)
        .map(r => ({
            Name: r.User.name,
            Roll_Number: r.User.roll_number,
            Class: r.User.Class?.class_name || 'N/A',
            Phone: 'N/A',
            Score: `${r.score}/${r.total_questions}`,
            Percentage: Math.round((r.score / r.total_questions) * 100) + '%'
        }));

    // 4. Class-wise status
    const classStats = {};
    results.forEach(r => {
        const cname = r.User.Class ? r.User.Class.class_name : 'Unknown';
        if(!classStats[cname]) classStats[cname] = { attempted: 0, notAttempted: 0, totalScore: 0, maxScore: 0 };
        classStats[cname].attempted++;
        classStats[cname].totalScore += (r.score || 0);
        classStats[cname].maxScore += (r.total_questions || 0);
    });
    notAttemptedStudents.forEach(s => {
        const cname = s.class_id ? `Class ${s.class_id}` : (s.User?.Class?.class_name || 'Unknown');
        if(!classStats[cname]) classStats[cname] = { attempted: 0, notAttempted: 0, totalScore: 0, maxScore: 0 };
        classStats[cname].notAttempted++;
    });
    
    const classWise = Object.keys(classStats).map(cname => ({
        Class_Name: cname,
        Attempted: classStats[cname].attempted,
        Not_Attempted: classStats[cname].notAttempted,
        Avg_Percentage: classStats[cname].maxScore > 0 ? Math.round((classStats[cname].totalScore / classStats[cname].maxScore) * 100) + '%' : '0%'
    }));

    // 5. Question-wise wrong percentage
    let questionWise = [];
    let falling = [];

    if (test_id) {
        // const test = await Test.findByPk(test_id, { include: [Question] });
        const test = await Test.findByPk(test_id, {
            include: [{
                model: TestQuestion,
                include: [Question]
            }]
        });

        if (test && test.TestQuestions) {
            test.Questions = test.TestQuestions
                .map(tq => tq.Question)
                .filter(Boolean);
        }
        if (test && test.Questions) {
            questionWise = test.Questions.map(q => {
                let wrongCount = 0;
                let attemptedCount = 0;
                results.forEach(r => {
                    if (r.answers_json && r.answers_json[q.id]) {
                        attemptedCount++;
                        
                        let isCorrect = false;
                        const submitted = String(r.answers_json[q.id] || '').replace(/\s+/g, ' ').trim().toUpperCase();
                        
                        if (q.question_type === 'fill_blank') {
                            const correctAnswers = String(q.correct_answer || '').split(',').map(ans => ans.replace(/\s+/g, ' ').trim().toUpperCase());
                            isCorrect = correctAnswers.includes(submitted);
                        } else if (q.question_type === 'numerical') {
                            const studentVal = parseFloat(submitted);
                            const correctVal = parseFloat(q.correct_answer);
                            if (!isNaN(studentVal) && !isNaN(correctVal)) {
                                const tolerance = parseFloat(q.numerical_tolerance) || 0;
                                isCorrect = Math.abs(studentVal - correctVal) <= tolerance + 1e-9;
                            }
                        } else if (q.question_type === 'match_following') {
                            try {
                                const studentMap = JSON.parse(submitted || '{}');
                                const correctMap = JSON.parse(String(q.correct_answer || '{}').toUpperCase());
                                isCorrect = true;
                                for (let i = 0; i < 4; i++) {
                                    if (studentMap[i] !== correctMap[i]) {
                                        isCorrect = false; break;
                                    }
                                }
                                if (Object.keys(studentMap).length !== 4) isCorrect = false;
                            } catch(e) { isCorrect = false; }
                        } else {
                            isCorrect = submitted === String(q.correct_answer || '').replace(/\s+/g, ' ').trim().toUpperCase();
                        }
                        
                        if (!isCorrect) {
                            wrongCount++;
                        }
                    }
                });
                return {
                    Question_Snippet: q.question.substring(0, 80) + '...',
                    Wrong_Percentage: attemptedCount > 0 ? Math.round((wrongCount / attemptedCount) * 100) + '%' : '0%',
                    Wrong_Count: wrongCount,
                    Attempted_Count: attemptedCount
                };
            }).sort((a, b) => parseInt(b.Wrong_Percentage) - parseInt(a.Wrong_Percentage));

            // 6. Falling Performance
            const last3Tests = await Test.findAll({
                where: { 
                    subject: test.subject, 
                    type: { [Op.in]: ['online_test', 'class_test'] },
                    start_time: { [Op.lte]: test.start_time },
                    ...(teacher_id ? { teacher_id } : {})
                },
                order: [['start_time', 'DESC']],
                limit: 3,
                attributes: ['id', 'title']
            });
            const last3TestIds = last3Tests.map(t => t.id);
            if (last3TestIds.length >= 2) {
                const historicalResults = await Result.findAll({
                    where: { test_id: { [Op.in]: last3TestIds }, status: { [Op.in]: ['submitted', 'expired']} },
                    include: [{ model: User, attributes: ['name', 'roll_number'], include: [{ model: Class, attributes: ['class_name'] }] }]
                });
                
                const studentHistory = {};
                historicalResults.forEach(r => {
                    if (!studentHistory[r.user_id]) studentHistory[r.user_id] = { user: r.User, scores: [] };
                    studentHistory[r.user_id].scores.push({ test_id: r.test_id, percent: r.total_questions > 0 ? (r.score/r.total_questions) : 0 });
                });
                
                Object.values(studentHistory).forEach(sh => {
                    sh.scores.sort((a,b) => last3TestIds.indexOf(a.test_id) - last3TestIds.indexOf(b.test_id));
                    let isFalling = true;
                    for (let i = 0; i < sh.scores.length - 1; i++) {
                        if (sh.scores[i].percent >= sh.scores[i+1].percent) {
                            isFalling = false; break;
                        }
                    }
                    if (isFalling && sh.scores.length >= 2) {
                        falling.push({
                            Name: sh.user.name,
                            Roll_Number: sh.user.roll_number,
                            Class: sh.user.Class?.class_name || 'N/A',
                            Phone: 'N/A',
                            Trend: sh.scores.map(s => Math.round(s.percent*100) + '%').join(' <- ') // Latest is first
                        });
                    }
                });
            }
        }
    }

    return {
        notAttempted,
        below40,
        topPerformers,
        classWise,
        questionWise,
        falling
    };
}

module.exports = { getActionableInsights };
