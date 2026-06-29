const { Op } = require('sequelize');
const { sequelize, User, Class, SubjectMaster, LearningChapter, LearningMaterial, LearningQuizMapping, Test, Question, TestQuestion, AcademicSession, Result, LearningMaterialProgress, LearningProgress, LearningChapterClass } = require('../models');
const logger = require('../utils/logger');
const subjectAccess = require('../utils/subjectAccess');
const fs = require('fs');
const path = require('path');
const unescapeHtml = require('../utils/unescapeHtml');
const auditLogger = require('../utils/auditLogger');
const { getClasses } = require('../services/classService');

function getLearningUploadDir(tenantId) {
    const projectRoot = path.join(__dirname, '..');
    return path.join(projectRoot, '..', 'uploads', 'tenants', String(tenantId), 'learning');
}

// Reusable function to check if a user can manage a specific chapter.
async function checkChapterAccess(user, chapterId) {
    const chapter = await LearningChapter.findOne({ where: { id: chapterId, tenant_id: user.tenant_id } });
    if (!chapter) return { error: 'Chapter not found', chapter: null };

    const currentUser = await subjectAccess.getUserWithAssignedSubjects(user.id);
    if (currentUser.role !== 'admin' && !subjectAccess.canAccessSubject(currentUser, chapter.subject_id)) {
        return { error: 'Unauthorized', chapter: null };
    }
    return { error: null, chapter };
}

// Reusable function to check if a user can manage a specific material.
async function checkMaterialAccess(user, materialId) {
    const material = await LearningMaterial.findOne({
        where: { id: materialId, tenant_id: user.tenant_id },
        include: [{ model: LearningChapter, attributes: ['id', 'class_id', 'subject_id'] }]
    });
    if (!material) return { error: 'Material not found', material: null };

    const chapterAccess = await checkChapterAccess(user, material.LearningChapter.id);
    if (chapterAccess.error) return { error: chapterAccess.error, material: null };
    return { error: null, material };
}

// GET /learning/teacher/subjects - Renders the main dashboard for the Learning module.
exports.subjectsDashboard = async (req, res) => {
    try {
        const currentUser = await subjectAccess.getUserWithAssignedSubjects(req.user.id);

        // Fetch all classes and the subjects assigned to the current teacher.
        const [assignedClasses, assignedSubjects] = await Promise.all([
            getClasses(req.user.tenant_id, { includeInactive: true }),
            SubjectMaster.findAll({
                where: { ...subjectAccess.assignedSubjectWhere(currentUser), tenant_id: req.user.tenant_id },
                order: [['subject_name', 'ASC']]
            })
        ]);

        const classIds = assignedClasses.map(c => c.id);
        const subjectIds = assignedSubjects.map(s => s.id);

        let chapterClasses = [];
        if (classIds.length > 0) {
            chapterClasses = await LearningChapterClass.findAll({
                where: { class_id: { [Op.in]: classIds } },
                attributes: ['chapter_id', 'class_id']
            });
        }
        const assignedChapterIds = chapterClasses.map(lcc => lcc.chapter_id);

        let chapters = [];
        if (classIds.length > 0 && subjectIds.length > 0) {
            const chapterCondition = assignedChapterIds.length > 0
                ? { [Op.or]: [{ class_id: { [Op.in]: classIds } }, { id: { [Op.in]: assignedChapterIds } }] }
                : { class_id: { [Op.in]: classIds } };

            chapters = await LearningChapter.findAll({
                where: {
                    ...chapterCondition,
                    tenant_id: req.user.tenant_id,
                    subject_id: { [Op.in]: subjectIds }
                },
                include: [
                    { model: LearningMaterial, attributes: ['id'] },
                    { model: LearningQuizMapping, attributes: ['id'] }
                ]
            });
        }

        const statsMap = {};
        assignedClasses.forEach(c => {
            statsMap[c.id] = {};
            assignedSubjects.forEach(s => {
                statsMap[c.id][s.id] = { total: 0, ready: 0, missingQuiz: 0, empty: 0 };
            });
        });

        const chapterClassMap = {};
        chapterClasses.forEach(m => {
            if (!chapterClassMap[m.chapter_id]) chapterClassMap[m.chapter_id] = [];
            chapterClassMap[m.chapter_id].push(m.class_id);
        });

        chapters.forEach(ch => {
            const classesForChapter = new Set([ch.class_id, ...(chapterClassMap[ch.id] || [])]);
            
            classesForChapter.forEach(cId => {
                if (statsMap[cId] && statsMap[cId][ch.subject_id]) {
                    const stats = statsMap[cId][ch.subject_id];
                    stats.total++;
                    const hasMaterials = ch.LearningMaterials && ch.LearningMaterials.length > 0;
                    const hasQuiz = ch.LearningQuizMappings && ch.LearningQuizMappings.length > 0;
                    if (hasMaterials && hasQuiz) stats.ready++;
                    else if (hasMaterials && !hasQuiz) stats.missingQuiz++;
                    else stats.empty++;
                }
            });
        });

        res.render('learning/teacher/subjects', {
            title: 'Learning Management',
            assignedClasses,
            assignedSubjects,
            statsMap,
            currentUser: req.user,
            success: req.query.success,
            error: req.query.error,
        });

    } catch (err) {
        logger.error('Learning subjects dashboard failed', err, { userId: req.user.id });
        res.redirect('/teacher/dashboard?error=Unable to load Learning module');
    }
};

