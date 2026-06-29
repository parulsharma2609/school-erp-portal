const { Op } = require('sequelize');
const { sequelize, SubjectMaster, LearningChapter, LearningMaterial, LearningMaterialProgress, LearningQuizMapping, Test, Result, TestQuestion, Question, User, Class, LearningProgress, LearningChapterClass } = require('../models');
const logger = require('../utils/logger');
const unescapeHtml = require('../utils/unescapeHtml');

/**
 * Safely retrieves mapped chapter IDs for a class.
 */
async function getAssignedChapterIds(classId) {
    const mappings = await LearningChapterClass.findAll({
        where: { class_id: classId },
        attributes: ['chapter_id']
    });
    return mappings.map(m => m.chapter_id);
}

/**
 * Safely builds the WHERE condition for shared chapters to avoid empty array fallback queries.
 */
function buildSharedChapterCondition(classId, assignedChapterIds) {
    if (assignedChapterIds && assignedChapterIds.length > 0) {
        return {
            [Op.or]: [
                { class_id: classId },
                { id: { [Op.in]: assignedChapterIds } }
            ]
        };
    }
    return { class_id: classId };
}

/**
 * HELPER: Evaluates chapter lock status sequentially and aggregates material progress.
 * Prevents N+1 database queries via bulk fetch.
 */
async function getChapterStatuses(classId, subjectId, studentId, tenantId) {
    if (!tenantId) {
        throw new Error('Tenant ID is required to fetch chapter statuses');
    }
    const subjectCondition = Array.isArray(subjectId) ? { [Op.in]: subjectId } : subjectId;
    const assignedChapterIds = await getAssignedChapterIds(classId);

    const chapters = await LearningChapter.findAll({
        where: {
            subject_id: subjectCondition,
            tenant_id: tenantId,
            ...buildSharedChapterCondition(classId, assignedChapterIds)
        },
        order: [['sequence_order', 'ASC']],
        include: [{ model: LearningMaterial, attributes: ['id'] },
                  { model: LearningQuizMapping, include: [{ model: Test }] }]
    });

    if (!chapters.length) return [];

    const materialIds = chapters.flatMap(c => c.LearningMaterials.map(m => m.id));
    
    let completedSet = new Set();
    if (materialIds.length > 0) {
        const progress = await LearningMaterialProgress.findAll({
            where: { student_id: studentId, material_id: { [Op.in]: materialIds } },
            attributes: ['material_id']
        });
        completedSet = new Set(progress.map(p => p.material_id));
    }

    const chapterProgressRecords = await LearningProgress.findAll({
        where: { user_id: studentId, chapter_id: { [Op.in]: chapters.map(c => c.id) }, status: 'completed' },
        attributes: ['chapter_id']
    });
    const permanentlyCompletedSet = new Set(chapterProgressRecords.map(p => p.chapter_id));

    const testIds = chapters.flatMap(c => c.LearningQuizMappings.map(m => m.test_id));
    let quizResults = [];
    if (testIds.length > 0) {
        quizResults = await Result.findAll({
            where: { user_id: studentId, test_id: { [Op.in]: testIds } }
        });
    }

    const attemptsMap = {};
    const testHighestScore = {};
    quizResults.forEach(r => {
        // Use the evolving attempt_number from the single row strategy
        attemptsMap[r.test_id] = r.attempt_number || 1;

        const pct = r.total_questions > 0 ? Math.round((r.score / r.total_questions) * 100) : 0;
        if (!testHighestScore[r.test_id] || pct > testHighestScore[r.test_id]) {
            testHighestScore[r.test_id] = pct;
        }
    });

    let previousCompleted = true; // First chapter is always unlocked
    const enrichedChapters = chapters.map(ch => {
        const total = ch.LearningMaterials.length;
        const completed = ch.LearningMaterials.filter(m => completedSet.has(m.id)).length;
        const materialsDone = total === 0 || completed === total;
        
        let quizPassed = true;
        let quizScore = null;
        const mapping = ch.LearningQuizMappings[0];
        const attemptsUsed = mapping ? (attemptsMap[mapping.test_id] || 0) : 0;

        if (mapping && mapping.Test) { quizPassed = false; if (testHighestScore[mapping.test_id] !== undefined) { quizScore = testHighestScore[mapping.test_id]; if (quizScore >= mapping.passing_marks) { quizPassed = true; } } }
        
        const isPermanentlyCompleted = permanentlyCompletedSet.has(ch.id);
        const isCompleted = isPermanentlyCompleted || (materialsDone && quizPassed);

        if (isPermanentlyCompleted && mapping) {
            quizPassed = true; // Pretend passed to maintain UI logic even if latest score is lower
        }

        if (!isPermanentlyCompleted && isCompleted) {
            // Auto-heal the permanent state if it was completed but not saved
            LearningProgress.findOrCreate({
                where: { user_id: studentId, chapter_id: ch.id },
                defaults: { status: 'completed', completed_at: new Date() }
            }).catch(() => {});
        }
        
        let isLocked = false;
        if (ch.unlock_type === 'sequential') {
            isLocked = !previousCompleted;
        }

        previousCompleted = isCompleted;

        return {
            ...ch.toJSON(),
            totalMaterials: total,
            completedMaterials: completed,
            materialsDone,
            quizPassed,
            quizExists: !!mapping,
            quizScore,
            attemptsUsed,
            quizMapping: mapping ? mapping.toJSON() : null,
            isCompleted,
            isLocked,
            progressPct: total > 0 ? Math.round((completed / total) * 100) : (isCompleted ? 100 : 0)
        };
    });

    return enrichedChapters;
}

