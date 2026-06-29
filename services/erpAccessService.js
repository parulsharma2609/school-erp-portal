const { UserERPAccess, ERPModule } = require('../models');
const { Op } = require('sequelize');

/**
 * Checks if a user has access to a specific ERP module.
 * 
 * Rules:
 * - Admin and Super Admin roles are always allowed.
 * - Other roles require an active user_erp_access record.
 * - Access is denied if the record has expired (expires_at in the past).
 * 
 * @param {Object} user The user object (must contain id, tenant_id, and role)
 * @param {string} moduleKey The key of the ERP module (e.g., 'attendance', 'fees')
 * @returns {Promise<boolean>} True if user has access, false otherwise
 */
async function hasAccess(user, moduleKey) {
  if (!user) return false;

  // 1. ADMIN always allowed
  const role = String(user.role).toLowerCase();
  if (role === 'admin' || role === 'super_admin') {
    return true;
  }

  if (!user.id || !user.tenant_id || !moduleKey) {
    return false;
  }

  try {
    // 2. Query user_erp_access checking active record (expires_at is null or in the future)
    const now = new Date();
    const access = await UserERPAccess.findOne({
      where: {
        tenant_id: user.tenant_id,
        user_id: user.id,
        [Op.or]: [
          { expires_at: null },
          { expires_at: { [Op.gt]: now } }
        ]
      },
      include: [
        {
          model: ERPModule,
          where: {
            module_key: moduleKey,
            is_active: true
          },
          required: true
        }
      ]
    });

    return !!access;
  } catch (error) {
    console.error(`Error in erpAccessService.hasAccess: ${error.message}`, error);
    return false;
  }
}

/**
 * Retrieves all active ERP modules a user has access to.
 * 
 * @param {Object} user The user object (must contain id, tenant_id, and role)
 * @returns {Promise<Array>} List of ERPModule objects
 */
async function getUserActiveModules(user) {
  if (!user) return [];
  const role = String(user.role).toLowerCase();
  if (role === 'admin' || role === 'super_admin') {
    return ERPModule.findAll({ where: { is_active: true }, order: [['display_name', 'ASC']] });
  }

  if (!user.id || !user.tenant_id) {
    return [];
  }

  try {
    const now = new Date();
    const accesses = await UserERPAccess.findAll({
      where: {
        tenant_id: user.tenant_id,
        user_id: user.id,
        [Op.or]: [
          { expires_at: null },
          { expires_at: { [Op.gt]: now } }
        ]
      },
      include: [
        {
          model: ERPModule,
          where: { is_active: true },
          required: true
        }
      ],
      order: [[ERPModule, 'display_name', 'ASC']]
    });

    return accesses.map(acc => acc.ERPModule);
  } catch (error) {
    console.error(`Error in erpAccessService.getUserActiveModules: ${error.message}`, error);
    return [];
  }
}

/**
 * Checks if a user has access to a specific action within an ERP module.
 * Strictly checks module status and the permissions array.
 */
async function hasERPPermission(user, moduleKey, permissionKey) {
  if (!user || !user.id || !user.tenant_id || !moduleKey) {
    return false;
  }

  const role = String(user.role || '').toLowerCase();
  if (role === 'admin' || role === 'super_admin') {
    return true;
  }

  try {
    const now = new Date();
    const access = await UserERPAccess.findOne({
      where: {
        tenant_id: user.tenant_id,
        user_id: user.id,
        [Op.or]: [
          { expires_at: null },
          { expires_at: { [Op.gt]: now } }
        ]
      },
      include: [{
        model: ERPModule,
        where: { module_key: moduleKey, is_active: true },
        required: true
      }]
    });

    if (!access) return false;

    // permissions is an array of strings: e.g. ["issue_tc", "issue_bonafide"]
    const permissions = access.permissions || [];
    
    // If no specific permission key is requested, having the module access itself is sufficient
    if (!permissionKey) return true;

    return permissions.includes(permissionKey);
  } catch (error) {
    console.error(`Error in erpAccessService.hasERPPermission: ${error.message}`);
    return false;
  }
}

/**
 * Single source of truth: certificate_type value → permission key.
 * Used by issueCertificate (POST), previewHtml, downloadPdf, and dashboardPage.
 */
const CERT_TYPE_TO_PERM_KEY = {
  BONAFIDE:            'issue_bonafide',
  CHARACTER:           'issue_character',
  STUDY:               'issue_study',
  CONDUCT:             'issue_conduct',
  ATTENDANCE:          'issue_attendance',
  FEE_PAID:            'issue_fee_paid',
  MIGRATION:           'issue_migration',
  TRANSFER_CERTIFICATE:'issue_tc',
  EXPERIENCE:          'issue_teacher_experience',
  SERVICE:             'issue_teacher_service',
  NOC:                 'issue_noc',
  RELIEVING:           'issue_relieving',
  DETENTION:           'issue_detention',
  SUSPENSION:          'issue_suspension',
  TERMINATION:         'issue_termination',
};

/**
 * Returns the permission key for a given certificate_type string.
 * Returns null if the type is unknown.
 */
function getPermissionKeyForCertificateType(certificateType) {
  return CERT_TYPE_TO_PERM_KEY[certificateType] || null;
}

/**
 * Returns the array of certificate_type values the user is permitted to issue.
 * Admin/super_admin bypass returns all known types.
 */
async function getPermittedCertificateTypes(user) {
  if (!user) return [];
  const role = String(user.role || '').toLowerCase();
  if (role === 'admin' || role === 'super_admin') {
    return Object.keys(CERT_TYPE_TO_PERM_KEY);
  }

  try {
    const now = new Date();
    const access = await UserERPAccess.findOne({
      where: {
        tenant_id: user.tenant_id,
        user_id: user.id,
        [Op.or]: [{ expires_at: null }, { expires_at: { [Op.gt]: now } }]
      },
      include: [{
        model: ERPModule,
        where: { module_key: 'certificates', is_active: true },
        required: true
      }]
    });

    const userPerms = access ? (access.permissions || []) : [];
    return Object.entries(CERT_TYPE_TO_PERM_KEY)
      .filter(([, permKey]) => userPerms.includes(permKey))
      .map(([certType]) => certType);
  } catch (error) {
    console.error(`Error in erpAccessService.getPermittedCertificateTypes: ${error.message}`);
    return [];
  }
}

module.exports = {
  hasAccess,
  getUserActiveModules,
  hasERPPermission,
  getPermissionKeyForCertificateType,
  getPermittedCertificateTypes,
};