// GET /learning/teacher/chapters/:classId/:subjectId - Renders the chapter management page.
exports.chaptersPage = async (req, res) => {
    try {
        const { classId, subjectId } = req.params;
        const currentUser = await subjectAccess.getUserWithAssignedSubjects(req.user.id);

        // Security: Ensure teacher has access to the requested subject.
        if (currentUser.role !== 'admin' && !subjectAccess.canAccessSubject(currentUser, subjectId)) {
            return subjectAccess.forbidden(res);
        }

        let assignedChapterIds = [];
        const chapterClasses = await LearningChapterClass.findAll({ where: { class_id: classId }, attributes: ['chapter_id'] });
        assignedChapterIds = chapterClasses.map(lcc => lcc.chapter_id);

        const chapterCondition = assignedChapterIds.length > 0 
            ? { [Op.or]: [{ class_id: classId }, { id: { [Op.in]: assignedChapterIds } }] }
            : { class_id: classId };

        const [currentClass, currentSubject, chapters, allTeacherClasses] = await Promise.all([
            Class.findOne({ where: { id: classId, tenant_id: req.user.tenant_id } }),
            SubjectMaster.findOne({ where: { id: subjectId, tenant_id: req.user.tenant_id } }),
            LearningChapter.findAll({
                where: { 
                    subject_id: subjectId,
                    tenant_id: req.user.tenant_id,
                    ...chapterCondition
                },
                order: [['sequence_order', 'ASC']],
                include: [
                    { model: LearningMaterial, attributes: ['id'] },
                    { model: LearningQuizMapping, include: [{ model: Test, attributes: ['id'] }] }
                ]
            }),
            getClasses(req.user.tenant_id, { includeInactive: true })
        ]);

        if (!currentClass || !currentSubject) {
            return res.redirect('/learning/teacher/subjects?error=Invalid class or subject');
        }

        const chapterIds = chapters.map(c => c.id);
        let chapterClassesMappings = [];
        if (chapterIds.length > 0) {
            chapterClassesMappings = await LearningChapterClass.findAll({
                where: { chapter_id: { [Op.in]: chapterIds } },
                attributes: ['chapter_id', 'class_id']
            });
        }
        
        const chapterClassMap = {};
        chapterClassesMappings.forEach(m => {
            if (!chapterClassMap[m.chapter_id]) chapterClassMap[m.chapter_id] = [];
            chapterClassMap[m.chapter_id].push(m.class_id);
        });

        const students = await User.findAll({
            where: { class_id: classId, role: 'student', is_active: true, tenant_id: req.user.tenant_id },
            attributes: ['id', 'name', 'roll_number'],
            order: [['name', 'ASC']]
        });
        const totalStudents = students.length;

        const testIds = [];
        const testPassingMarks = {};
        const testToChapter = {};
        chapters.forEach(c => {
            if (c.LearningQuizMappings && c.LearningQuizMappings.length > 0) {
                const mapping = c.LearningQuizMappings[0];
                testIds.push(mapping.test_id);
                testPassingMarks[mapping.test_id] = mapping.passing_marks;
                testToChapter[mapping.test_id] = c.id;
            }
        });

        const chapterStudentQuizStatus = {}; 
        if (testIds.length > 0) {
            const results = await Result.findAll({
                where: { test_id: { [Op.in]: testIds }, status: { [Op.in]: ['submitted', 'expired'] } },
                attributes: ['test_id', 'user_id', 'score', 'total_questions']
            });
            
            results.forEach(r => {
                const chapterId = testToChapter[r.test_id];
                if (!chapterStudentQuizStatus[chapterId]) chapterStudentQuizStatus[chapterId] = {};
                const pct = r.total_questions > 0 ? Math.round((r.score / r.total_questions) * 100) : 0;
                
                if (!chapterStudentQuizStatus[chapterId][r.user_id] || pct > chapterStudentQuizStatus[chapterId][r.user_id].pct) {
                    chapterStudentQuizStatus[chapterId][r.user_id] = { pct, passed: pct >= testPassingMarks[r.test_id] };
                }
            });
        }

        const materialIdsToChapter = {};
        const allMaterialIds = [];
        chapters.forEach(c => {
            if (!c.LearningQuizMappings || c.LearningQuizMappings.length === 0) {
                if (c.LearningMaterials && c.LearningMaterials.length > 0) {
                    c.LearningMaterials.forEach(m => {
                        materialIdsToChapter[m.id] = c.id;
                        allMaterialIds.push(m.id);
                    });
                }
            }
        });

        const chapterStudentProgress = {};

        if (allMaterialIds.length > 0) {
            const matProgress = await LearningMaterialProgress.findAll({
                where: { material_id: { [Op.in]: allMaterialIds } },
                attributes: ['student_id', 'material_id']
            });
            
            matProgress.forEach(p => {
                const chapterId = materialIdsToChapter[p.material_id];
                if (!chapterStudentProgress[chapterId]) chapterStudentProgress[chapterId] = {};
                if (!chapterStudentProgress[chapterId][p.student_id]) chapterStudentProgress[chapterId][p.student_id] = new Set();
                chapterStudentProgress[chapterId][p.student_id].add(p.material_id);
            });
        }

        const chapterProgressRecords = await LearningProgress.findAll({
            where: { chapter_id: { [Op.in]: chapters.map(c => c.id) }, status: 'completed' },
            attributes: ['user_id', 'chapter_id']
        });
        const permanentlyCompletedMap = {};
        chapterProgressRecords.forEach(p => {
            if (!permanentlyCompletedMap[p.chapter_id]) permanentlyCompletedMap[p.chapter_id] = new Set();
            permanentlyCompletedMap[p.chapter_id].add(p.user_id);
        });

        const enrichedChapters = chapters.map(ch => {
            const json = ch.toJSON();
            const hasMaterials = json.LearningMaterials && json.LearningMaterials.length > 0;
            const hasQuiz = json.LearningQuizMappings && json.LearningQuizMappings.length > 0;
            
            const mappedClasses = chapterClassMap[ch.id] || [];
            json.selectedClassIds = mappedClasses.length > 0 ? mappedClasses : [json.class_id];

            if (hasMaterials && hasQuiz) json.status = 'READY';
            else if (hasMaterials && !hasQuiz) json.status = 'MATERIALS ONLY';
            else json.status = 'EMPTY';
            
            json.materialCount = json.LearningMaterials ? json.LearningMaterials.length : 0;
            json.quizData = hasQuiz ? json.LearningQuizMappings[0] : null;

            const studentDetails = { completed: [], failed: [], pending: [] };
            const stats = { completed: 0, passed: 0, failed: 0 };

            if (json.status !== 'EMPTY') {
                students.forEach(student => {
                    const sid = student.id;
                    let materialsDone = true;
                    if (json.materialCount > 0) {
                        const completedSet = chapterStudentProgress[ch.id] && chapterStudentProgress[ch.id][sid];
                        if (!completedSet || completedSet.size < json.materialCount) materialsDone = false;
                    }

                    let quizPassed = true;
                    let quizFailed = false;
                    let pct = null;

                    if (hasQuiz) {
                        quizPassed = false;
                        const sqs = chapterStudentQuizStatus[ch.id] && chapterStudentQuizStatus[ch.id][sid];
                        if (sqs) {
                            pct = sqs.pct;
                            if (sqs.passed) { quizPassed = true; stats.passed++; }
                            else { quizFailed = true; stats.failed++; }
                        }
                    }

                    const isPermanentlyCompleted = permanentlyCompletedMap[ch.id] && permanentlyCompletedMap[ch.id].has(sid);
                    const isCompleted = isPermanentlyCompleted || (materialsDone && quizPassed);

                    if (isPermanentlyCompleted) {
                        quizPassed = true;
                        quizFailed = false;
                    }

                    const sInfo = { name: student.name, roll: student.roll_number || '-', pct };

                    if (isCompleted) {
                        studentDetails.completed.push(sInfo);
                        stats.completed++;
                    } else if (quizFailed) {
                        studentDetails.failed.push(sInfo);
                    } else {
                        studentDetails.pending.push(sInfo);
                    }
                });
            }
            
            json.studentDetails = studentDetails;
            json.stats = stats;
            return json;
        });

        res.render('learning/teacher/chapters', {
            title: `Chapters for ${currentSubject.subject_name}`,
            chapters: enrichedChapters,
            currentClass,
            currentSubject,
            allTeacherClasses,
            classes: allTeacherClasses,
            totalStudents,
            currentUser: req.user,
            success: req.query.success,
            error: req.query.error,
        });
    } catch (err) {
        logger.error('Learning chapters page failed', err, { userId: req.user.id, params: req.params });
        res.redirect('/learning/teacher/subjects?error=Unable to load chapters');
    }
};