function embedUrlTransformer(type, content) {
    if (!content) return null;
    let str = String(content).trim();
    if (type === 'youtube') {
        const ytMatch = str.match(/(?:v=|\/v\/|embed\/|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/i);
        return ytMatch ? `https://www.youtube.com/embed/${ytMatch[1]}` : null;
    }
    if (type === 'drive_video') {
        const driveMatch = str.match(/(?:id=|file\/d\/)([a-zA-Z0-9_-]+)/);
        return driveMatch ? `https://drive.google.com/file/d/${driveMatch[1]}/preview` : null;
    }
    return str;
}

function fixLegacyUrls(q) {
    ['image_url', 'option_a_image_url', 'option_b_image_url', 'option_c_image_url', 'option_d_image_url'].forEach(k => {
        if (q[k]) q[k] = unescapeHtml(q[k]);
    });
    return q;
}

// ISOLATED EXAM EVALUATION HELPERS
function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[randomIndex]] = [copy[randomIndex], copy[index]];
  }
  return copy;
}

function normalizeSubmittedAnswers(body) {
  const answers = {};
  Object.entries(body).forEach(([key, value]) => {
    const match = key.match(/^answers_(.+)$/);
    if (match) {
      let val = String(value || '').replace(/\s+/g, ' ').trim();
      val = val.replace(/&quot;/ig, '"').replace(/&#34;/ig, '"').replace(/&#x22;/ig, '"');
      answers[match[1]] = val.toUpperCase();
    }
  });
  return answers;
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
        let isMatchCorrect = true; for (let i = 0; i < 4; i++) { if (studentMap[i] !== correctMap[i]) { isMatchCorrect = false; break; } }
        return score + (isMatchCorrect && Object.keys(studentMap).length === 4 ? 1 : 0);
      } catch(e) { return score; }
    } else { return score + (submitted === String(question.correct_answer || '').replace(/\s+/g, ' ').trim().toUpperCase() ? 1 : 0); }
  }, 0);
}

// GET /student/learning
exports.subjectsDashboard = async (req, res) => {
    try {
        if (!req.user.class_id) {
            return res.redirect('/student/dashboard?error=You are not assigned to a class.');
        }

        const assignedChapterIds = await getAssignedChapterIds(req.user.class_id);

        const chapters = await LearningChapter.findAll({
            where: { ...buildSharedChapterCondition(req.user.class_id, assignedChapterIds), tenant_id: req.user.tenant_id },
            attributes: [[sequelize.fn('DISTINCT', sequelize.col('subject_id')), 'subject_id']],
            raw: true
        });

        const subjectIds = chapters.map(c => c.subject_id);
        const subjects = await SubjectMaster.findAll({
            where: { id: { [Op.in]: subjectIds }, tenant_id: req.user.tenant_id },
            order: [['subject_name', 'ASC']]
        });

        const allStatuses = await getChapterStatuses(req.user.class_id, subjectIds, req.user.id, req.user.tenant_id);
        const subjectStats = {};
        subjects.forEach((subject) => {
            const statuses = allStatuses.filter(ch => ch.subject_id === subject.id);
            let total = statuses.length;
            let completed = 0;
            let locked = 0;
            let pendingQuiz = 0;
            let nextChapterId = null;

            statuses.forEach(ch => {
                if (ch.isCompleted) completed++;
                if (ch.isLocked) locked++;
                if (ch.materialsDone && ch.quizExists && !ch.quizPassed) pendingQuiz++;
            });

            const nextCh = statuses.find(ch => !ch.isCompleted && !ch.isLocked);
            if (nextCh) {
                nextChapterId = nextCh.id;
            }

            subjectStats[subject.id] = {
                total,
                completed,
                locked,
                pendingQuiz,
                progressPct: total > 0 ? Math.round((completed / total) * 100) : 0,
                nextChapterId
            };
        });

        res.render('learning/student/subjects', {
            title: 'My Learning Subjects',
            subjects,
            subjectStats,
            currentUser: req.user,
            success: req.query.success,
            error: req.query.error
        });
    } catch (err) {
        logger.error('Student learning subjects failed', err, { userId: req.user.id });
        res.redirect('/student/dashboard?error=Unable to load learning portal');
    }
};

