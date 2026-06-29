const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { User, Class, Session, AcademicSession, Tenant } = require('../models');
const { signToken, setAuthCookie, clearAuthCookie } = require('../middleware/auth');
const logger = require('../utils/logger');

async function showLogin(req, res) {
  res.render('login', {
    title: 'Login',
    error: req.query.error,
    success: req.query.success
  });
}

async function login(req, res) {
  try {
    const schoolCode = String(req.body.school_code || '').trim();
    const identifier = String(req.body.identifier || req.body.username || req.body.email || '').trim();
    const password = String(req.body.password || '').trim();

    if (!schoolCode) {
      logger.warn('Failed login attempt: School Code is required');
      return res.redirect('/login?error=Invalid login credentials. Please verify your School Code, Login ID and Password.');
    }

    if (!identifier || !password) {
      logger.warn('Failed login attempt: Identifier and password are required');
      return res.redirect('/login?error=Invalid login credentials. Please verify your School Code, Login ID and Password.');
    }
    
    let user = null;
    let tenantId = null;

    if (schoolCode.toLowerCase() === 'admin' || schoolCode === '0') {
      user = await User.findOne({ where: { username: identifier, role: 'super_admin' } });
    } else {
      tenantId = parseInt(schoolCode, 10);
      if (isNaN(tenantId)) {
        logger.warn('Failed login attempt: Invalid School Code format', { schoolCode });
        return res.redirect('/login?error=Invalid login credentials. Please verify your School Code, Login ID and Password.');
      }

      const tenant = await Tenant.findByPk(tenantId);
      if (!tenant) {
        logger.warn('Failed login attempt: School not found', { tenantId });
        return res.redirect('/login?error=Invalid login credentials. Please verify your School Code, Login ID and Password.');
      }

      user = await User.findOne({ where: { username: identifier, tenant_id: tenantId } });
    }

    if (password.length > 72) {
      logger.warn(`Failed login attempt: Password exceeds maximum allowed length`, { identifier, tenantId });
      return res.redirect('/login?error=Invalid login credentials. Please verify your School Code, Login ID and Password.');
    }

    if (!user) {
      logger.warn(`Failed login attempt: User not found`, { identifier, tenantId });
      // Dummy hash comparison to prevent username enumeration via timing attacks
      await bcrypt.compare(password, '$2a$12$R9h/cIPz0gi.URNNX3canOq.k.oH4nFfMh/p235x80s.t8/p4a/X2');
      return res.redirect('/login?error=Invalid login credentials. Please verify your School Code, Login ID and Password.');
    }

    const isValid = await bcrypt.compare(password, user.password_hash);

    if (!isValid) {
      logger.warn(`Failed login attempt: Invalid password`, { userId: user.id });
      return res.redirect('/login?error=Invalid login credentials. Please verify your School Code, Login ID and Password.');
    }

    if (user.is_active === false) {
      logger.warn(`Failed login attempt: Account deactivated`, { userId: user.id });
      return res.redirect('/login?error=Your account has been deactivated. Please contact administration.');
    }

    if (user.role === 'student') {
      await Session.update({ is_active: false }, { where: { user_id: user.id, is_active: true } });
    }

    let currentSession = null;
    try {
      if (!currentSession && user.tenant_id) {
        currentSession = await AcademicSession.findOne({ where: { is_current: true, tenant_id: user.tenant_id } });
      }
      if (!currentSession && user.tenant_id) {
        const now = new Date();
        const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        const sessionStr = `${year}-${String(year + 1).slice(-2)}`;
        
        let existingSession = await AcademicSession.findOne({ where: { session_name: sessionStr, tenant_id: user.tenant_id } });
        if (existingSession) {
          await AcademicSession.update({ is_current: false }, { where: { is_current: true, tenant_id: user.tenant_id } });
          await existingSession.update({ is_current: true });
          currentSession = existingSession;
        } else {
          try {
            await AcademicSession.update({ is_current: false }, { where: { is_current: true, tenant_id: user.tenant_id } });
            currentSession = await AcademicSession.create({ session_name: sessionStr, is_current: true, tenant_id: user.tenant_id });
          } catch (createErr) {
            const errMsg = String(createErr.message || '');
            const errName = String(createErr.name || '');
            if (errName.includes('UniqueConstraint') || errName.includes('Validation') || errMsg.includes('Validation') || errMsg.includes('Duplicate')) {
              currentSession = await AcademicSession.findOne({ where: { session_name: sessionStr, tenant_id: user.tenant_id } });
              if (currentSession && !currentSession.is_current) {
                await AcademicSession.update({ is_current: false }, { where: { is_current: true, tenant_id: user.tenant_id } });
                await currentSession.update({ is_current: true });
              }
            } else {
              throw createErr;
            }
          }
        }
      }
    } catch (err) {
      const errMsg = String(err.message || '');
      const errName = String(err.name || '');
      if (errName.includes('UniqueConstraint') || errName.includes('Validation') || errMsg.includes('Validation') || errMsg.includes('Duplicate')) {
        logger.debug('Race condition suppressed during session auto-create', { tenant_id: user.tenant_id });
      } else {
        logger.error('Failed to auto-create session during login', err);
      }
    }
    if (currentSession) {
      user.dataValues.current_session = currentSession.session_name;
    }

    if (user.role === 'student' && user.class_id) {
      const studentClass = await Class.findOne({ where: { id: user.class_id, tenant_id: user.tenant_id } });
      if (studentClass) user.dataValues.current_class = studentClass.class_name;
    }

    const token = signToken(user);
    await Session.create({ user_id: user.id, token, is_active: true });
    setAuthCookie(res, token);

    logger.info('User logged in', { userId: user.id, role: user.role });
    return res.redirect(
      user.role === 'super_admin' ? '/super-admin/dashboard' :
      user.role === 'admin' ? '/admin/dashboard' :
      user.role === 'teacher' ? '/teacher/dashboard' :
      '/student/dashboard'
    );
  } catch (err) {
    logger.error('Login failed', err);
    return res.redirect('/login?error=Unable to login right now');
  }
}

async function logout(req, res) {
  try {
    if (req.authToken) {
      await Session.update({ is_active: false }, { where: { token: req.authToken } });
    }
  } catch (err) {
    logger.error('Session invalidation failed during logout', err);
  } finally {
    clearAuthCookie(res);
    return res.redirect('/login?success=Logged out successfully');
  }
}

module.exports = {
  showLogin,
  login,
  logout
};