// POST /learning/teacher/chapters - Handles creation of a new chapter.
exports.createChapter = async (req, res) => {
    const { title, description, unlock_type, subject_id } = req.body;
    const raw_class_ids = req.body.class_ids || req.body['class_ids[]'] || req.body.class_id;
    const class_ids = raw_class_ids ? (Array.isArray(raw_class_ids) ? raw_class_ids : [raw_class_ids]).filter(Boolean) : [];
    const class_id = class_ids.length > 0 ? class_ids[0] : null;
    const redirectUrl = class_id ? `/learning/teacher/chapters/${class_id}/${subject_id}` : '/learning/teacher/subjects';

    const transaction = await sequelize.transaction();

    try {
        const currentUser = await subjectAccess.getUserWithAssignedSubjects(req.user.id);
        if (currentUser.role !== 'admin' && !subjectAccess.canAccessSubject(currentUser, subject_id)) {
            await transaction.rollback();
            return subjectAccess.forbidden(res);
        }
        
        const validSubject = await SubjectMaster.findOne({ 
            where: { id: subject_id, tenant_id: req.user.tenant_id },
            transaction 
        });
        if (!validSubject) {
            await transaction.rollback();
            return res.redirect(`${redirectUrl}?error=Invalid or unauthorized subject`);
        }

        if (!title || !title.trim() || !class_id) {
            await transaction.rollback();
            return res.redirect(`${redirectUrl}?error=Chapter title and at least one class are required`);
        }

        // Validation: Prevent duplicate chapter titles within the same class/subject.
        const existingChapter = await LearningChapter.findOne({
            where: { title: title.trim(), class_id, subject_id, tenant_id: req.user.tenant_id },
            transaction
        });

        if (existingChapter) {
            await transaction.rollback();
            return res.redirect(`${redirectUrl}?error=A chapter with this title already exists for this class and subject`);
        }

        const maxSequence = await LearningChapter.max('sequence_order', {
            where: { class_id, subject_id, tenant_id: req.user.tenant_id },
            transaction
        });

        if (class_ids.length > 0) {
            const validClasses = await Class.count({ where: { id: { [Op.in]: class_ids }, tenant_id: req.user.tenant_id }, transaction });
            if (validClasses !== class_ids.length) {
                await transaction.rollback();
                return res.redirect(`${redirectUrl}?error=One or more selected classes are invalid or unauthorized`);
            }
        }

        const chapter = await LearningChapter.create({
            title: title.trim(),
            description: description ? description.trim() : null,
            unlock_type: ['free', 'sequential'].includes(unlock_type) ? unlock_type : 'free',
            class_id,
            subject_id,
            sequence_order: (maxSequence || 0) + 1,
            tenant_id: req.user.tenant_id,
            created_by: req.user.id,
        }, { transaction });

        if (class_ids.length > 0) {
            const chapterClassesData = class_ids.map(cid => ({
                chapter_id: chapter.id,
                class_id: parseInt(cid, 10)
            }));
            await LearningChapterClass.bulkCreate(chapterClassesData, { transaction });
        }

        await transaction.commit();
        
        auditLogger.log({
            req,
            tenantId: req.user.tenant_id,
            userId: req.user.id,
            role: req.user.role,
            action: 'Learning Chapter Created',
            entityType: 'LearningChapter',
            entityId: chapter.id,
            details: { title: chapter.title }
        });
        
        return res.redirect(`${redirectUrl}?success=Chapter created successfully`);

    } catch (err) {
        await transaction.rollback();
        logger.error('Create learning chapter failed', err, { userId: req.user.id, body: req.body });
        return res.redirect(`${redirectUrl}?error=Unable to create chapter`);
    }
};