// GET /student/learning/subject/:subjectId
exports.chaptersPage = async (req, res) => {
    try {
        const { subjectId } = req.params;
        const subject = await SubjectMaster.findOne({ where: { id: subjectId, tenant_id: req.user.tenant_id } });
        
        if (!subject) return res.redirect('/student/learning?error=Subject not found');

        const chapters = await getChapterStatuses(req.user.class_id, subjectId, req.user.id, req.user.tenant_id);

        res.render('learning/student/chapters', {
            title: `${subject.subject_name} - Chapters`,
            subject,
            chapters,
            currentUser: req.user,
            success: req.query.success,
            error: req.query.error
        });
    } catch (err) {
        logger.error('Student learning chapters failed', err, { userId: req.user.id });
        res.redirect('/student/learning?error=Unable to load chapters');
    }
};

// GET /student/learning/chapter/:chapterId
exports.materialsPage = async (req, res) => {
    try {
        const { chapterId } = req.params;
        const assignedChapterIds = await getAssignedChapterIds(req.user.class_id);

        const chapter = await LearningChapter.findOne({
            where: { 
                id: chapterId,
                tenant_id: req.user.tenant_id,
                ...buildSharedChapterCondition(req.user.class_id, assignedChapterIds)
            },
            include: [{ model: SubjectMaster }]
        });

        if (!chapter) return res.redirect('/student/learning?error=Chapter not found');

        // Defensive lock validation
        const allSubjectChapters = await getChapterStatuses(req.user.class_id, chapter.subject_id, req.user.id, req.user.tenant_id);
        const currentChapterStatus = allSubjectChapters.find(c => c.id == chapterId);
        
        if (currentChapterStatus && currentChapterStatus.isLocked) {
            logger.warn('Student attempted to access locked chapter via URL', { userId: req.user.id, chapterId });
            return res.redirect(`/student/learning/subject/${chapter.subject_id}?error=This chapter is locked. Please complete the previous chapter first.`);
        }

        let materials = await LearningMaterial.findAll({
            where: { chapter_id: chapterId, tenant_id: req.user.tenant_id },
            order: [['sequence_order', 'ASC']]
        });

        // Append completion status and format embeds
        if (materials.length > 0) {
            const materialIds = materials.map(m => m.id);
            const progress = await LearningMaterialProgress.findAll({
                where: { student_id: req.user.id, material_id: { [Op.in]: materialIds } }
            });
            const completedSet = new Set(progress.map(p => p.material_id));

            materials = materials.map(m => {
                const mObj = m.toJSON();
                mObj.isCompleted = completedSet.has(m.id);
                
                if (typeof mObj.content_data === 'string') {
                    try { mObj.content_data = JSON.parse(mObj.content_data); } catch(e){}
                }

                if (mObj.content_data && mObj.content_data.content) {
                    mObj.content_data.content = unescapeHtml(mObj.content_data.content);
                }
                
                mObj.embedUrl = embedUrlTransformer(m.material_type, mObj.content_data?.content || '');
                return mObj;
            });
        }

        res.render('learning/student/materials', {
            title: chapter.title,
            chapter,
            subject: chapter.SubjectMaster,
            materials,
            currentUser: req.user,
            success: req.query.success,
            error: req.query.error,
            chapterStatus: currentChapterStatus
        });
    } catch (err) {
        logger.error('Student materials page failed', err, { userId: req.user.id });
        res.redirect('/student/learning?error=Unable to load materials');
    }
};

