const { 
  AttendanceRegister, 
  AttendanceEntry, 
  AttendanceSummary,
  User, 
  AcademicSession, 
  Class, 
  sequelize 
} = require('../models');
const { Op } = require('sequelize');
const attendanceAnalyticsService = require('./attendanceAnalyticsService');
const formatClassName = require('../utils/formatClassName');

class AttendanceService {
  /**
   * Helper function to get or create current academic session (reusing AcademyOS standard logic).
   */
  async getOrCreateCurrentSession(tenantId, transaction = null) {
    if (!tenantId) return null;
    
    let currentSession = await AcademicSession.findOne({ 
      where: { is_current: true, tenant_id: tenantId }, 
      transaction 
    });
    if (currentSession) return currentSession;

    // Resolve default session name (e.g. "2026-27")
    const now = new Date();
    const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const sessionName = `${year}-${String(year + 1).slice(-2)}`;

    let session = await AcademicSession.findOne({ 
      where: { session_name: sessionName, tenant_id: tenantId }, 
      transaction 
    });

    if (session) {
      await AcademicSession.update(
        { is_current: false }, 
        { where: { is_current: true, tenant_id: tenantId }, transaction }
      );
      await session.update({ is_current: true }, { transaction });
      return session;
    }

    try {
      await AcademicSession.update(
        { is_current: false }, 
        { where: { is_current: true, tenant_id: tenantId }, transaction }
      );
      session = await AcademicSession.create(
        { session_name: sessionName, is_current: true, tenant_id: tenantId }, 
        { transaction }
      );
    } catch (createErr) {
      const errMsg = String(createErr.message || '');
      const errName = String(createErr.name || '');
      if (
        errName.includes('UniqueConstraint') || 
        errName.includes('Validation') || 
        errMsg.includes('Validation') || 
        errMsg.includes('Duplicate')
      ) {
        session = await AcademicSession.findOne({ 
          where: { session_name: sessionName, tenant_id: tenantId }, 
          transaction 
        });
        if (session && !session.is_current) {
          await AcademicSession.update(
            { is_current: false }, 
            { where: { is_current: true, tenant_id: tenantId }, transaction }
          );
          await session.update({ is_current: true }, { transaction });
        }
      } else {
        throw createErr;
      }
    }
    return session;
  }

  /**
   * Get active students for a class in a tenant.
   */
  async getStudentsForClass(classId, tenantId) {
    return await User.findAll({
      where: {
        role: 'student',
        is_active: true,
        tenant_id: tenantId,
        class_id: classId
      },
      order: [
        [
          sequelize.literal("CASE WHEN roll_number REGEXP '^[0-9]+$' THEN CAST(roll_number AS UNSIGNED) ELSE 999999 END"),
          'ASC'
        ],
        ['roll_number', 'ASC'],
        ['name', 'ASC']
      ]
    });
  }

  /**
   * Mark attendance (Manual Entry).
   */
  async markAttendance({ 
    tenant_id, 
    class_id, 
    attendance_date, 
    attendance_type = 'DAILY', 
    attendance_source = 'MANUAL', 
    created_by, 
    remarks = null, 
    entries = [] 
  }) {
    // 1. Resolve current session (with fallback)
    const currentSession = await this.getOrCreateCurrentSession(tenant_id);
    if (!currentSession) {
      throw new Error('No current academic session found or could be resolved.');
    }

    const session_id = currentSession.id;

    // 2. Duplicate Validation
    const existingRegister = await AttendanceRegister.findOne({
      where: {
        tenant_id,
        session_id,
        class_id,
        attendance_date,
        attendance_type
      }
    });
    if (existingRegister) {
      throw new Error(`An attendance register already exists for this class on ${attendance_date} (${attendance_type}).`);
    }

    // 3. Create register and entries inside a transaction
    return await sequelize.transaction(async (t) => {
      const register = await AttendanceRegister.create({
        tenant_id,
        session_id,
        class_id,
        attendance_date,
        attendance_type,
        attendance_source,
        remarks,
        created_by
      }, { transaction: t });

      const entryRecords = entries.map(entry => ({
        register_id: register.id,
        student_id: entry.student_id,
        student_roll_number: entry.student_roll_number,
        status: entry.status || 'PRESENT',
        status_reason: entry.status_reason || null,
        marked_by: created_by,
        marked_at: new Date()
      }));

      await AttendanceEntry.bulkCreate(entryRecords, { transaction: t });

      return register;
    });
  }

