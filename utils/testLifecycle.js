const { Op } = require('sequelize');

function isPublished(test) {
  return Boolean(test && test.is_published);
}

function getTestLifecycle(test, now = new Date()) {
  if (!test) return 'missing';
  if (!isPublished(test)) return 'unpublished';
  
  // Learning module quizzes are evergreen
  if (test.module_type === 'learning') return 'active';

  const start = test.start_time ? new Date(test.start_time) : null;
  const end = test.end_time ? new Date(test.end_time) : null;

  if (!start || Number.isNaN(start.getTime()) || !end || Number.isNaN(end.getTime())) {
    return 'unavailable';
  }
  if (now < start) return 'upcoming';
  if (now > end) return 'expired';
  return 'active';
}

function publishedStudentTestWhere(now = new Date()) {
  return {
    is_published: true,
    start_time: { [Op.ne]: null },
    end_time: { [Op.ne]: null }
  };
}

function splitTestsByLifecycle(tests, now = new Date()) {
  const buckets = { upcoming: [], active: [], expired: [] };
  tests.forEach(test => {
    const lifecycle = getTestLifecycle(test, now);
    if (buckets[lifecycle]) buckets[lifecycle].push(test);
  });
  return buckets;
}

function studentAccessError(test, now = new Date()) {
  const lifecycle = getTestLifecycle(test, now);
  if (lifecycle === 'missing') return { status: 404, message: 'Test not found' };
  if (lifecycle === 'unpublished') return { status: 404, message: 'Test not found' };
  if (lifecycle === 'upcoming') return { status: 403, message: 'This test is not active yet' };
  if (lifecycle === 'expired') return { status: 410, message: 'This test has expired' };
  if (lifecycle === 'unavailable') return { status: 403, message: 'This test is not available' };
  return null;
}

module.exports = {
  getTestLifecycle,
  isPublished,
  publishedStudentTestWhere,
  splitTestsByLifecycle,
  studentAccessError
};
