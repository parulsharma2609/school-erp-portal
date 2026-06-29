const { Op } = require('sequelize');
const { AttendanceSummary, AttendanceRegister, AttendanceEntry } = require('../models');

function getAttendanceStatus(percentage) {
  if (percentage >= 95) return 'Excellent';
  if (percentage >= 90) return 'Very Good';
  if (percentage >= 75) return 'Good';
  if (percentage >= 60) return 'Needs Attention';
  return 'Critical';
}

async function getStudentAttendanceSummary({ tenant_id, student_id, session_id, class_id }) {
  const where = { tenant_id, student_id };
  if (session_id) where.session_id = session_id;
  if (class_id) where.class_id = class_id;

  let totalWorkingDays = 0;
  let totalPresentDays = 0;
  let totalLeaveDays = 0;

  let summaries = [];
  if (session_id) {
    const summary = await AttendanceSummary.findOne({ where });
    if (summary) summaries.push(summary);
  } else {
    summaries = await AttendanceSummary.findAll({ where });
  }

  if (summaries.length > 0) {
    summaries.forEach(s => {
      totalWorkingDays += s.working_days || 0;
      totalPresentDays += s.present_days || 0;
      totalLeaveDays += s.leave_days || 0;
    });
  } else {
    // Fallback logic
    const registerWhere = { tenant_id };
    if (session_id) registerWhere.session_id = session_id;
    if (class_id) registerWhere.class_id = class_id;

    const entries = await AttendanceEntry.findAll({
      where: { student_id },
      include: [{
        model: AttendanceRegister,
        where: registerWhere,
        required: true
      }]
    });

    if (entries.length > 0) {
      const dates = new Set();
      entries.forEach(e => {
        if (e.AttendanceRegister) {
          dates.add(e.AttendanceRegister.attendance_date);
        }
        if (e.status === 'PRESENT') {
          totalPresentDays++;
        } else if (e.status === 'LEAVE') {
          totalLeaveDays++;
        }
      });
      totalWorkingDays = dates.size;
    }
  }

  if (totalWorkingDays > 0) {
    const pct = parseFloat(((totalPresentDays / totalWorkingDays) * 100).toFixed(1));
    return {
      workingDays: totalWorkingDays,
      presentDays: totalPresentDays,
      leaveDays: totalLeaveDays,
      absentDays: Math.max(0, totalWorkingDays - totalPresentDays - totalLeaveDays),
      attendancePercentage: pct,
      attendanceStatus: getAttendanceStatus(pct),
      source: summaries.length > 0 ? 'SUMMARY_OVERRIDE' : 'DAILY_CALCULATED'
    };
  }
  return null;
}

async function getClassAttendanceSummary({ tenant_id, class_id, session_id }) {
  const where = { tenant_id, class_id };
  if (session_id) where.session_id = session_id;

  const summaries = await AttendanceSummary.findAll({ where });
  const studentAttMap = {};
  
  if (summaries.length > 0) {
    summaries.forEach(s => {
      const sid = s.student_id;
      if (!studentAttMap[sid]) studentAttMap[sid] = { working: 0, present: 0 };
      studentAttMap[sid].working += s.working_days || 0;
      studentAttMap[sid].present += s.present_days || 0;
    });
  } else {
    // Fallback logic
    const registers = await AttendanceRegister.findAll({
      where: {
        tenant_id,
        class_id,
        ...(session_id ? { session_id } : {})
      },
      attributes: ['id', 'attendance_date']
    });

    if (registers.length > 0) {
      const registerIds = registers.map(r => r.id);
      const entries = await AttendanceEntry.findAll({
        where: {
          register_id: { [Op.in]: registerIds }
        }
      });

      const studentDates = {};
      entries.forEach(e => {
        const sid = e.student_id;
        if (!studentAttMap[sid]) {
          studentAttMap[sid] = { working: 0, present: 0 };
          studentDates[sid] = new Set();
        }
        const reg = registers.find(r => r.id === e.register_id);
        if (reg) {
          studentDates[sid].add(reg.attendance_date);
        }
        if (e.status === 'PRESENT') {
          studentAttMap[sid].present++;
        }
      });

      Object.keys(studentAttMap).forEach(sid => {
        studentAttMap[sid].working = studentDates[sid].size;
      });
    }
  }

  const studentPcts = [];
  let under75Count = 0;
  Object.values(studentAttMap).forEach(std => {
    if (std.working > 0) {
      const pct = (std.present / std.working) * 100;
      studentPcts.push(pct);
      if (pct < 75) under75Count++;
    }
  });

  const hasData = studentPcts.length > 0;
  const averageAttendance = hasData ? parseFloat((studentPcts.reduce((sum, p) => sum + p, 0) / studentPcts.length).toFixed(1)) : 0;
  const highestAttendance = hasData ? parseFloat(Math.max(...studentPcts).toFixed(1)) : 0;
  const lowestAttendance = hasData ? parseFloat(Math.min(...studentPcts).toFixed(1)) : 0;

  return {
    averageAttendance,
    highestAttendance,
    lowestAttendance,
    totalStudentsUnder75: under75Count,
    hasData
  };
}

module.exports = {
  getAttendanceStatus,
  getStudentAttendanceSummary,
  getClassAttendanceSummary
};