// POST /learning/teacher/chapters/:id/edit - Handles updates to an existing chapter.
exports.updateChapter = async (req, res) => {
    const { id } = req.params;
    const { title, description, unlock_type } = req.body;
    const raw_class_ids = req.body.class_ids || req.body['class_ids[]'] || req.body.class_id;
    const class_ids = raw_class_ids ? (Array.isArray(raw_class_ids) ? raw_class_ids : [raw_class_ids]).filter(Boolean) : [];
    const class_id = class_ids.length > 0 ? class_ids[0] : null;
    let chapter;
    const transaction = await sequelize.transaction();

    try {
        const accessCheck = await checkChapterAccess(req.user, id);
        if (accessCheck.error) {
            await transaction.rollback();
            return subjectAccess.forbidden(res, accessCheck.error);
        }
        chapter = accessCheck.chapter;

        if (!title || !title.trim() || !class_id) {
            await transaction.rollback();
            return res.redirect(`/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}?error=Chapter title and at least one class are required`);
        }

        const existingChapter = await LearningChapter.findOne({
            where: {
                title: title.trim(),
                class_id: class_id,
                subject_id: chapter.subject_id,
                id: { [Op.ne]: id },
                tenant_id: req.user.tenant_id
            },
            transaction
        });

        if (existingChapter) {
            await transaction.rollback();
            return res.redirect(`/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}?error=Another chapter with this title already exists`);
        }

        if (class_ids.length > 0) {
            const validClasses = await Class.count({ where: { id: { [Op.in]: class_ids }, tenant_id: req.user.tenant_id }, transaction });
            if (validClasses !== class_ids.length) {
                await transaction.rollback();
                return res.redirect(`/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}?error=One or more selected classes are invalid or unauthorized`);
            }
        }

        await chapter.update({
            title: title.trim(),
            description: description ? description.trim() : null,
            unlock_type: ['free', 'sequential'].includes(unlock_type) ? unlock_type : 'free',
            class_id: parseInt(class_id, 10),
            updated_by: req.user.id,
        }, { transaction });

        if (class_ids.length > 0) {
            await LearningChapterClass.destroy({ where: { chapter_id: chapter.id }, transaction });
            const chapterClassesData = class_ids.map(cid => ({
                chapter_id: chapter.id,
                class_id: parseInt(cid, 10)
            }));
            await LearningChapterClass.bulkCreate(chapterClassesData, { transaction });
        }

        await transaction.commit();
        
        auditLogger.log({
            req,
            tenantId: req.user.tenant_id,
            userId: req.user.id,
            role: req.user.role,
            action: 'Learning Chapter Updated',
            entityType: 'LearningChapter',
            entityId: chapter.id,
            details: { title: chapter.title }
        });
        
        return res.redirect(`/learning/teacher/chapters/${class_id}/${chapter.subject_id}?success=Chapter updated successfully`);
    } catch (err) {
        await transaction.rollback();
        logger.error('Update learning chapter failed', err, { userId: req.user.id, chapterId: id });
        const redirectUrl = chapter ? `/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}` : '/learning/teacher/subjects';
        return res.redirect(`${redirectUrl}?error=Unable to update chapter`);
    }
};