// POST /student/learning/material/:materialId/complete
exports.markMaterialComplete = async (req, res) => {
    try {
        const { materialId } = req.params;
        const material = await LearningMaterial.findOne({ where: { id: materialId, tenant_id: req.user.tenant_id } });
        
        if (!material) {
            return res.redirect('/student/learning?error=Material not found');
        }

        await LearningMaterialProgress.findOrCreate({
            where: { student_id: req.user.id, material_id: materialId },
            defaults: { completed_at: new Date() }
        });

        logger.info('Student completed learning material', { userId: req.user.id, materialId });
        
        return res.redirect(`/student/learning/chapter/${material.chapter_id}`);
    } catch (err) {
        logger.error('Mark material complete failed', err, { userId: req.user.id, materialId });
        return res.redirect('/student/learning?error=Unable to mark material as complete');
    }
};

// GET /student/learning/quiz/:chapterId
exports.startQuiz = async (req, res) => {
    try {
        const { chapterId } = req.params;
        const mapping = await LearningQuizMapping.findOne({
            where: { chapter_id: chapterId },
            include: [
                { model: Test, include: [{ model: TestQuestion, include: [Question] }] },
                { model: LearningChapter }
            ]
        });

        if (!mapping || !mapping.Test) return res.redirect('/student/learning');
        const test = mapping.Test;

        // Strict Validation: Ensure chapter is unlocked and materials are done
        const allStatus = await getChapterStatuses(req.user.class_id, mapping.LearningChapter.subject_id, req.user.id, req.user.tenant_id);
        const myStatus = allStatus.find(c => c.id == chapterId);
        
        if (!myStatus || myStatus.isLocked || !myStatus.materialsDone) {
            logger.warn('Student attempted to start quiz for locked/incomplete chapter', { userId: req.user.id, chapterId });
            return res.redirect(`/student/learning/chapter/${mapping.chapter_id}?error=You must complete all materials before taking the quiz.`);
        }

        const attemptCount = myStatus.attemptsUsed;
        
        if (attemptCount > 0 && myStatus.quizScore !== null) {
            if (!mapping.allow_retry && !myStatus.quizPassed) {
                logger.warn('Student quiz retry blocked (not allowed)', { userId: req.user.id, chapterId });
                return res.redirect(`/student/learning/chapter/${chapterId}?error=Retries are not allowed for this quiz.`);
            }
            if (test.max_attempts > 0 && attemptCount >= test.max_attempts) {
                logger.warn('Student quiz retry blocked (max attempts reached)', { userId: req.user.id, chapterId });
                return res.redirect(`/student/learning/chapter/${chapterId}?error=Maximum attempts reached for this quiz.`);
            }
        }

        // Find any existing result row for this test (we maintain 1 row per user/test for learning)
        let result = await Result.findOne({ where: { user_id: req.user.id, test_id: test.id }});

        if (!result) {
            const orderedIds = shuffle(test.TestQuestions.map(tq => tq.Question.id));
            result = await Result.create({
                user_id: req.user.id,
                test_id: test.id,
                total_questions: test.TestQuestions.length,
                question_order_json: orderedIds,
                start_time: new Date(),
                status: 'in_progress',
                attempt_number: 1,
                tenant_id: req.user.tenant_id
            });
        } else if (result.status !== 'in_progress') {
            // RETRY: Safely update the single existing row instead of creating a new one
            const orderedIds = shuffle(test.TestQuestions.map(tq => tq.Question.id));
            await result.update({
                total_questions: test.TestQuestions.length,
                question_order_json: orderedIds,
                start_time: new Date(),
                end_time: null,
                score: null,
                answers_json: {},
                status: 'in_progress',
                attempt_number: result.attempt_number + 1
            });
        }
        
        const expiresAt = new Date(new Date(result.start_time).getTime() + test.duration * 60 * 1000);
        const questionMap = new Map(test.TestQuestions.map(tq => [tq.Question.id, tq.Question.toJSON()]));
        const questions = result.question_order_json.map(id => questionMap.get(id)).filter(Boolean);

        logger.info('Student started learning quiz', { userId: req.user.id, chapterId, attemptNumber: result.attempt_number });

        res.render('student/exam', {
            title: test.title,
            test,
            questions,
            result,
            expiresAt: expiresAt.toISOString(),
            submitUrl: `/student/learning/quiz/${chapterId}/submit` // Override to isolate submission
        });
    } catch (err) {
        logger.error('Learning start quiz failed', err, { userId: req.user.id, chapterId: req.params.chapterId });
        res.redirect('/student/learning?error=Unable to start quiz');
    }
};