  /**
   * Import attendance from CSV data.
   */
  async importAttendance({ 
    tenant_id, 
    class_id, 
    attendance_date, 
    attendance_type = 'DAILY', 
    created_by, 
    remarks = null, 
    parsedCSVRows = [] 
  }) {
    // 1. Resolve current session (with fallback)
    const currentSession = await this.getOrCreateCurrentSession(tenant_id);
    if (!currentSession) {
      throw new Error('No current academic session found or could be resolved.');
    }

    const session_id = currentSession.id;

    // 2. Duplicate Validation
    const existingRegister = await AttendanceRegister.findOne({
      where: {
        tenant_id,
        session_id,
        class_id,
        attendance_date,
        attendance_type
      }
    });
    if (existingRegister) {
      throw new Error(`An attendance register already exists for this class on ${attendance_date} (${attendance_type}).`);
    }

    // 3. Load students for the class to match roll numbers
    const students = await this.getStudentsForClass(class_id, tenant_id);
    const studentsMap = new Map();
    students.forEach(s => {
      if (s.roll_number) {
        studentsMap.set(String(s.roll_number).trim().toLowerCase(), s);
      }
    });

    let imported = 0;
    let errors = 0;

    const matchedEntries = [];
    const csvRollNumbersUsed = new Set();

    // Map rows from CSV
    parsedCSVRows.forEach(row => {
      const roll = String(row.roll_number || '').trim().toLowerCase();
      if (!roll) {
        errors++;
        return;
      }

      const student = studentsMap.get(roll);
      if (!student) {
        errors++;
        return;
      }

      let status = String(row.status || '').trim().toUpperCase();
      if (!['PRESENT', 'ABSENT', 'LEAVE'].includes(status)) {
        status = 'PRESENT';
      }

      matchedEntries.push({
        student_id: student.id,
        student_roll_number: student.roll_number,
        status,
        status_reason: row.reason || row.status_reason || null
      });

      csvRollNumbersUsed.add(roll);
      imported++;
    });

    // Production Readiness: Calculate omitted class students (do NOT silently mark them present)
    const omittedCount = students.length - csvRollNumbersUsed.size;

    // Write to DB inside transaction if we have entries
    let register = null;
    if (matchedEntries.length > 0) {
      register = await sequelize.transaction(async (t) => {
        const reg = await AttendanceRegister.create({
          tenant_id,
          session_id,
          class_id,
          attendance_date,
          attendance_type,
          attendance_source: 'CSV_IMPORT',
          remarks,
          created_by
        }, { transaction: t });

        const entryRecords = matchedEntries.map(entry => ({
          register_id: reg.id,
          student_id: entry.student_id,
          student_roll_number: entry.student_roll_number,
          status: entry.status,
          status_reason: entry.status_reason,
          marked_by: created_by,
          marked_at: new Date()
        }));

        await AttendanceEntry.bulkCreate(entryRecords, { transaction: t });
        return reg;
      });
    } else {
      throw new Error('No valid student entries matched from the uploaded CSV.');
    }

    return {
      imported,
      omitted: omittedCount,
      errors,
      register
    };
  }

  /**
   * Update existing attendance register.
   */
  async updateAttendance(register_id, { updated_by, remarks = null, entries = [] }) {
    const register = await AttendanceRegister.findByPk(register_id);
    if (!register) {
      throw new Error('Attendance register not found.');
    }

    return await sequelize.transaction(async (t) => {
      // Update register header
      const updateData = { updated_by };
      if (remarks !== null) {
        updateData.remarks = remarks;
      }
      await register.update(updateData, { transaction: t });

      // Update each student's entry
      for (const entry of entries) {
        await AttendanceEntry.update({
          status: entry.status,
          status_reason: entry.status_reason || null,
          marked_by: updated_by,
          marked_at: new Date()
        }, {
          where: {
            register_id,
            student_id: entry.student_id
          },
          transaction: t
        });
      }
      return register;
    });
  }

  /**
   * Get attendance register details along with entry records (enforces tenant_id isolation).
   */
  async getAttendanceRegister(register_id, tenant_id) {
    return await AttendanceRegister.findOne({
      where: { id: register_id, tenant_id },
      include: [
        {
          model: AttendanceEntry,
          include: [
            {
              model: User,
              as: 'Student',
              attributes: ['id', 'name', 'roll_number']
            }
          ]
        },
        {
          model: Class,
          attributes: ['id', 'class_name', 'section_name']
        },
        {
          model: User,
          as: 'Creator',
          attributes: ['id', 'name']
        },
        {
          model: User,
          as: 'Updater',
          attributes: ['id', 'name']
        }
      ],
      order: [
        [
          sequelize.literal("CASE WHEN student_roll_number REGEXP '^[0-9]+$' THEN CAST(student_roll_number AS UNSIGNED) ELSE 999999 END"),
          'ASC'
        ],
        [AttendanceEntry, 'student_roll_number', 'ASC']
      ]
    });
  }