// POST /learning/teacher/chapters/:id/delete - Handles soft-deleting a chapter.
exports.deleteChapter = async (req, res) => {
    const { id } = req.params;
    let chapter;
    const transaction = await sequelize.transaction();

    try {
        const accessCheck = await checkChapterAccess(req.user, id);
        if (accessCheck.error) {
            await transaction.rollback();
            return subjectAccess.forbidden(res, accessCheck.error);
        }
        chapter = accessCheck.chapter;

        // 1. Cleanup Material Progress and Materials
        const materials = await LearningMaterial.findAll({ where: { chapter_id: chapter.id }, transaction });
        const materialIds = materials.map(m => m.id);
        if (materialIds.length > 0) {
            await LearningMaterialProgress.destroy({ where: { material_id: { [Op.in]: materialIds } }, transaction });
            await LearningMaterial.destroy({ where: { chapter_id: chapter.id }, force: true, transaction });
        }

        // 2. Cleanup Quiz Mappings and Results
        const mappings = await LearningQuizMapping.findAll({ where: { chapter_id: chapter.id }, transaction });
        
        await LearningQuizMapping.destroy({ where: { chapter_id: chapter.id }, transaction });
        
        for (const mapping of mappings) {
            await Result.destroy({ where: { test_id: mapping.test_id }, transaction });
            await TestQuestion.destroy({ where: { test_id: mapping.test_id }, transaction });
            await Test.destroy({ where: { id: mapping.test_id }, transaction });
        }
        
        await sequelize.models.LearningProgress.destroy({ where: { chapter_id: chapter.id }, transaction });

        // Cleanup Chapter PDF Directory entirely
        const cls = await Class.findOne({ where: { id: chapter.class_id, tenant_id: req.user.tenant_id }, transaction });
        const subj = await SubjectMaster.findOne({ where: { id: chapter.subject_id, tenant_id: req.user.tenant_id }, transaction });
        if (cls && subj) {
            const sanitizeName = (str) => String(str).replace(/[^a-z0-9]/gi, '_').toLowerCase();
            const baseDir = getLearningUploadDir(req.user.tenant_id);
            const chapterDir = path.join(baseDir, sanitizeName(cls.class_name), sanitizeName(subj.subject_name), sanitizeName(chapter.title));
            if (fs.existsSync(chapterDir)) {
                try { fs.rmSync(chapterDir, { recursive: true, force: true }); } catch(e) { logger.error('Failed to delete chapter dir', e); }
            }
        }

        // 3. Delete Chapter
        await chapter.destroy({ force: true, transaction }); 

        // 4. Re-sequence remaining chapters to fill the gap.
        const remainingChapters = await LearningChapter.findAll({
            where: { class_id: chapter.class_id, subject_id: chapter.subject_id, tenant_id: req.user.tenant_id },
            order: [['sequence_order', 'ASC']],
            transaction
        });

        for (let i = 0; i < remainingChapters.length; i++) {
            await remainingChapters[i].update({ sequence_order: i + 1 }, { transaction });
        }

        await transaction.commit();
        
        auditLogger.log({
            req,
            tenantId: req.user.tenant_id,
            userId: req.user.id,
            role: req.user.role,
            action: 'Learning Chapter Deleted',
            entityType: 'LearningChapter',
            entityId: id
        });
        
        return res.redirect(`/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}?success=Chapter deleted successfully`);
    } catch (err) {
        if (transaction.finished !== 'commit' && transaction.finished !== 'rollback') {
            await transaction.rollback();
        }
        logger.error('Delete learning chapter failed', err, { userId: req.user.id, chapterId: id });
        const redirectUrl = chapter ? `/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}` : '/learning/teacher/subjects';
        return res.redirect(`${redirectUrl}?error=Unable to delete chapter`);
    }
};

// POST /learning/teacher/chapters/:id/reorder - Handles moving a chapter up or down.
exports.reorderChapter = async (req, res) => {
    const { id } = req.params;
    const { direction } = req.body; // 'up' or 'down'
    let chapter;

    const transaction = await sequelize.transaction();
    try {
        const accessCheck = await checkChapterAccess(req.user, id);
        if (accessCheck.error) {
            await transaction.rollback();
            return subjectAccess.forbidden(res, accessCheck.error);
        }
        chapter = accessCheck.chapter;

        const currentOrder = chapter.sequence_order;
        let sibling;
        let newOrder;

        if (direction === 'up' && currentOrder > 1) {
            newOrder = currentOrder - 1;
        } else if (direction === 'down') {
            newOrder = currentOrder + 1;
        } else {
            await transaction.rollback();
            return res.redirect(`/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}`);
        }

        sibling = await LearningChapter.findOne({
            where: {
                class_id: chapter.class_id,
                subject_id: chapter.subject_id,
                tenant_id: req.user.tenant_id,
                sequence_order: newOrder
            },
            transaction
        });

        if (sibling) {
            // Swap sequence numbers
            await chapter.update({ sequence_order: newOrder }, { transaction });
            await sibling.update({ sequence_order: currentOrder }, { transaction });
        }

        await transaction.commit();
        return res.redirect(`/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}`);

    } catch (err) {
        await transaction.rollback();
        logger.error('Reorder learning chapter failed', err, { userId: req.user.id, chapterId: id });
        const redirectUrl = chapter ? `/learning/teacher/chapters/${chapter.class_id}/${chapter.subject_id}` : '/learning/teacher/subjects';
        return res.redirect(`${redirectUrl}?error=Unable to reorder chapter`);
    }
};

