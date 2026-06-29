const { Op } = require('sequelize');
const { sequelize, User, SubjectMaster } = require('../models');
const logger = require('./logger');

function isPrivilegedUser(user) {
  return user && ['admin', 'super_admin'].includes(user.role);
}

function parseSubjectIds(user) {
  if (!user || !user.subject_ids) return [];
  return String(user.subject_ids)
    .split(',')
    .map(id => parseInt(String(id).trim(), 10))
    .filter(id => !Number.isNaN(id));
}

function parseSubjectNames(user) {
  if (!user || !user.subject_names) return [];
  return user.subject_names.map(name => String(name).trim()).filter(Boolean);
}

async function getUserWithAssignedSubjects(userId, options = {}) {
  const user = await User.findByPk(userId, { transaction: options.transaction });
  if (!user) return null;

  const rawUser = await sequelize.query('SELECT subject_ids FROM users WHERE id = :id', {
    replacements: { id: userId },
    type: sequelize.QueryTypes.SELECT,
    transaction: options.transaction
  });
  user.subject_ids = rawUser?.[0]?.subject_ids || null;

  const subjectIds = parseSubjectIds(user);
  user.subject_names = [];
  if (subjectIds.length > 0) {
    const subjects = await SubjectMaster.findAll({
      where: { id: { [Op.in]: subjectIds } },
      attributes: ['subject_name'],
      raw: true,
      transaction: options.transaction
    });
    user.subject_names = subjects.map(subject => subject.subject_name).filter(Boolean);
  }

  return user;
}

function assignedSubjectWhere(user, field = 'id') {
  if (isPrivilegedUser(user)) return {};
  const subjectIds = parseSubjectIds(user);
  return { [field]: { [Op.in]: subjectIds } };
}

function teacherTestWhere(user) {
  if (isPrivilegedUser(user)) return {};
  const subjectIds = parseSubjectIds(user);
  const subjectNames = parseSubjectNames(user);
  const filters = [];

  if (subjectIds.length > 0) filters.push({ subject_id: { [Op.in]: subjectIds } });
  if (subjectNames.length > 0) filters.push({ subject: { [Op.in]: subjectNames } });

  return filters.length > 0 ? { [Op.or]: filters } : { subject_id: { [Op.in]: [] } };
}

function teacherQuestionWhere(user) {
  if (isPrivilegedUser(user)) return {};
  const subjectIds = parseSubjectIds(user);
  return { subject_id: { [Op.in]: subjectIds } };
}

function teacherResultWhere(user) {
  if (isPrivilegedUser(user)) return {};
  const testWhere = teacherTestWhere(user);
  if (testWhere[Op.or]) {
    return {
      [Op.or]: testWhere[Op.or].map(filter => {
        if (filter.subject_id) return { '$Test.subject_id$': filter.subject_id };
        return { '$Test.subject$': filter.subject };
      })
    };
  }
  return { '$Test.subject_id$': testWhere.subject_id };
}

function canAccessSubject(user, subjectId) {
  if (isPrivilegedUser(user)) return true;
  const parsedSubjectId = parseInt(subjectId, 10);
  return parseSubjectIds(user).includes(parsedSubjectId);
}

function canAccessTest(user, test) {
  if (!test) return false;
  if (isPrivilegedUser(user)) return true;

  const subjectIds = parseSubjectIds(user);
  const subjectNames = parseSubjectNames(user);
  if (test.subject_id && subjectIds.includes(parseInt(test.subject_id, 10))) return true;
  return Boolean(test.subject && subjectNames.includes(test.subject));
}

function forbidden(res, message = 'Unauthorized') {
  if (res.req) {
    logger.warn('Authorization Failure: Subject Access Denied', {
      userId: res.req.user ? res.req.user.id : null,
      tenantId: res.req.user ? res.req.user.tenant_id : null,
      role: res.req.user ? res.req.user.role : null,
      path: res.req.originalUrl,
      ip: res.req.ip || res.req.connection?.remoteAddress,
      reason: message
    });
  }
  return res.status(403).render('error', {
    title: 'Unauthorized',
    message
  });
}

module.exports = {
  assignedSubjectWhere,
  canAccessSubject,
  canAccessTest,
  forbidden,
  getUserWithAssignedSubjects,
  parseSubjectIds,
  parseSubjectNames,
  teacherQuestionWhere,
  teacherResultWhere,
  teacherTestWhere
};