  /**
   * Get filtered attendance registers with metrics.
   */
  async getAttendanceSummary({ tenant_id, class_id, month, start_date, end_date }) {
    const where = { tenant_id };

    if (class_id) {
      where.class_id = class_id;
    }

    if (month && String(month).trim() !== '') {
      const parts = String(month).split('-');
      if (parts.length === 2) {
        const year = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const startDate = `${year}-${String(m).padStart(2, '0')}-01`;
        const endDate = `${year}-${String(m).padStart(2, '0')}-${new Date(year, m, 0).getDate()}`;
        where.attendance_date = {
          [Op.between]: [startDate, endDate]
        };
      }
    } else if (start_date && end_date) {
      where.attendance_date = {
        [Op.between]: [start_date, end_date]
      };
    }

    const registers = await AttendanceRegister.findAll({
      where,
      include: [
        {
          model: AttendanceEntry,
          attributes: ['id', 'status']
        },
        {
          model: Class,
          attributes: ['id', 'class_name', 'section_name']
        }
      ],
      order: [['attendance_date', 'DESC'], ['created_at', 'DESC']]
    });

    return registers.map(reg => {
      let present = 0;
      let absent = 0;
      let leave = 0;

      reg.AttendanceEntries.forEach(entry => {
        if (entry.status === 'PRESENT') present++;
        else if (entry.status === 'ABSENT') absent++;
        else if (entry.status === 'LEAVE') leave++;
      });

      return {
        id: reg.id,
        attendance_date: reg.attendance_date,
        attendance_type: reg.attendance_type,
        attendance_source: reg.attendance_source,
        class_name: reg.Class ? formatClassName(reg.Class) : 'Unknown',
        total: reg.AttendanceEntries.length,
        present,
        absent,
        leave,
        created_by: reg.created_by
      };
    });
  }

  /**
   * Get attendance summary for a student.
   */
  async getStudentAttendanceSummary(student_id, session_id, tenant_id) {
    const summary = await attendanceAnalyticsService.getStudentAttendanceSummary({
      tenant_id,
      student_id,
      session_id
    });
    return summary || {
      workingDays: 0,
      presentDays: 0,
      leaveDays: 0,
      absentDays: 0,
      attendancePercentage: 0,
      source: 'DAILY_CALCULATED'
    };
  }

  /**
   * Get class attendance stats summary.
   */
  async getClassAttendanceSummary(class_id, session_id) {
    const registers = await AttendanceRegister.findAll({
      where: { class_id, session_id },
      include: [
        {
          model: AttendanceEntry,
          attributes: ['status']
        }
      ]
    });

    let total = 0;
    let present = 0;
    let absent = 0;
    let leave = 0;

    registers.forEach(reg => {
      reg.AttendanceEntries.forEach(entry => {
        total++;
        if (entry.status === 'PRESENT') present++;
        else if (entry.status === 'ABSENT') absent++;
        else if (entry.status === 'LEAVE') leave++;
      });
    });

    return {
      totalRegisters: registers.length,
      totalEntries: total,
      present,
      absent,
      leave
    };
  }