// GET /learning/teacher/chapters/:chapterId/materials - Renders the material management page.
exports.materialsPage = async (req, res) => {
    const { chapterId } = req.params;
    try {
        const accessCheck = await checkChapterAccess(req.user, chapterId);
        if (accessCheck.error) return subjectAccess.forbidden(res, accessCheck.error);
        const chapter = accessCheck.chapter;

        const [materialsRaw, currentClass, currentSubject] = await Promise.all([
            LearningMaterial.findAll({
                where: { chapter_id: chapterId, tenant_id: req.user.tenant_id },
                order: [['sequence_order', 'ASC']]
            }),
            Class.findOne({ where: { id: chapter.class_id, tenant_id: req.user.tenant_id } }),
            SubjectMaster.findOne({ where: { id: chapter.subject_id, tenant_id: req.user.tenant_id } })
        ]);
        
        const materials = materialsRaw.map(m => {
            const mObj = m.toJSON();
            if (typeof mObj.content_data === 'string') {
                try { mObj.content_data = JSON.parse(mObj.content_data); } catch(e){}
            }
            if (mObj.content_data && mObj.content_data.content) {
                mObj.content_data.content = unescapeHtml(mObj.content_data.content);
            }
            return mObj;
        });

        res.render('learning/teacher/materials', {
            title: `Materials for ${chapter.title}`,
            chapter,
            materials,
            currentClass,
            currentSubject,
            currentUser: req.user,
            success: req.query.success,
            error: req.query.error,
        });
    } catch (err) {
        logger.error('Learning materials page failed', err, { userId: req.user.id, chapterId });
        res.redirect('/learning/teacher/subjects?error=Unable to load materials');
    }
};

// POST /learning/teacher/chapters/:chapterId/materials - Handles creation of a new material.
exports.createMaterial = async (req, res) => {
    const { chapterId } = req.params;
    const { title, material_type, content } = req.body;
    const redirectUrl = `/learning/teacher/chapters/${chapterId}/materials`;

    try {
        const accessCheck = await checkChapterAccess(req.user, chapterId);
        if (accessCheck.error) return subjectAccess.forbidden(res, accessCheck.error);

        if (!title || !title.trim() || !content || !content.trim()) {
            return res.redirect(`${redirectUrl}?error=Title and content are required`);
        }

        const validTypes = ['pdf', 'notes', 'youtube', 'drive_video', 'embed'];
        if (!validTypes.includes(material_type)) {
            return res.redirect(`${redirectUrl}?error=Invalid material type`);
        }

        const maxSequence = await LearningMaterial.max('sequence_order', {
            where: { chapter_id: chapterId, tenant_id: req.user.tenant_id }
        });

        const material = await LearningMaterial.create({
            chapter_id: chapterId,
            title: title.trim(),
            material_type,
            content_data: { content: content.trim() }, // Store content in a flexible JSON object
            sequence_order: (maxSequence || 0) + 1,
            tenant_id: req.user.tenant_id,
            created_by: req.user.id,
        });

        auditLogger.log({
            req,
            tenantId: req.user.tenant_id,
            userId: req.user.id,
            role: req.user.role,
            action: 'Learning Material Uploaded',
            entityType: 'LearningMaterial',
            entityId: material.id,
            details: { title: material.title, type: material.material_type }
        });

        return res.redirect(`${redirectUrl}?success=Material added successfully`);
    } catch (err) {
        logger.error('Create learning material failed', err, { userId: req.user.id, chapterId });
        return res.redirect(`${redirectUrl}?error=Unable to add material`);
    }
};

// POST /materials/:id/edit - Handles updates to an existing material.
exports.updateMaterial = async (req, res) => {
    const { id } = req.params;
    const { title, material_type, content } = req.body;
    let material;

    try {
        const accessCheck = await checkMaterialAccess(req.user, id);
        if (accessCheck.error) return subjectAccess.forbidden(res, accessCheck.error);
        material = accessCheck.material;

        const redirectUrl = `/learning/teacher/chapters/${material.chapter_id}/materials`;

        if (!title || !title.trim() || !content || !content.trim()) {
            return res.redirect(`${redirectUrl}?error=Title and content are required`);
        }

        let finalContent = content.trim();
        
        // Cleanup old PDF if exists and replaced
        let currentData = material.content_data;
        if (typeof currentData === 'string') {
            try { currentData = JSON.parse(currentData); } catch(e){}
        }
        let oldContent = currentData?.content || '';
        oldContent = unescapeHtml(oldContent);
        
        if (material.material_type === 'pdf' && oldContent && typeof oldContent === 'string' && (oldContent.includes('/examportal_uploads/learning/') || oldContent.includes('/uploads/tenants/'))) {
            if (material_type !== 'pdf' || finalContent !== oldContent) {
                const urlPathMatch = oldContent.match(/(?:\/examportal_uploads|\/uploads\/tenants\/\d+)\/learning\/(.*)$/);
                if (urlPathMatch) {
                    const relativePath = urlPathMatch[1];
                    const baseDir = getLearningUploadDir(req.user.tenant_id);
                    const oldPath = path.join(baseDir, relativePath);
                    
                    if (path.resolve(oldPath).startsWith(path.resolve(baseDir)) && fs.existsSync(oldPath)) {
                        try { fs.unlinkSync(oldPath); } catch(e) { logger.error('Failed to delete PDF', e); }
                    }
                }
            }
        }

        await material.update({
            title: title.trim(),
            material_type,
            content_data: { content: finalContent },
            updated_by: req.user.id,
        });

        auditLogger.log({
            req,
            tenantId: req.user.tenant_id,
            userId: req.user.id,
            role: req.user.role,
            action: 'Learning Material Updated',
            entityType: 'LearningMaterial',
            entityId: material.id,
            details: { title: title.trim(), type: material_type }
        });

        return res.redirect(`${redirectUrl}?success=Material updated successfully`);
    } catch (err) {
        logger.error('Update learning material failed', err, { userId: req.user.id, materialId: id });
        const redirectUrl = material ? `/learning/teacher/chapters/${material.chapter_id}/materials` : '/learning/teacher/subjects';
        return res.redirect(`${redirectUrl}?error=Unable to update material`);
    }
};

