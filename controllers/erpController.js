const { Class, User, AttendanceRegister, AttendanceEntry, AttendanceSummary } = require('../models');
const attendanceService = require('../services/attendanceService');
const { getClasses } = require('../services/classService');
const formatClassName = require('../utils/formatClassName');

module.exports = {
  // 1. ERP Module Home Dashboard
  dashboard: async (req, res) => {
    try {
      res.render('admin/erp/dashboard', {
        title: 'ERP Module Home',
        path: '/admin/erp',
        currentUser: req.user
      });
    } catch (err) {
      console.error('ERP Dashboard Error:', err);
      res.status(500).render('error', {
        title: 'Error',
        message: 'Internal Server Error',
        dashboardUrl: '/admin/dashboard'
      });
    }
  },

  // 2. Attendance Center (Home/Center screen with stats and quick actions)
  attendanceCenterPage: async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const totalStudents = await User.count({ 
        where: { role: 'student', is_active: true, tenant_id: tenantId } 
      });

      const todayStr = new Date().toISOString().split('T')[0];
      const todaySummary = await attendanceService.getAttendanceSummary({
        tenant_id: tenantId,
        start_date: todayStr,
        end_date: todayStr
      });

      const classesMarkedToday = todaySummary.length;
      const presentToday = todaySummary.reduce((sum, s) => sum + (s.present || 0), 0);
      const absentToday = todaySummary.reduce((sum, s) => sum + (s.absent || 0), 0);
      const leaveToday = todaySummary.reduce((sum, s) => sum + (s.leave || 0), 0);
      const totalMarkedToday = presentToday + absentToday + leaveToday;
      
      const attendancePercentageToday = totalMarkedToday > 0 
        ? `${parseFloat((presentToday / totalMarkedToday * 100).toFixed(1))}%`
        : 'N/A';

      const recentRegisters = await attendanceService.getAttendanceSummary({
        tenant_id: tenantId
      });
      const recentActivity = recentRegisters.slice(0, 5);

      res.render('admin/erp/attendance/center', {
        title: 'Attendance Center',
        stats: {
          totalStudents,
          classesMarkedToday,
          presentToday,
          absentToday,
          leaveToday,
          attendancePercentageToday
        },
        recentActivity,
        path: '/admin/erp/attendance',
        currentUser: req.user
      });
    } catch (err) {
      console.error('Attendance Center Page Error:', err);
      res.status(500).render('error', {
        title: 'Error',
        message: 'Internal Server Error',
        dashboardUrl: '/admin/dashboard'
      });
    }
  },

  // 3. Daily Attendance Page (manual entry grid)
  attendancePage: async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const classes = await getClasses(tenantId);
      res.render('admin/erp/attendance/index', {
        title: 'Daily Attendance',
        classes,
        path: '/admin/erp/attendance/entry',
        currentUser: req.user,
        success: req.query.success || null,
        error: req.query.error || null
      });
    } catch (err) {
      console.error('Daily Attendance Page Error:', err);
      res.status(500).render('error', {
        title: 'Error',
        message: 'Internal Server Error',
        dashboardUrl: '/admin/dashboard'
      });
    }
  },

  // 4. Fetch Class Students (AJAX)
  fetchClassStudents: async (req, res) => {
    try {
      const classId = req.query.class_id;
      const tenantId = req.user.tenant_id;
      if (!classId) {
        return res.json({ success: false, error: 'class_id is required' });
      }
      const students = await attendanceService.getStudentsForClass(classId, tenantId);
      res.json({ success: true, students });
    } catch (err) {
      console.error('Fetch Students AJAX Error:', err);
      res.json({ success: false, error: err.message });
    }
  },

  // 5. Save Attendance
  saveAttendance: async (req, res) => {
    try {
      const { class_id, attendance_date, attendance_type, remarks, entries: entriesRaw } = req.body;
      const tenant_id = req.user.tenant_id;
      const created_by = req.user.id;

      if (!class_id || !attendance_date || !attendance_type) {
        return res.redirect('/admin/erp/attendance/entry?error=Class, Date and Type are required.');
      }

      const entries = Array.isArray(entriesRaw) ? entriesRaw : Object.values(entriesRaw || {});
      if (entries.length === 0) {
        return res.redirect('/admin/erp/attendance/entry?error=At least one student record is required.');
      }

      await attendanceService.markAttendance({
        tenant_id,
        class_id,
        attendance_date,
        attendance_type,
        attendance_source: 'MANUAL',
        created_by,
        remarks,
        entries
      });

      res.redirect('/admin/erp/attendance/entry?success=Attendance saved successfully.');
    } catch (err) {
      console.error('Save Attendance Error:', err);
      res.redirect(`/admin/erp/attendance/entry?error=${encodeURIComponent(err.message)}`);
    }
  },

  // 6. CSV Import Page
  importPage: async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const classes = await getClasses(tenantId);
      res.render('admin/erp/attendance/import', {
        title: 'Import CSV',
        classes,
        path: '/admin/erp/attendance/import',
        currentUser: req.user,
        success: req.query.success || null,
        error: req.query.error || null,
        imported: req.query.imported || null,
        skipped: req.query.skipped || null,
        errors: req.query.errors || null
      });
    } catch (err) {
      console.error('CSV Import Page Error:', err);
      res.status(500).render('error', {
        title: 'Error',
        message: 'Internal Server Error',
        dashboardUrl: '/admin/dashboard'
      });
    }
  },

  // 7. Download Sample CSV
  downloadSampleCsv: (req, res) => {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=attendance_sample.csv');
    res.write('roll_number,status\n1,PRESENT\n2,ABSENT\n3,LEAVE\n');
    res.end();
  },

  // 8. Execute Import
  executeImport: async (req, res) => {
    try {
      const { class_id, attendance_date, attendance_type, remarks } = req.body;
      const tenant_id = req.user.tenant_id;
      const created_by = req.user.id;

      if (!class_id || !attendance_date || !attendance_type) {
        return res.redirect('/admin/erp/attendance/import?error=Class, Date and Type are required.');
      }

      if (!req.file) {
        return res.redirect('/admin/erp/attendance/import?error=Please upload a CSV file.');
      }

      const csvStr = req.file.buffer.toString('utf8');
      const lines = csvStr.split(/\r?\n/);
      if (lines.length <= 1) {
        return res.redirect('/admin/erp/attendance/import?error=CSV file is empty or has no entries.');
      }

      const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
      const rollIdx = headers.indexOf('roll_number');
      const statusIdx = headers.indexOf('status');

      if (rollIdx === -1 || statusIdx === -1) {
        return res.redirect('/admin/erp/attendance/import?error=CSV must contain "roll_number" and "status" columns.');
      }

      const parsedCSVRows = [];
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        const parts = line.split(',');
        if (parts.length > Math.max(rollIdx, statusIdx)) {
          parsedCSVRows.push({
            roll_number: parts[rollIdx].trim(),
            status: parts[statusIdx].trim()
          });
        }
      }

      const result = await attendanceService.importAttendance({
        tenant_id,
        class_id,
        attendance_date,
        attendance_type,
        created_by,
        remarks,
        parsedCSVRows
      });

      res.redirect(`/admin/erp/attendance/import?success=CSV processed successfully.&imported=${result.imported}&skipped=${result.omitted}&errors=${result.errors}`);
    } catch (err) {
      console.error('Execute Import Error:', err);
      res.redirect(`/admin/erp/attendance/import?error=${encodeURIComponent(err.message)}`);
    }
  },

  // 9. Summary Upload Page
  summaryUploadPage: async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const classes = await getClasses(tenantId);
      const currentSession = await attendanceService.getOrCreateCurrentSession(tenantId);
      const sessionName = currentSession ? currentSession.session_name : 'N/A';
      res.render('admin/erp/attendance/summary', {
        title: 'Summary Upload',
        classes,
        sessionName,
        path: '/admin/erp/attendance/summary-upload',
        currentUser: req.user,
        success: req.query.success || null,
        error: req.query.error || null,
        imported: req.query.imported || null,
        errors: req.query.errors || null
      });
    } catch (err) {
      console.error('Summary Upload Page Error:', err);
      res.status(500).render('error', {
        title: 'Error',
        message: 'Internal Server Error',
        dashboardUrl: '/admin/dashboard'
      });
    }
  },

  // 10. Download Summary CSV Sample
  downloadSummarySampleCsv: (req, res) => {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=attendance_summary_sample.csv');
    res.write('roll_number,working_days,present_days,leave_days\n101,180,172,5\n102,180,165,10\n');
    res.end();
  },

  // 11. Execute Summary Upload
  executeSummaryUpload: async (req, res) => {
    try {
      const { class_id } = req.body;
      const tenant_id = req.user.tenant_id;
      const created_by = req.user.id;

      if (!class_id) {
        return res.redirect('/admin/erp/attendance/summary-upload?error=Class selection is required.');
      }

      if (!req.file) {
        return res.redirect('/admin/erp/attendance/summary-upload?error=Please upload a CSV file.');
      }

      const csvStr = req.file.buffer.toString('utf8');
      const lines = csvStr.split(/\r?\n/);
      if (lines.length <= 1) {
        return res.redirect('/admin/erp/attendance/summary-upload?error=CSV file is empty or has no entries.');
      }

      const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
      const rollIdx = headers.indexOf('roll_number');
      const workingIdx = headers.indexOf('working_days');
      const presentIdx = headers.indexOf('present_days');
      const leaveIdx = headers.indexOf('leave_days');

      if (rollIdx === -1 || workingIdx === -1 || presentIdx === -1 || leaveIdx === -1) {
        return res.redirect('/admin/erp/attendance/summary-upload?error=CSV must contain "roll_number", "working_days", "present_days", and "leave_days" columns.');
      }

      const parsedCSVRows = [];
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        const parts = line.split(',');
        if (parts.length > Math.max(rollIdx, workingIdx, presentIdx, leaveIdx)) {
          parsedCSVRows.push({
            roll_number: parts[rollIdx].trim(),
            working_days: parts[workingIdx].trim(),
            present_days: parts[presentIdx].trim(),
            leave_days: parts[leaveIdx].trim()
          });
        }
      }

      const result = await attendanceService.importAttendanceSummary({
        tenant_id,
        class_id,
        created_by,
        parsedCSVRows
      });

      res.redirect(`/admin/erp/attendance/summary-upload?success=Summary Override data processed successfully.&imported=${result.imported}&errors=${result.errors}`);
    } catch (err) {
      console.error('Execute Summary Upload Error:', err);
      res.redirect(`/admin/erp/attendance/summary-upload?error=${encodeURIComponent(err.message)}`);
    }
  },
  
  // Save Manual Summary Override
  saveManualSummary: async (req, res) => {
    try {
      const { class_id, overrides: overridesRaw } = req.body;
      const tenant_id = req.user.tenant_id;
      const created_by = req.user.id;

      if (!class_id) {
        return res.redirect('/admin/erp/attendance/summary-upload?error=Class selection is required.');
      }

      const overrides = Array.isArray(overridesRaw) ? overridesRaw : Object.values(overridesRaw || {});
      if (overrides.length === 0) {
        return res.redirect('/admin/erp/attendance/summary-upload?error=At least one student override record is required.');
      }

      // Validate all records before upserting
      for (const row of overrides) {
        const student_id = row.student_id;
        const working = parseInt(row.working_days, 10);
        const present = parseInt(row.present_days, 10);
        const leave = parseInt(row.leave_days || 0, 10);

        if (!student_id) {
          return res.redirect('/admin/erp/attendance/summary-upload?error=All rows must have a selected student.');
        }

        if (isNaN(working) || working <= 0) {
          return res.redirect('/admin/erp/attendance/summary-upload?error=Working days must be greater than zero.');
        }

        if (isNaN(present) || isNaN(leave)) {
          return res.redirect('/admin/erp/attendance/summary-upload?error=Present days and Leave days must be valid numbers.');
        }

        if (present + leave > working) {
          return res.redirect('/admin/erp/attendance/summary-upload?error=Present days + Leave days cannot exceed total Working days.');
        }
      }

      // Perform upserts in a transaction block to prevent partial writes
      const { sequelize } = require('../models');
      await sequelize.transaction(async (t) => {
        for (const row of overrides) {
          await attendanceService.saveManualSummary({
            tenant_id,
            class_id,
            student_id: parseInt(row.student_id, 10),
            working_days: parseInt(row.working_days, 10),
            present_days: parseInt(row.present_days, 10),
            leave_days: parseInt(row.leave_days || 0, 10),
            remarks: row.remarks || null,
            created_by,
            transaction: t
          });
        }
      });

      res.redirect('/admin/erp/attendance/summary-upload?success=Final Attendance Summaries saved successfully.');
    } catch (err) {
      console.error('Save Manual Summary Error:', err);
      res.redirect(`/admin/erp/attendance/summary-upload?error=${encodeURIComponent(err.message)}`);
    }
  },

  // 12. Reports Page
  reportsPage: async (req, res) => {
    try {
      const tenantId = req.user.tenant_id;
      const { class_id, month, start_date, end_date } = req.query;

      const classes = await getClasses(tenantId);

      const summaries = await attendanceService.getAttendanceSummary({
        tenant_id: tenantId,
        class_id,
        month,
        start_date,
        end_date
      });

      // Calculate aggregate stats for reports header
      const registersCount = summaries.length;
      let totalPresent = 0;
      let totalAbsent = 0;
      let totalLeave = 0;
      summaries.forEach(s => {
        totalPresent += s.present || 0;
        totalAbsent += s.absent || 0;
        totalLeave += s.leave || 0;
      });
      const totalAll = totalPresent + totalAbsent + totalLeave;
      const attendancePercentage = totalAll > 0 
        ? `${parseFloat((totalPresent / totalAll * 100).toFixed(1))}%`
        : 'N/A';

      // Load count of Summary Overrides loaded for current tenant, respecting class filters
      const currentSession = await attendanceService.getOrCreateCurrentSession(tenantId);
      const summaryWhere = {
        tenant_id: tenantId,
        session_id: currentSession ? currentSession.id : 0
      };
      if (class_id) {
        summaryWhere.class_id = class_id;
      }
      const summaryOverridesCount = await AttendanceSummary.count({
        where: summaryWhere
      });

      let studentSummaries = [];
      if (class_id) {
        // TODO: Current implementation loops student-by-student.
        // Future optimization can batch-load summaries for large classes.
        const students = await attendanceService.getStudentsForClass(class_id, tenantId);
        for (const student of students) {
          const summaryData = await attendanceService.getStudentAttendanceSummary(
            student.id,
            currentSession ? currentSession.id : null,
            tenantId
          );
          studentSummaries.push({
            student,
            ...summaryData
          });
        }
        // Sort student summaries numerically by roll number ASC
        studentSummaries.sort((a, b) => {
          const rollA = parseInt(a.student.roll_number, 10);
          const rollB = parseInt(b.student.roll_number, 10);
          if (isNaN(rollA) && isNaN(rollB)) {
            return (a.student.roll_number || '').localeCompare(b.student.roll_number || '');
          }
          if (isNaN(rollA)) return 1;
          if (isNaN(rollB)) return -1;
          return rollA - rollB;
        });
      }

      res.render('admin/erp/attendance/reports', {
        title: 'Attendance Reports',
        classes,
        summaries,
        studentSummaries,
        reportStats: {
          registersCount,
          attendancePercentage,
          totalPresent,
          totalAbsent,
          totalLeave,
          summaryOverridesCount
        },
        filters: req.query,
        path: '/admin/erp/attendance/reports',
        currentUser: req.user,
        success: req.query.success || null,
        error: req.query.error || null
      });
    } catch (err) {
      console.error('Reports Page Error:', err);
      res.status(500).render('error', {
        title: 'Error',
        message: 'Internal Server Error',
        dashboardUrl: '/admin/dashboard'
      });
    }
  },

  // 13. Edit Page
  editPage: async (req, res) => {
    try {
      const registerId = req.params.id;
      const tenantId = req.user.tenant_id;
      const register = await attendanceService.getAttendanceRegister(registerId, tenantId);
      if (!register) {
        return res.redirect('/admin/erp/attendance/reports?error=Attendance register not found.');
      }

      const isAdmin = req.user.role === 'admin' || req.user.is_admin;
      const isOwner = register.created_by === req.user.id;
      const ageDays = (new Date() - new Date(register.attendance_date)) / (1000 * 60 * 60 * 24);
      const canEdit = isAdmin || (isOwner && ageDays <= 15);

      let lockReason = null;
      if (!isAdmin) {
        if (!isOwner) lockReason = 'You can only edit attendance records you have created.';
        else if (ageDays > 15) lockReason = 'Attendance records cannot be edited more than 15 days after the attendance date.';
      }

      res.render('admin/erp/attendance/edit', {
        title: canEdit ? 'Edit Attendance' : 'View Attendance',
        register,
        path: '/admin/erp/attendance/reports',
        currentUser: req.user,
        canEdit,
        lockReason,
        formatClassName,
        success: req.query.success || null,
        error: req.query.error || null
      });
    } catch (err) {
      console.error('Edit Page Error:', err);
      res.status(500).render('error', {
        title: 'Error',
        message: 'Internal Server Error',
        dashboardUrl: '/admin/dashboard'
      });
    }
  },

  // 14. Update Attendance
  updateAttendance: async (req, res) => {
    try {
      const registerId = req.params.id;
      const tenantId = req.user.tenant_id;
      const { remarks, entries: entriesRaw } = req.body;
      const updated_by = req.user.id;

      const register = await attendanceService.getAttendanceRegister(registerId, tenantId);
      if (!register) {
        return res.redirect('/admin/erp/attendance/reports?error=Access Denied.');
      }

      const isAdmin = req.user.role === 'admin' || req.user.is_admin;
      if (!isAdmin) {
        if (register.created_by !== req.user.id) {
          return res.redirect(`/admin/erp/attendance/edit/${registerId}?error=Access Denied: You can only edit attendance records you have created.`);
        }
        const ageDays = (new Date() - new Date(register.attendance_date)) / (1000 * 60 * 60 * 24);
        if (ageDays > 15) {
          return res.redirect(`/admin/erp/attendance/edit/${registerId}?error=Edit Locked: Attendance records cannot be edited more than 15 days after the attendance date.`);
        }
      }

      const entries = Array.isArray(entriesRaw) ? entriesRaw : Object.values(entriesRaw || {});
      
      await attendanceService.updateAttendance(registerId, {
        updated_by,
        remarks,
        entries
      });

      res.redirect(`/admin/erp/attendance/reports?success=Attendance updated successfully.`);
    } catch (err) {
      console.error('Update Attendance Error:', err);
      res.redirect(`/admin/erp/attendance/edit/${req.params.id}?error=${encodeURIComponent(err.message)}`);
    }
  },

  // 15. Export Daily Logs CSV
  exportDailyLogsCsv: async (req, res) => {
    try {
      const tenant_id = req.user.tenant_id;
      const { class_id, month, start_date, end_date } = req.query;

      const csvContent = await attendanceService.exportLogsCsv({
        tenant_id,
        class_id,
        month,
        start_date,
        end_date
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=attendance_logs.csv');
      res.status(200).send(csvContent);
    } catch (err) {
      console.error('Export Logs CSV Error:', err);
      res.status(500).send('Internal Server Error');
    }
  },

  // 16. Export Student Summaries CSV
  exportStudentSummariesCsv: async (req, res) => {
    try {
      const tenant_id = req.user.tenant_id;
      const { class_id } = req.query;

      if (!class_id) {
        return res.status(400).send('Class selection is required for summary export.');
      }

      const currentSession = await attendanceService.getOrCreateCurrentSession(tenant_id);
      const session_id = currentSession ? currentSession.id : null;

      const csvContent = await attendanceService.exportSummaryCsv({
        tenant_id,
        class_id,
        session_id
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=student_attendance_summaries.csv');
      res.status(200).send(csvContent);
    } catch (err) {
      console.error('Export Summaries CSV Error:', err);
      res.status(500).send('Internal Server Error');
    }
  }
};