// POST /student/learning/quiz/:chapterId/submit
exports.submitQuiz = async (req, res) => {
    try {
        const { chapterId } = req.params;
        const mapping = await LearningQuizMapping.findOne({
            where: { chapter_id: chapterId },
            include: [{ model: Test, include: [{ model: TestQuestion, include: [Question] }] }]
        });
        if (!mapping || !mapping.Test) return res.redirect('/student/learning');

        const resultId = parseInt(req.body.result_id, 10);
        const result = await Result.findOne({ where: { id: resultId, user_id: req.user.id }});
        if (!result) return res.redirect(`/student/learning/chapter/${mapping.chapter_id}`);

        // Stability: Prevent duplicate submission from refresh/double-click
        if (result.status !== 'in_progress') {
            logger.warn('Duplicate learning quiz submission prevented', { userId: req.user.id, resultId });
            return res.redirect(`/student/learning/quiz/result/${result.id}?chapterId=${chapterId}`);
        }

        const answers = normalizeSubmittedAnswers(req.body);
        const score = calculateScore(mapping.Test.TestQuestions.map(tq => tq.Question), answers);
        
        await result.update({ score, answers_json: answers, end_time: new Date(), status: 'submitted' });

        const maxScore = mapping.Test.TestQuestions.length;
        const pct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
        
        if (pct >= mapping.passing_marks) {
            await LearningProgress.findOrCreate({
                where: { user_id: req.user.id, chapter_id: chapterId },
                defaults: { status: 'completed', completed_at: new Date() }
            }).then(([progress, created]) => {
                if (!created && progress.status !== 'completed') {
                    progress.update({ status: 'completed', completed_at: new Date() });
                }
            }).catch(() => {});
        }

        logger.info('Student submitted learning quiz', { userId: req.user.id, chapterId, score, maxScore });

        res.redirect(`/student/learning/quiz/result/${result.id}?chapterId=${chapterId}`);
    } catch (err) {
        logger.error('Learning submit quiz failed', err, { userId: req.user.id });
        res.redirect('/student/learning?error=Unable to submit quiz');
    }
};

// GET /student/learning/quiz/result/:resultId
exports.quizResult = async (req, res) => {
    try {
        const chapterId = req.query.chapterId;
        const result = await Result.findOne({
            where: { id: req.params.resultId, user_id: req.user.id },
            include: [{ model: Test, where: { tenant_id: req.user.tenant_id }, include: [{ model: TestQuestion, include: [Question] }] }, { model: User }]
        });

        if (!result) return res.redirect('/student/learning');
        const mapping = await LearningQuizMapping.findOne({ 
            where: { test_id: result.test_id },
            include: [{ model: LearningChapter }, { model: Test }]
        });
        if (result.Test && result.Test.TestQuestions) {
            result.Test.Questions = result.Test.TestQuestions.map(tq => fixLegacyUrls(tq.Question.get({ plain: true })));
            result.Test.dataValues.Questions = result.Test.Questions;
        }
        // Look ahead for sequential progression
        let nextChapterId = null;
        if (mapping && mapping.LearningChapter) {
            const assignedChapterIds = await getAssignedChapterIds(req.user.class_id);

            const nextChapter = await LearningChapter.findOne({
                where: { 
                    subject_id: mapping.LearningChapter.subject_id, 
                    sequence_order: { [Op.gt]: mapping.LearningChapter.sequence_order },
                    tenant_id: req.user.tenant_id,
                    ...buildSharedChapterCondition(req.user.class_id, assignedChapterIds)
                },
                order: [['sequence_order', 'ASC']]
            });
            if (nextChapter) nextChapterId = nextChapter.id;
        }
        res.render('learning/student/quiz_result', { 
            title: 'Chapter Progress Result', 
            result, 
            test: result.Test, 
            mapping,
            chapterId,
            nextChapterId,
            success: req.query.success,
            error: req.query.error
        });
    } catch (err) {
        logger.error('Learning quiz result failed', err, { userId: req.user.id });
        res.redirect('/student/learning?error=Unable to view quiz result');
    }
};