// POST /materials/:id/delete - Handles soft-deleting a material.
exports.deleteMaterial = async (req, res) => {
    const { id } = req.params;
    let material;
    const transaction = await sequelize.transaction();

    try {
        const accessCheck = await checkMaterialAccess(req.user, id);
        if (accessCheck.error) {
            await transaction.rollback();
            return subjectAccess.forbidden(res, accessCheck.error);
        }
        material = accessCheck.material;

        // 1. Cleanup Progress
        await LearningMaterialProgress.destroy({ where: { material_id: material.id }, transaction });

        // Cleanup old PDF if exists
        let currentData = material.content_data;
        if (typeof currentData === 'string') {
            try { currentData = JSON.parse(currentData); } catch(e){}
        }
        let oldContent = currentData?.content || '';
        oldContent = unescapeHtml(oldContent);
        
        if (material.material_type === 'pdf' && oldContent && typeof oldContent === 'string' && (oldContent.includes('/examportal_uploads/learning/') || oldContent.includes('/uploads/tenants/'))) {
            const urlPathMatch = oldContent.match(/(?:\/examportal_uploads|\/uploads\/tenants\/\d+)\/learning\/(.*)$/);
            if (urlPathMatch) {
                const relativePath = urlPathMatch[1];
                const baseDir = getLearningUploadDir(req.user.tenant_id);
                const oldPath = path.join(baseDir, relativePath);
                
                if (path.resolve(oldPath).startsWith(path.resolve(baseDir)) && fs.existsSync(oldPath)) {
                    try { fs.unlinkSync(oldPath); } catch(e) { logger.error('Failed to delete PDF', e); }
                }
            }
        }

        // 2. Delete Material
        await material.destroy({ force: true, transaction });

        // 3. Re-sequence remaining materials
        const remaining = await LearningMaterial.findAll({
            where: { chapter_id: material.chapter_id, tenant_id: req.user.tenant_id },
            order: [['sequence_order', 'ASC']],
            transaction
        });

        await Promise.all(remaining.map((item, index) =>
            item.update({ sequence_order: index + 1 }, { transaction })
        ));
        await transaction.commit();

        auditLogger.log({
            req,
            tenantId: req.user.tenant_id,
            userId: req.user.id,
            role: req.user.role,
            action: 'Learning Material Deleted',
            entityType: 'LearningMaterial',
            entityId: id
        });

        return res.redirect(`/learning/teacher/chapters/${material.chapter_id}/materials?success=Material deleted`);
    } catch (err) {
        if (transaction.finished !== 'commit' && transaction.finished !== 'rollback') {
            await transaction.rollback();
        }
        logger.error('Delete learning material failed', err, { userId: req.user.id, materialId: id });
        const redirectUrl = material ? `/learning/teacher/chapters/${material.chapter_id}/materials` : '/learning/teacher/subjects';
        return res.redirect(`${redirectUrl}?error=Unable to delete material`);
    }
};

// POST /materials/:id/reorder - Handles moving a material up or down.
exports.reorderMaterial = async (req, res) => {
    const { id } = req.params;
    const { direction } = req.body;
    let material;

    const transaction = await sequelize.transaction();
    try {
        const accessCheck = await checkMaterialAccess(req.user, id);
        if (accessCheck.error) {
            await transaction.rollback();
            return subjectAccess.forbidden(res, accessCheck.error);
        }
        material = accessCheck.material;

        const currentOrder = material.sequence_order;
        const newOrder = direction === 'up' ? currentOrder - 1 : currentOrder + 1;

        const sibling = await LearningMaterial.findOne({
            where: { chapter_id: material.chapter_id, sequence_order: newOrder, tenant_id: req.user.tenant_id },
            transaction
        });

        if (sibling) {
            await material.update({ sequence_order: newOrder }, { transaction });
            await sibling.update({ sequence_order: currentOrder }, { transaction });
        }

        await transaction.commit();
        return res.redirect(`/learning/teacher/chapters/${material.chapter_id}/materials`);
    } catch (err) {
        await transaction.rollback();
        logger.error('Reorder learning material failed', err, { userId: req.user.id, materialId: id });
        const redirectUrl = material ? `/learning/teacher/chapters/${material.chapter_id}/materials` : '/learning/teacher/subjects';
        return res.redirect(`${redirectUrl}?error=Unable to reorder material`);
    }
};