  /**
   * Import year-end or override attendance summaries from CSV.
   */
  async importAttendanceSummary({ tenant_id, class_id, created_by, parsedCSVRows }) {
    const currentSession = await this.getOrCreateCurrentSession(tenant_id);
    if (!currentSession) {
      throw new Error('No current academic session found or could be resolved.');
    }
    const session_id = currentSession.id;

    // Load students in class
    const students = await this.getStudentsForClass(class_id, tenant_id);
    const studentsMap = new Map();
    students.forEach(s => {
      if (s.roll_number) {
        studentsMap.set(String(s.roll_number).trim().toLowerCase(), s);
      }
    });

    let imported = 0;
    let errors = 0;

    return await sequelize.transaction(async (t) => {
      for (const row of parsedCSVRows) {
        const roll = String(row.roll_number || '').trim().toLowerCase();
        const student = studentsMap.get(roll);
        if (!student) {
          errors++;
          continue;
        }

        const workingDays = parseInt(row.working_days, 10) || 0;
        const presentDays = parseInt(row.present_days, 10) || 0;
        const leaveDays = parseInt(row.leave_days, 10) || 0;

        // Upsert summary
        const existing = await AttendanceSummary.findOne({
          where: { tenant_id, session_id, class_id, student_id: student.id },
          transaction: t
        });

        if (existing) {
          await existing.update({
            working_days: workingDays,
            present_days: presentDays,
            leave_days: leaveDays,
            updated_by: created_by
          }, { transaction: t });
        } else {
          await AttendanceSummary.create({
            tenant_id,
            session_id,
            class_id,
            student_id: student.id,
            working_days: workingDays,
            present_days: presentDays,
            leave_days: leaveDays,
            source_type: 'SUMMARY_IMPORT',
            created_by
          }, { transaction: t });
        }
        imported++;
      }

      return { imported, errors };
    });
  }

  /**
   * Save single manual final attendance summary.
   */
  async saveManualSummary({ tenant_id, class_id, student_id, working_days, present_days, leave_days = 0, remarks = null, created_by, transaction = null }) {
    // 1. Student Ownership Validation Safeguard
    const student = await User.findOne({
      where: {
        id: student_id,
        tenant_id,
        class_id,
        role: 'student',
        is_active: true
      },
      transaction
    });

    if (!student) {
      throw new Error('Selected student is invalid or no longer belongs to the selected class.');
    }

    // 2. Resolve Current Academic Session
    const currentSession = await this.getOrCreateCurrentSession(tenant_id, transaction);
    if (!currentSession) {
      throw new Error('No current academic session found or could be resolved.');
    }
    const session_id = currentSession.id;

    // 3. Upsert Summary
    const existing = await AttendanceSummary.findOne({
      where: { tenant_id, session_id, student_id },
      transaction
    });

    if (existing) {
      // Explicitly only update specific fields to preserve created_by and created_at
      return await existing.update({
        class_id,
        working_days,
        present_days,
        leave_days,
        remarks,
        source_type: 'SUMMARY_OVERRIDE',
        updated_by: created_by,
        updated_at: new Date()
      }, { transaction });
    } else {
      return await AttendanceSummary.create({
        tenant_id,
        session_id,
        class_id,
        student_id,
        working_days,
        present_days,
        leave_days,
        remarks,
        source_type: 'SUMMARY_OVERRIDE',
        created_by
      }, { transaction });
    }
  }

  async exportLogsCsv({ tenant_id, class_id, month, start_date, end_date }) {
    const logs = await this.getAttendanceSummary({ tenant_id, class_id, month, start_date, end_date });
    let csv = 'Date,Class,Type,Source,Present,Absent,Leave\n';
    logs.forEach(log => {
      const formattedDate = new Date(log.attendance_date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
      const escapedClassName = `"${log.class_name.replace(/"/g, '""')}"`;
      csv += `${formattedDate},${escapedClassName},${log.attendance_type},${log.attendance_source},${log.present},${log.absent},${log.leave}\n`;
    });
    return csv;
  }

  async exportSummaryCsv({ tenant_id, class_id, session_id }) {
    if (!class_id) {
      throw new Error('Class filter is required for exporting student summaries.');
    }
    const students = await this.getStudentsForClass(class_id, tenant_id);
    let csv = 'Roll No,Student Name,Working Days,Present,Absent,Leave,Attendance %,Calculation Source\n';
    
    const sortedStudents = [...students].sort((a, b) => {
      const rollA = parseInt(a.roll_number, 10);
      const rollB = parseInt(b.roll_number, 10);
      if (isNaN(rollA) && isNaN(rollB)) {
        return (a.roll_number || '').localeCompare(b.roll_number || '');
      }
      if (isNaN(rollA)) return 1;
      if (isNaN(rollB)) return -1;
      return rollA - rollB;
    });

    for (const student of sortedStudents) {
      const summaryData = await this.getStudentAttendanceSummary(student.id, session_id, tenant_id);
      const escapedName = `"${student.name.replace(/"/g, '""')}"`;
      csv += `${student.roll_number || 'N/A'},${escapedName},${summaryData.workingDays},${summaryData.presentDays},${summaryData.absentDays},${summaryData.leaveDays},${summaryData.attendancePercentage}%,${summaryData.source}\n`;
    }
    return csv;
  }
}

module.exports = new AttendanceService();