// GET /learning/teacher/chapters/:chapterId/quiz - Renders the Quiz Management page
exports.quizPage = async (req, res) => {
    const { chapterId } = req.params;
    try {
        const accessCheck = await checkChapterAccess(req.user, chapterId);
        if (accessCheck.error) return subjectAccess.forbidden(res, accessCheck.error);
        const chapter = accessCheck.chapter;

        const [questions, mapping] = await Promise.all([
            Question.findAll({ where: { subject_id: chapter.subject_id, tenant_id: req.user.tenant_id }, order: [['created_at', 'DESC']] }),
            LearningQuizMapping.findOne({ 
                where: { chapter_id: chapterId }, 
                include: [{ model: Test, include: [{ model: TestQuestion }] }] 
            })
        ]);

        const selectedQids = mapping && mapping.Test ? mapping.Test.TestQuestions.map(tq => tq.question_id) : [];

        res.render('learning/teacher/quiz', {
            title: `Manage Quiz for ${chapter.title}`,
            chapter,
            questions,
            mapping,
            selectedQids,
            currentUser: req.user,
            success: req.query.success,
            error: req.query.error,
        });
    } catch (err) {
        logger.error('Learning quiz page failed', err, { userId: req.user.id, chapterId });
        res.redirect(`/learning/teacher/chapters/${chapterId}/materials?error=Unable to load quiz management`);
    }
};

// POST /learning/teacher/chapters/:chapterId/quiz - Creates or updates the chapter quiz
exports.saveQuiz = async (req, res) => {
    const { chapterId } = req.params;
    const { passing_marks, duration, max_attempts, allow_retry, question_ids } = req.body;
    const transaction = await sequelize.transaction();

    try {
        const accessCheck = await checkChapterAccess(req.user, chapterId);
        if (accessCheck.error) {
            await transaction.rollback();
            return subjectAccess.forbidden(res, accessCheck.error);
        }
        const chapter = accessCheck.chapter;

        const qIds = Array.isArray(question_ids) ? question_ids : (question_ids ? [question_ids] : []);
        if (qIds.length === 0) {
            await transaction.rollback();
            return res.redirect(`/learning/teacher/chapters/${chapterId}/quiz?error=At least one question must be selected`);
        }

        let mapping = await LearningQuizMapping.findOne({ where: { chapter_id: chapterId }, transaction });
        let test;

        if (mapping) {
            test = await Test.findOne({ where: { id: mapping.test_id, tenant_id: req.user.tenant_id }, transaction });
            await test.update({
                title: `Chapter Quiz: ${chapter.title}`,
                duration: parseInt(duration, 10),
                max_attempts: parseInt(max_attempts, 10) || 0,
            }, { transaction });

            await mapping.update({
                passing_marks: parseInt(passing_marks, 10),
                allow_retry: allow_retry === 'true',
                updated_by: req.user.id
            }, { transaction });
        } else {
            const currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: req.user.tenant_id }, transaction });
            
            test = await Test.create({
                title: `Chapter Quiz: ${chapter.title}`,
                subject_id: chapter.subject_id,
                subject: (await SubjectMaster.findOne({ where: { id: chapter.subject_id, tenant_id: req.user.tenant_id }, transaction })).subject_name,
                type: 'learning_quiz',
                module_type: 'learning',
                duration: parseInt(duration, 10),
                class_id: chapter.class_id,
                start_time: new Date(),
                end_time: new Date('2099-12-31'), // Evergreen
                max_attempts: parseInt(max_attempts, 10) || 0,
                is_published: true,
                tenant_id: req.user.tenant_id,
                teacher_id: req.user.id,
                session_id: currentSession ? currentSession.id : 1
            }, { transaction });

            mapping = await LearningQuizMapping.create({
                chapter_id: chapterId,
                test_id: test.id,
                passing_marks: parseInt(passing_marks, 10),
                allow_retry: allow_retry === 'true',
                created_by: req.user.id
            }, { transaction });
        }

        // Safe Sync: Diff existing questions to update/create/delete without destroying table state
        const finalQuestionIds = qIds.map(id => parseInt(id, 10));
        const existingMappings = await TestQuestion.findAll({ where: { test_id: test.id }, transaction });
        const existingMap = new Map(existingMappings.map(m => [m.question_id, m]));

        const toCreate = [];
        const toUpdate = [];

        finalQuestionIds.forEach((qid, index) => {
            if (existingMap.has(qid)) {
                const existing = existingMap.get(qid);
                if (existing.sort_order !== index) toUpdate.push({ id: existing.id, sort_order: index });
                existingMap.delete(qid);
            } else {
                toCreate.push({ test_id: test.id, question_id: qid, sort_order: index, marks: 1 });
            }
        });

        const toDeleteIds = Array.from(existingMap.values()).map(m => m.id);

        if (toDeleteIds.length > 0) await TestQuestion.destroy({ where: { id: { [Op.in]: toDeleteIds } }, transaction });
        if (toCreate.length > 0) await TestQuestion.bulkCreate(toCreate, { transaction });
        for (const up of toUpdate) { await TestQuestion.update({ sort_order: up.sort_order }, { where: { id: up.id }, transaction }); }

        await transaction.commit();

        return res.redirect(`/learning/teacher/chapters/${chapterId}/materials?success=Quiz saved successfully`);
    } catch (err) {
        await transaction.rollback();
        logger.error('Save learning quiz failed', err, { userId: req.user.id, chapterId });
        return res.redirect(`/learning/teacher/chapters/${chapterId}/quiz?error=Unable to save quiz`);
    }
};