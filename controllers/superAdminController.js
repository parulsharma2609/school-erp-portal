const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { sequelize, User, Tenant, Plan, TenantSetting, TenantSubscription, SubscriptionPayment, Class, SubjectMaster, AcademicSession, MasterClass, MasterStream, MasterSubject, MasterAssessmentType, AssessmentType } = require('../models');
const { ReportCardTerm } = require('../models');
const logger = require('../utils/logger');
const auditLogger = require('../utils/auditLogger');
const { validatePassword } = require('../utils/validators');
const { invalidateTenantSettingsCache } = require('../utils/tenantSettingsCache');

async function dashboard(req, res) {
  try {
    const [totalTenants, totalStudents, totalTeachers, activePlans, allSubs, collectedRevenueRaw, totalDiscountGivenRaw] = await Promise.all([
      Tenant.count(),
      User.count({ where: { role: 'student', is_active: true } }),
      User.count({ where: { role: 'teacher' } }),
      Plan.count(),
      TenantSubscription.findAll({ include: [Plan] }),
      SubscriptionPayment.sum('amount_paid'),
      SubscriptionPayment.sum('discount_amount')
    ]);

    let expectedRevenue = 0;
    let collectedRevenue = collectedRevenueRaw || 0;
    let totalDiscountGiven = totalDiscountGivenRaw || 0;

    // Expected Revenue remains based on current active plans
    allSubs.forEach(sub => {
      if (sub.Plan && sub.Plan.yearly_price !== null && sub.Plan.yearly_price !== undefined) {
        const planPrice = parseFloat(sub.Plan.yearly_price) || 0;
        expectedRevenue += planPrice;
      }
    });

    const formatINR = (val) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val);

    res.render('super-admin/dashboard', {
      title: 'Super Admin Dashboard',
      totalTenants,
      totalStudents,
      totalTeachers,
      activePlans,
      expectedRevenue: formatINR(expectedRevenue),
      collectedRevenue: formatINR(collectedRevenue),
      totalDiscountGiven: formatINR(totalDiscountGiven),
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Super Admin Dashboard Error:', err);
    res.status(500).send('Error loading dashboard');
  }
}

async function listTenants(req, res) {
  try {
    const tenants = await Tenant.findAll({
      include: [{
        model: TenantSubscription,
        include: [Plan]
      },
      { model: TenantSetting }],
      order: [['created_at', 'DESC']]
    });

    // Inspect tenant objects before rendering to trace the data structure
    tenants.forEach(t => {
      console.log(`Tenant ${t.id} Settings:`, t.TenantSetting || t.TenantSettings);
    });

    // Map nested contact settings to the root object to ensure EJS bindings work
    const mappedTenants = tenants.map(t => {
      const json = t.toJSON();
      const settings = json.TenantSetting || (json.TenantSettings && json.TenantSettings.length > 0 ? json.TenantSettings[0] : null);
      json.contactEmail = settings ? settings.contact_email : null;
      json.contactPhone = settings ? settings.contact_phone : null;
      return json;
    });

    res.render('super-admin/tenants', {
      title: 'Manage Tenants',
      tenants: mappedTenants,
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('List Tenants Error:', err);
    res.status(500).send('Error loading tenants');
  }
}

async function newTenantPage(req, res) {
  try {
    const plans = await Plan.findAll();
    res.render('super-admin/tenant-form', {
      title: 'Create New Tenant',
      tenant: null,
      tenantAdmin: null,
      plans,
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('New Tenant Page Error:', err);
    res.redirect('/super-admin/tenants?error=Unable to load form');
  }
}

async function createTenant(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const { name, slug, plan_id, admin_name, admin_username, admin_password, contact_email, contact_phone, expires_at } = req.body;
    
    if (!name || !slug) {
      await transaction.rollback();
      return res.redirect('/super-admin/tenants/new?error=Name and Slug are required');
    }

    if (!admin_name || !admin_username || !admin_password) {
      await transaction.rollback();
      return res.redirect('/super-admin/tenants/new?error=Primary Admin details are required');
    }

    if (contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email.trim())) {
      await transaction.rollback();
      return res.redirect('/super-admin/tenants/new?error=Invalid Contact Email format');
    }

    const pwdError = validatePassword(admin_password);
    if (pwdError) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/new?error=${encodeURIComponent(pwdError)}`);
    }

    const tenant = await Tenant.create({ 
      name: name.trim(), 
      slug: slug.trim().toLowerCase() 
    }, { transaction });

    // Academic Session is the only entity auto-created to ensure stable dashboard routing.
    // Classes and Subjects must be manually created by the Tenant Admin.

    const now = new Date();
    const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const sessionStr = `${year}-${String(year + 1).slice(-2)}`;
    const session = await AcademicSession.create({ 
      session_name: sessionStr, 
      is_current: true, 
      tenant_id: tenant.id 
    }, { transaction });

    // Auto-create default report card terms for the new tenant if they don't already exist
    const existingTerms = await ReportCardTerm.findOne({ where: { tenant_id: tenant.id }, transaction });
    if (!existingTerms) {
      const defaultTerms = [
        {
          term_name: 'Half Yearly',
          display_order: 1,
          is_active: true,
          tenant_id: tenant.id
        },
        {
          term_name: 'Annual',
          display_order: 2,
          is_active: true,
          tenant_id: tenant.id
        }
      ];
      await ReportCardTerm.bulkCreate(defaultTerms, { transaction });
    }

    await TenantSetting.create({
      tenant_id: tenant.id,
      school_name: name.trim(),
      school_short_name: name.trim(),
      contact_email: contact_email ? contact_email.trim() : null,
      contact_phone: contact_phone ? contact_phone.trim() : null
    }, { transaction });

    if (plan_id) {
      const parsedPlanId = parseInt(plan_id, 10);
      if (!isNaN(parsedPlanId)) {
        const starts_at = new Date();
        let finalExpiresAt = new Date(starts_at);

        if (expires_at) {
          const [year, month, day] = expires_at.split('-').map(Number);
          finalExpiresAt = new Date(year, month - 1, day, 23, 59, 59, 999);
          
          if (isNaN(finalExpiresAt.getTime())) {
            await transaction.rollback();
            return res.redirect('/super-admin/tenants/new?error=Invalid Expiry Date format');
          }

          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (finalExpiresAt < today) {
            await transaction.rollback();
            return res.redirect('/super-admin/tenants/new?error=Expiry date must be in the future');
          }
        } else {
          finalExpiresAt.setFullYear(finalExpiresAt.getFullYear() + 1);
        }
  
        await TenantSubscription.create({
          tenant_id: tenant.id,
          plan_id: parsedPlanId,
          status: 'ACTIVE',
          starts_at,
          expires_at: finalExpiresAt
        }, { transaction });
      }
    }

    const password_hash = await bcrypt.hash(admin_password, 12);
    await User.create({
      name: admin_name.trim(),
      username: admin_username.trim(),
      password_hash,
      role: 'admin',
      tenant_id: tenant.id
    }, { transaction });

    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: tenant.id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Tenant Created',
      entityType: 'Tenant',
      entityId: tenant.id,
      details: { name, slug, plan_id }
    });

    res.redirect('/super-admin/tenants?success=Tenant created successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Create Tenant Error:', err);
    res.redirect('/super-admin/tenants/new?error=Unable to create tenant');
  }
}

async function editTenantPage(req, res) {
  try {
    const tenant = await Tenant.findByPk(req.params.id, {
      include: [{ model: TenantSubscription }, { model: TenantSetting }]
    });
    
    if (!tenant) return res.redirect('/super-admin/tenants?error=Tenant not found');

    const plans = await Plan.findAll();
    
    const tenantAdmin = await User.findOne({ where: { tenant_id: tenant.id, role: 'admin' } });
    
    const latestPayment = await SubscriptionPayment.findOne({
      where: { tenant_id: tenant.id },
      order: [['payment_date', 'DESC'], ['id', 'DESC']],
      include: [{ model: User, as: 'Creator', attributes: ['name'] }]
    });

    res.render('super-admin/tenant-form', {
      title: `Edit Tenant: ${tenant.name}`,
      tenant,
      tenantAdmin,
      plans,
      latestPayment,
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Edit Tenant Page Error:', err);
    res.redirect('/super-admin/tenants?error=Unable to load form');
  }
}

async function updateTenant(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const { name, slug, plan_id, status, contact_email, contact_phone, expires_at } = req.body;

    if (contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email.trim())) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Invalid Contact Email format`);
    }

    const tenant = await Tenant.findByPk(req.params.id, { transaction });

    if (!tenant) {
      await transaction.rollback();
      return res.redirect('/super-admin/tenants?error=Tenant not found');
    }

    await tenant.update({ 
      name: name.trim(), 
      slug: slug.trim().toLowerCase() 
    }, { transaction });

    const settings = await TenantSetting.findOne({ where: { tenant_id: tenant.id }, transaction });
    if (settings) {
      await settings.update({
        school_name: name.trim(),
        contact_email: contact_email ? contact_email.trim() : null,
        contact_phone: contact_phone ? contact_phone.trim() : null
      }, { transaction });
    } else {
      await TenantSetting.create({
        tenant_id: tenant.id,
        school_name: name.trim(),
        school_short_name: name.trim(),
        contact_email: contact_email ? contact_email.trim() : null,
        contact_phone: contact_phone ? contact_phone.trim() : null
      }, { transaction });
    }

    if (plan_id) {
      const parsedPlanId = parseInt(plan_id, 10);
      if (!isNaN(parsedPlanId)) {
        const newPlan = await Plan.findByPk(parsedPlanId, { transaction });
        if (newPlan) {
          const activeStudents = await User.count({ where: { tenant_id: tenant.id, role: 'student', is_active: true }, transaction });
          const activeTeachers = await User.count({ where: { tenant_id: tenant.id, role: 'teacher', is_active: true }, transaction });
          
          if (activeStudents > newPlan.student_limit || activeTeachers > newPlan.teacher_limit) {
            await transaction.rollback();
            return res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Cannot downgrade because current active users exceed the selected plan limits.`);
          }
        }

        const subscription = await TenantSubscription.findOne({ 
          where: { tenant_id: tenant.id }, 
          transaction 
        });
  
        if (subscription) {
          const subUpdateData = { 
            plan_id: parsedPlanId, 
            status: status ? status.toUpperCase() : 'ACTIVE' 
          };

          if (expires_at) {
            const [year, month, day] = expires_at.split('-').map(Number);
            const parsedExpiresAt = new Date(year, month - 1, day, 23, 59, 59, 999);
            
            if (isNaN(parsedExpiresAt.getTime())) {
              await transaction.rollback();
              return res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Invalid Expiry Date format`);
            }
            
            let existingExpiryStr = '';
            if (subscription.expires_at) {
               const d = new Date(subscription.expires_at);
               const pad = n => String(n).padStart(2, '0');
               existingExpiryStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
            }
            
            // Only enforce future date validation if the expiry date is actually being changed
            if (expires_at !== existingExpiryStr) {
              const today = new Date();
              today.setHours(0, 0, 0, 0);
              if (parsedExpiresAt < today) {
                await transaction.rollback();
                return res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=New expiry date must be in the future`);
              }
            }
            subUpdateData.expires_at = parsedExpiresAt;
          }

          await subscription.update(subUpdateData, { transaction });
        } else {
          const starts_at = new Date();
          let finalExpiresAt = new Date(starts_at);
          
          if (expires_at) {
            const [year, month, day] = expires_at.split('-').map(Number);
            finalExpiresAt = new Date(year, month - 1, day, 23, 59, 59, 999);
          } else {
            finalExpiresAt.setFullYear(finalExpiresAt.getFullYear() + 1);
          }
  
          await TenantSubscription.create({
            tenant_id: tenant.id,
            plan_id: parsedPlanId,
            status: status ? status.toUpperCase() : 'ACTIVE',
            starts_at,
            expires_at: finalExpiresAt
          }, { transaction });
        }
      }
    }

    await transaction.commit();
    
    let actionName = 'Tenant Updated';
    if (status === 'HOLD') actionName = 'Tenant Suspended';
    if (status === 'ACTIVE') actionName = 'Tenant Activated';
    if (status === 'EXPIRED') actionName = 'Tenant Expired';

    auditLogger.log({
      req,
      tenantId: tenant.id,
      userId: req.user.id,
      role: req.user.role,
      action: actionName,
      entityType: 'Tenant',
      entityId: tenant.id,
      details: { name, slug, plan_id, status }
    });

    // Clear cache so navbar updates immediately across the tenant
    invalidateTenantSettingsCache(req.app, tenant.id);

    res.redirect('/super-admin/tenants?success=Tenant updated successfully');
  } catch (err) {
    await transaction.rollback();
    logger.error('Update Tenant Error:', err);
    res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Unable to update tenant`);
  }
}

async function renewSubscription(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const tenantId = parseInt(req.params.id, 10);
    const tenant = await Tenant.findByPk(tenantId, { transaction });
    if (!tenant) {
      await transaction.rollback();
      return res.redirect('/super-admin/tenants?error=Tenant not found');
    }

    const subscription = await TenantSubscription.findOne({
      where: { tenant_id: tenantId },
      transaction
    });

    if (!subscription) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=Cannot renew. No existing subscription found for this tenant. Please assign a plan first.`);
    }

    const previousExpiry = subscription.expires_at;
    const starts_at = new Date();
    const expires_at = new Date(starts_at);
    expires_at.setFullYear(expires_at.getFullYear() + 1);

    await subscription.update({ starts_at, expires_at, status: 'ACTIVE' }, { transaction });
    await transaction.commit();

    auditLogger.log({
      req,
      tenantId: tenant.id,
      userId: req.user.id,
      role: req.user.role,
      action: 'Subscription Renewed',
      entityType: 'TenantSubscription',
      entityId: subscription.id,
      details: { plan_id: subscription.plan_id, previous_expiry_date: previousExpiry, new_expiry_date: expires_at }
    });

    res.redirect(`/super-admin/tenants/${tenant.id}/edit?success=Subscription renewed successfully for 1 year.`);
  } catch (err) {
    await transaction.rollback();
    logger.error('Renew Subscription Error:', err);
    res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Unable to renew subscription`);
  }
}

async function createTenantAdmin(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const tenantId = req.params.id;
    const { admin_name, admin_username, admin_password } = req.body;

    if (!admin_name || !admin_username || !admin_password) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=All admin fields are required`);
    }

    const pwdError = validatePassword(admin_password);
    if (pwdError) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=${encodeURIComponent(pwdError)}`);
    }

    const existingUser = await User.findOne({ where: { username: admin_username.trim(), tenant_id: tenantId }, transaction });
    if (existingUser) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=Username is already taken`);
    }

    const existingAdmin = await User.findOne({ where: { tenant_id: tenantId, role: 'admin' }, transaction });
    if (existingAdmin) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=Tenant already has a primary admin`);
    }

    const password_hash = await bcrypt.hash(admin_password, 12);

    await User.create({
      name: admin_name.trim(),
      username: admin_username.trim(),
      password_hash,
      role: 'admin',
      tenant_id: parseInt(tenantId, 10)
    }, { transaction });

    await transaction.commit();
    res.redirect(`/super-admin/tenants/${tenantId}/edit?success=Tenant Admin created successfully`);
  } catch (err) {
    await transaction.rollback();
    logger.error('Create Tenant Admin Error:', err);
    res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Unable to create tenant admin`);
  }
}

async function resetTenantAdminPassword(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const tenantId = req.params.id;
    const { new_password } = req.body;

    if (!new_password) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=New password is required`);
    }

    const pwdError = validatePassword(new_password);
    if (pwdError) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=${encodeURIComponent(pwdError)}`);
    }

    const existingAdmin = await User.findOne({ where: { tenant_id: tenantId, role: 'admin' }, transaction });
    if (!existingAdmin) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=Tenant admin not found`);
    }

    const password_hash = await bcrypt.hash(new_password, 12);

    await existingAdmin.update({ password_hash }, { transaction });

    await transaction.commit();
    
    auditLogger.log({
      req,
      tenantId: tenantId,
      userId: req.user.id,
      role: req.user.role,
      action: 'Tenant Admin Password Reset',
      entityType: 'User',
      entityId: existingAdmin.id
    });

    res.redirect(`/super-admin/tenants/${tenantId}/edit?success=Tenant Admin password reset successfully`);
  } catch (err) {
    await transaction.rollback();
    logger.error('Reset Tenant Admin Password Error:', err);
    res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Unable to reset password`);
  }
}

/* =========================================================
   MASTER CLASSES MANAGEMENT
   ========================================================= */
async function masterClassesPage(req, res) {
  try {
    const rawClasses = await MasterClass.findAll({ order: [['level_order', 'ASC']] });
    const classes = [];
    for (const c of rawClasses) {
      const inUse = await Class.count({ where: { master_class_id: c.id } }) > 0;
      classes.push({ ...c.toJSON(), inUse });
    }
    res.render('super-admin/master-classes', {
      title: 'Manage Master Classes',
      classes,
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Super Admin Master Classes Error:', err);
    res.redirect('/super-admin/dashboard?error=Unable to load master classes');
  }
}

async function createMasterClass(req, res) {
  try {
    const { name, level_order } = req.body;
    if (!name || !name.trim() || !level_order) {
      return res.redirect('/super-admin/master-classes?error=Name and Level Order are required');
    }

    const existing = await MasterClass.findOne({ where: { name: name.trim() } });
    if (existing) return res.redirect('/super-admin/master-classes?error=A Master Class with this name already exists');

    const mc = await MasterClass.create({
      name: name.trim(),
      level_order: parseInt(level_order, 10),
      is_active: true
    });

    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Class Created', entityType: 'MasterClass', entityId: mc.id, details: { name: mc.name } });
    res.redirect('/super-admin/master-classes?success=Master Class created successfully');
  } catch (err) {
    logger.error('Create Master Class Error:', err);
    res.redirect('/super-admin/master-classes?error=Unable to create master class');
  }
}

async function updateMasterClass(req, res) {
  try {
    const { name, level_order } = req.body;
    const mc = await MasterClass.findByPk(req.params.id);
    if (!mc) return res.redirect('/super-admin/master-classes?error=Master Class not found');

    if (name.trim() !== mc.name) {
      const existing = await MasterClass.findOne({ where: { name: name.trim() } });
      if (existing) return res.redirect('/super-admin/master-classes?error=A Master Class with this name already exists');
    }

    await mc.update({
      name: name.trim(),
      level_order: parseInt(level_order, 10)
    });

    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Class Updated', entityType: 'MasterClass', entityId: mc.id, details: { name: mc.name } });
    res.redirect('/super-admin/master-classes?success=Master Class updated successfully');
  } catch (err) {
    logger.error('Update Master Class Error:', err);
    res.redirect('/super-admin/master-classes?error=Unable to update master class');
  }
}

async function toggleMasterClass(req, res) {
  try {
    const mc = await MasterClass.findByPk(req.params.id);
    if (!mc) return res.redirect('/super-admin/master-classes?error=Master Class not found');
    
    await mc.update({ is_active: !mc.is_active });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Class Toggled', entityType: 'MasterClass', entityId: mc.id, details: { is_active: mc.is_active } });
    
    res.redirect(`/super-admin/master-classes?success=Master Class marked as ${mc.is_active ? 'Active' : 'Inactive'}`);
  } catch (err) {
    logger.error('Toggle Master Class Error:', err);
    res.redirect('/super-admin/master-classes?error=Unable to toggle status');
  }
}

async function deleteMasterClass(req, res) {
  try {
    const id = req.params.id;
    const inUse = await Class.count({ where: { master_class_id: id } }) > 0;
    if (inUse) return res.redirect('/super-admin/master-classes?error=Cannot delete: This class is currently in use by tenants');
    
    await MasterClass.destroy({ where: { id } });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Class Deleted', entityType: 'MasterClass', entityId: id });
    
    res.redirect('/super-admin/master-classes?success=Master Class deleted successfully');
  } catch (err) {
    logger.error('Delete Master Class Error:', err);
    res.redirect('/super-admin/master-classes?error=Unable to delete master class');
  }
}

/* =========================================================
   MASTER STREAMS MANAGEMENT
   ========================================================= */
async function masterStreamsPage(req, res) {
  try {
    const rawStreams = await MasterStream.findAll({ order: [['name', 'ASC']] });
    const streams = [];
    for (const s of rawStreams) {
      const inUse = await Class.count({ where: { master_stream_id: s.id } }) > 0;
      streams.push({ ...s.toJSON(), inUse });
    }
    res.render('super-admin/master-streams', {
      title: 'Manage Master Streams',
      streams,
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Super Admin Master Streams Error:', err);
    res.redirect('/super-admin/dashboard?error=Unable to load master streams');
  }
}

async function createMasterStream(req, res) {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.redirect('/super-admin/master-streams?error=Name is required');
    }

    const existing = await MasterStream.findOne({ where: { name: name.trim() } });
    if (existing) return res.redirect('/super-admin/master-streams?error=A Master Stream with this name already exists');

    const ms = await MasterStream.create({
      name: name.trim(),
      is_active: true
    });

    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Stream Created', entityType: 'MasterStream', entityId: ms.id, details: { name: ms.name } });
    res.redirect('/super-admin/master-streams?success=Master Stream created successfully');
  } catch (err) {
    logger.error('Create Master Stream Error:', err);
    res.redirect('/super-admin/master-streams?error=Unable to create master stream');
  }
}

async function updateMasterStream(req, res) {
  try {
    const { name } = req.body;
    const ms = await MasterStream.findByPk(req.params.id);
    if (!ms) return res.redirect('/super-admin/master-streams?error=Master Stream not found');

    if (name.trim() !== ms.name) {
      const existing = await MasterStream.findOne({ where: { name: name.trim() } });
      if (existing) return res.redirect('/super-admin/master-streams?error=A Master Stream with this name already exists');
    }

    await ms.update({ name: name.trim() });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Stream Updated', entityType: 'MasterStream', entityId: ms.id, details: { name: ms.name } });
    res.redirect('/super-admin/master-streams?success=Master Stream updated successfully');
  } catch (err) {
    logger.error('Update Master Stream Error:', err);
    res.redirect('/super-admin/master-streams?error=Unable to update master stream');
  }
}

async function toggleMasterStream(req, res) {
  try {
    const ms = await MasterStream.findByPk(req.params.id);
    if (!ms) return res.redirect('/super-admin/master-streams?error=Master Stream not found');
    
    await ms.update({ is_active: !ms.is_active });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Stream Toggled', entityType: 'MasterStream', entityId: ms.id, details: { is_active: ms.is_active } });
    
    res.redirect(`/super-admin/master-streams?success=Master Stream marked as ${ms.is_active ? 'Active' : 'Inactive'}`);
  } catch (err) {
    logger.error('Toggle Master Stream Error:', err);
    res.redirect('/super-admin/master-streams?error=Unable to toggle status');
  }
}

async function deleteMasterStream(req, res) {
  try {
    const id = req.params.id;
    const inUse = await Class.count({ where: { master_stream_id: id } }) > 0;
    if (inUse) return res.redirect('/super-admin/master-streams?error=Cannot delete: This stream is currently in use by tenants');
    
    await MasterStream.destroy({ where: { id } });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Stream Deleted', entityType: 'MasterStream', entityId: id });
    
    res.redirect('/super-admin/master-streams?success=Master Stream deleted successfully');
  } catch (err) {
    logger.error('Delete Master Stream Error:', err);
    res.redirect('/super-admin/master-streams?error=Unable to delete master stream');
  }
}

/* =========================================================
   MASTER SUBJECTS MANAGEMENT
   ========================================================= */
async function masterSubjectsPage(req, res) {
  try {
    const rawSubjects = await MasterSubject.findAll({ order: [['name', 'ASC']] });
    const subjects = [];
    for (const s of rawSubjects) {
      const inUse = await SubjectMaster.count({ where: { master_subject_id: s.id } }) > 0;
      subjects.push({ ...s.toJSON(), inUse });
    }
    res.render('super-admin/master-subjects', {
      title: 'Manage Master Subjects',
      subjects,
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Super Admin Master Subjects Error:', err);
    res.redirect('/super-admin/dashboard?error=Unable to load master subjects');
  }
}

async function createMasterSubject(req, res) {
  try {
    const { name, code } = req.body;
    if (!name || !name.trim()) {
      return res.redirect('/super-admin/master-subjects?error=Subject name is required');
    }

    const existing = await MasterSubject.findOne({ where: { name: name.trim() } });
    if (existing) return res.redirect('/super-admin/master-subjects?error=A Master Subject with this name already exists');

    const ms = await MasterSubject.create({
      name: name.trim(),
      code: code ? code.trim() : null,
      is_active: true
    });

    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Subject Created', entityType: 'MasterSubject', entityId: ms.id, details: { name: ms.name } });
    res.redirect('/super-admin/master-subjects?success=Master Subject created successfully');
  } catch (err) {
    logger.error('Create Master Subject Error:', err);
    res.redirect('/super-admin/master-subjects?error=Unable to create master subject');
  }
}

async function updateMasterSubject(req, res) {
  try {
    const { name, code } = req.body;
    const ms = await MasterSubject.findByPk(req.params.id);
    if (!ms) return res.redirect('/super-admin/master-subjects?error=Master Subject not found');

    if (name.trim() !== ms.name) {
      const existing = await MasterSubject.findOne({ where: { name: name.trim() } });
      if (existing) return res.redirect('/super-admin/master-subjects?error=A Master Subject with this name already exists');
    }

    await ms.update({
      name: name.trim(),
      code: code ? code.trim() : null
    });

    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Subject Updated', entityType: 'MasterSubject', entityId: ms.id, details: { name: ms.name } });
    res.redirect('/super-admin/master-subjects?success=Master Subject updated successfully');
  } catch (err) {
    logger.error('Update Master Subject Error:', err);
    res.redirect('/super-admin/master-subjects?error=Unable to update master subject');
  }
}

async function toggleMasterSubject(req, res) {
  try {
    const ms = await MasterSubject.findByPk(req.params.id);
    if (!ms) return res.redirect('/super-admin/master-subjects?error=Master Subject not found');
    
    await ms.update({ is_active: !ms.is_active });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Subject Toggled', entityType: 'MasterSubject', entityId: ms.id, details: { is_active: ms.is_active } });
    
    res.redirect(`/super-admin/master-subjects?success=Master Subject marked as ${ms.is_active ? 'Active' : 'Inactive'}`);
  } catch (err) {
    logger.error('Toggle Master Subject Error:', err);
    res.redirect('/super-admin/master-subjects?error=Unable to toggle status');
  }
}

async function deleteMasterSubject(req, res) {
  try {
    const id = req.params.id;
    const inUse = await SubjectMaster.count({ where: { master_subject_id: id } }) > 0;
    if (inUse) return res.redirect('/super-admin/master-subjects?error=Cannot delete: This subject is currently in use by tenants');
    
    await MasterSubject.destroy({ where: { id } });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Subject Deleted', entityType: 'MasterSubject', entityId: id });
    
    res.redirect('/super-admin/master-subjects?success=Master Subject deleted successfully');
  } catch (err) {
    logger.error('Delete Master Subject Error:', err);
    res.redirect('/super-admin/master-subjects?error=Unable to delete master subject');
  }
}

/* =========================================================
   MASTER ASSESSMENT TYPES MANAGEMENT
   ========================================================= */
async function masterAssessmentTypesPage(req, res) {
  try {
    const rawTypes = await MasterAssessmentType.findAll({ order: [['display_order', 'ASC']] });
    
    const usageCounts = await AssessmentType.findAll({
      attributes: ['master_assessment_type_id', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['master_assessment_type_id']
    });
    const usageMap = new Map(usageCounts.map(u => [u.master_assessment_type_id, parseInt(u.get('count'), 10)]));
    
    const assessmentTypes = rawTypes.map(t => {
      return { ...t.toJSON(), inUse: (usageMap.get(t.id) || 0) > 0 };
    });

    res.render('super-admin/master-assessment-types', {
      title: 'Manage Master Assessment Types',
      assessmentTypes,
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Super Admin Master Assessment Types Error:', err);
    res.redirect('/super-admin/dashboard?error=Unable to load master assessment types');
  }
}

async function createMasterAssessmentType(req, res) {
  try {
    const { category_code, category_name, display_order, allows_sequence } = req.body;
    if (!category_code || !category_code.trim() || !category_name || !category_name.trim()) {
      return res.redirect('/super-admin/master-assessment-types?error=Category Code and Name are required');
    }

    const existing = await MasterAssessmentType.findOne({ where: { category_code: category_code.trim().toUpperCase() } });
    if (existing) return res.redirect('/super-admin/master-assessment-types?error=A Master Assessment Type with this Category Code already exists');

    const mat = await MasterAssessmentType.create({
      category_code: category_code.trim().toUpperCase(),
      category_name: category_name.trim(),
      display_order: parseInt(display_order || 0, 10),
      allows_sequence: allows_sequence === 'on' || allows_sequence === 'true',
      is_active: true
    });

    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Assessment Type Created', entityType: 'MasterAssessmentType', entityId: mat.id, details: { category_code: mat.category_code } });
    res.redirect('/super-admin/master-assessment-types?success=Master Assessment Type created successfully');
  } catch (err) {
    logger.error('Create Master Assessment Type Error:', err);
    res.redirect('/super-admin/master-assessment-types?error=Unable to create master assessment type');
  }
}

async function updateMasterAssessmentType(req, res) {
  try {
    const { category_name, display_order, allows_sequence } = req.body;
    const mat = await MasterAssessmentType.findByPk(req.params.id);
    if (!mat) return res.redirect('/super-admin/master-assessment-types?error=Master Assessment Type not found');

    await mat.update({
      category_name: category_name.trim(),
      display_order: parseInt(display_order || 0, 10),
      allows_sequence: allows_sequence === 'on' || allows_sequence === 'true'
    });

    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Assessment Type Updated', entityType: 'MasterAssessmentType', entityId: mat.id, details: { category_name: mat.category_name } });
    res.redirect('/super-admin/master-assessment-types?success=Master Assessment Type updated successfully');
  } catch (err) {
    logger.error('Update Master Assessment Type Error:', err);
    res.redirect('/super-admin/master-assessment-types?error=Unable to update master assessment type');
  }
}

async function toggleMasterAssessmentType(req, res) {
  try {
    const mat = await MasterAssessmentType.findByPk(req.params.id);
    if (!mat) return res.redirect('/super-admin/master-assessment-types?error=Master Assessment Type not found');
    
    await mat.update({ is_active: !mat.is_active });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Assessment Type Toggled', entityType: 'MasterAssessmentType', entityId: mat.id, details: { is_active: mat.is_active } });
    
    res.redirect(`/super-admin/master-assessment-types?success=Master Assessment Type marked as ${mat.is_active ? 'Active' : 'Inactive'}`);
  } catch (err) {
    logger.error('Toggle Master Assessment Type Error:', err);
    res.redirect('/super-admin/master-assessment-types?error=Unable to toggle status');
  }
}

async function deleteMasterAssessmentType(req, res) {
  try {
    const id = req.params.id;
    const inUse = await AssessmentType.count({ where: { master_assessment_type_id: id } }) > 0;
    if (inUse) return res.redirect('/super-admin/master-assessment-types?error=Cannot delete: This assessment type is currently in use by tenants');
    
    await MasterAssessmentType.destroy({ where: { id } });
    auditLogger.log({ req, userId: req.user.id, role: req.user.role, action: 'Master Assessment Type Deleted', entityType: 'MasterAssessmentType', entityId: id });
    
    res.redirect('/super-admin/master-assessment-types?success=Master Assessment Type deleted successfully');
  } catch (err) {
    logger.error('Delete Master Assessment Type Error:', err);
    res.redirect('/super-admin/master-assessment-types?error=Unable to delete master assessment type');
  }
}

/* =========================================================
   PLATFORM MANAGEMENT
   Leads, Landing Page, Plans, Branding, System Logs
   ========================================================= */
async function leadsPage(req, res) {
  try {
    const { status } = req.query;
    const whereClause = {};
    if (status && status !== 'all') {
      whereClause.status = status;
    }

    const leads = await sequelize.models.DemoRequest.findAll({
      where: whereClause,
      order: [['created_at', 'DESC']]
    });

    res.render('super-admin/leads', {
      title: 'Manage Leads',
      leads,
      currentStatus: status || 'all',
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Leads Page Error:', err);
    res.redirect('/super-admin/dashboard?error=Unable to load leads');
  }
}

async function updateLeadStatus(req, res) {
  try {
    const { status } = req.body;
    const lead = await sequelize.models.DemoRequest.findByPk(req.params.id);
    if (!lead) return res.redirect('/super-admin/leads?error=Lead not found');

    await lead.update({ status });
    res.redirect(`/super-admin/leads?success=Lead status updated to ${status}`);
  } catch (err) {
    logger.error('Update Lead Status Error:', err);
    res.redirect('/super-admin/leads?error=Unable to update lead status');
  }
}

async function deleteLead(req, res) {
  try {
    const lead = await sequelize.models.DemoRequest.findByPk(req.params.id);
    if (!lead) return res.redirect('/super-admin/leads?error=Lead not found');

    await lead.destroy();
    res.redirect('/super-admin/leads?success=Lead deleted permanently');
  } catch (err) {
    logger.error('Delete Lead Error:', err);
    res.redirect('/super-admin/leads?error=Unable to delete lead');
  }
}

async function landingPageSettings(req, res) {
  try {
    const expectedAssets = [
      { key: 'site_logo', name: 'Site Logo' },
      { key: 'favicon', name: 'Favicon' },
      { key: 'hero_preview', name: 'Hero Preview Screenshot' },
      { key: 'og_image', name: 'Social Share Image (OG Image)' },
      { key: 'dashboard', name: 'Dashboard Screenshot' },
      { key: 'question_bank', name: 'Question Bank Screenshot' },
      { key: 'create_test', name: 'Create Test Screenshot' },
      { key: 'reports', name: 'Reports Screenshot' },
      { key: 'learning_module', name: 'Learning Module Screenshot' },
      { key: 'student_portal', name: 'Student Portal Screenshot' }
    ];

    const dbAssets = await sequelize.models.LandingPageAsset.findAll();
    const assetMap = new Map(dbAssets.map(a => [a.asset_key, a]));

    const displayAssets = expectedAssets.map(ea => {
      return {
        key: ea.key,
        name: ea.name,
        record: assetMap.get(ea.key) || null
      };
    });

    res.render('super-admin/landing-page', {
      title: 'Landing Page CMS - Images',
      assets: displayAssets,
      activeTab: 'images',
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Landing Page Assets Error:', err);
    res.redirect('/super-admin/dashboard?error=Unable to load landing page assets');
  }
}

async function uploadLandingPageAsset(req, res) {
  try {
    const { asset_key, asset_name } = req.body;
    if (!req.file) return res.redirect('/super-admin/landing-page?error=Please select a file to upload');
    if (req.file.size > 50 * 1024 * 1024) return res.redirect('/super-admin/landing-page?error=File exceeds 50MB size limit');

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'video/mp4', 'video/webm'];
    if (!allowedTypes.includes(req.file.mimetype)) return res.redirect('/super-admin/landing-page?error=Invalid file type. Allowed: JPG, PNG, WEBP, SVG, MP4, WEBM');
    if (req.file.mimetype === 'image/svg+xml' && !['site_logo', 'favicon'].includes(asset_key)) return res.redirect('/super-admin/landing-page?error=SVG is only allowed for Logo and Favicon');
    if (['video/mp4', 'video/webm'].includes(req.file.mimetype) && asset_key !== 'hero_preview') return res.redirect('/super-admin/landing-page?error=Videos are only allowed for Hero Preview');

    const ext = path.extname(req.file.originalname) || (req.file.mimetype === 'image/svg+xml' ? '.svg' : (req.file.mimetype.startsWith('video/') ? (req.file.mimetype === 'video/mp4' ? '.mp4' : '.webm') : '.png'));
    const filename = `${asset_key}-${Date.now()}${ext}`;
    const uploadDir = path.join(__dirname, '..', '..', 'uploads', 'public', 'landing-page');
    
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(path.join(uploadDir, filename), req.file.buffer);

    const LandingPageAsset = sequelize.models.LandingPageAsset;
    const existing = await LandingPageAsset.findOne({ where: { asset_key } });
    
    const payload = { file_path: `/uploads/public/landing-page/${filename}`, original_filename: req.file.originalname, file_size: req.file.size, mime_type: req.file.mimetype, uploaded_by: req.user.id };

    if (existing) {
      const oldPath = path.join(__dirname, '..', '..', existing.file_path.replace(/^\//, ''));
      if (fs.existsSync(oldPath)) { try { fs.unlinkSync(oldPath); } catch(e) { logger.warn('Could not delete old asset file', e); } }
      await existing.update(payload);
    } else {
      await LandingPageAsset.create({ asset_key, asset_name, ...payload });
    }

    res.redirect('/super-admin/landing-page?success=Asset uploaded successfully');
  } catch (err) {
    logger.error('Upload Landing Page Asset Error:', err);
    res.redirect('/super-admin/landing-page?error=Failed to upload asset');
  }
}

async function deleteLandingPageAsset(req, res) {
  try {
    const asset = await sequelize.models.LandingPageAsset.findByPk(req.params.id);
    if (!asset) return res.redirect('/super-admin/landing-page?error=Asset not found');
    const absolutePath = path.join(__dirname, '..', '..', asset.file_path.replace(/^\//, ''));
    if (fs.existsSync(absolutePath)) { try { fs.unlinkSync(absolutePath); } catch(e) { logger.warn('Could not delete asset file', e); } }
    await asset.destroy();
    res.redirect('/super-admin/landing-page?success=Asset deleted successfully');
  } catch (err) {
    logger.error('Delete Landing Page Asset Error:', err);
    res.redirect('/super-admin/landing-page?error=Failed to delete asset');
  }
}

async function recordPayment(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const tenantId = parseInt(req.params.id, 10);
    const { amount_paid, payment_type, notes } = req.body;

    const tenant = await Tenant.findByPk(tenantId, { transaction });
    if (!tenant) {
      await transaction.rollback();
      return res.redirect('/super-admin/tenants?error=Tenant not found');
    }

    const subscription = await TenantSubscription.findOne({
      where: { 
        tenant_id: tenantId,
        status: 'ACTIVE'
      },
      include: [Plan],
      transaction
    });

    if (!subscription || !subscription.Plan) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=Cannot record payment. No active plan found.`);
    }

    const parsedAmountPaid = parseFloat(amount_paid);
    if (isNaN(parsedAmountPaid) || parsedAmountPaid < 0) {
      await transaction.rollback();
      return res.redirect(`/super-admin/tenants/${tenantId}/edit?error=Invalid amount paid`);
    }

    const planPrice = parseFloat(subscription.Plan.yearly_price) || 0;
    let discountAmount = planPrice - parsedAmountPaid;
    if (discountAmount < 0) discountAmount = 0;

    // 1. Insert immutable row into ledger
    await sequelize.models.SubscriptionPayment.create({
      tenant_id: tenantId,
      subscription_id: subscription.id,
      plan_id: subscription.plan_id,
      plan_name_snapshot: subscription.Plan.name,
      plan_price_snapshot: planPrice,
      amount_paid: parsedAmountPaid,
      discount_amount: discountAmount,
      payment_type: payment_type || 'MANUAL',
      payment_date: new Date(),
      notes: notes ? notes.trim() : null,
      created_by: req.user.id
    }, { transaction });

    await transaction.commit();

    auditLogger.log({
      req,
      tenantId: tenantId,
      userId: req.user.id,
      role: req.user.role,
      action: 'Payment Recorded',
      entityType: 'SubscriptionPayment',
      entityId: subscription.id,
      details: { amount_paid: parsedAmountPaid, payment_type }
    });

    res.redirect(`/super-admin/tenants/${tenantId}/edit?success=Payment recorded successfully`);
  } catch (err) {
    await transaction.rollback();
    logger.error('Record Payment Error:', err);
    res.redirect(`/super-admin/tenants/${req.params.id}/edit?error=Unable to record payment`);
  }
}

/* =========================================================
   TRUSTED SCHOOLS MANAGEMENT
   ========================================================= */
async function listTrustedSchools(req, res) {
  try {
    const schools = await sequelize.models.LandingPageSchool.findAll({
      order: [['display_order', 'ASC'], ['created_at', 'DESC']]
    });
    res.render('super-admin/trusted-schools', {
      title: 'Landing Page CMS - Trusted Schools',
      schools,
      activeTab: 'schools',
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('List Trusted Schools Error:', err);
    res.redirect('/super-admin/landing-page?error=Unable to load trusted schools');
  }
}

async function newTrustedSchoolPage(req, res) {
  res.render('super-admin/trusted-school-form', {
    title: 'Landing Page CMS - Add Trusted School',
    school: null,
    activeTab: 'schools',
    currentUser: req.user,
    success: req.query.success,
    error: req.query.error
  });
}

async function createTrustedSchool(req, res) {
  try {
    const { school_name, school_website, principal_name, principal_designation, testimonial, display_order, is_featured, is_active } = req.body;

    if (!school_name || !school_name.trim()) {
      return res.redirect('/super-admin/landing-page/schools/new?error=School Name is required');
    }

    let school_logo = null;
    let principal_photo = null;
    const uploadDir = path.join(__dirname, '..', '..', 'uploads', 'public', 'trusted-schools');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    if (req.files) {
      if (req.files.school_logo && req.files.school_logo[0]) {
        const file = req.files.school_logo[0];
        const ext = path.extname(file.originalname) || '.png';
        const filename = `school-${Date.now()}${ext}`;
        fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
        school_logo = `/uploads/public/trusted-schools/${filename}`;
      }
      if (req.files.principal_photo && req.files.principal_photo[0]) {
        const file = req.files.principal_photo[0];
        const ext = path.extname(file.originalname) || '.png';
        const filename = `principal-${Date.now()}${ext}`;
        fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
        principal_photo = `/uploads/public/trusted-schools/${filename}`;
      }
    }

    await sequelize.models.LandingPageSchool.create({
      school_name: school_name.trim(),
      school_website: school_website ? school_website.trim() : null,
      school_logo,
      principal_name: principal_name ? principal_name.trim() : null,
      principal_designation: principal_designation ? principal_designation.trim() : null,
      principal_photo,
      testimonial: testimonial ? testimonial.trim() : null,
      display_order: parseInt(display_order, 10) || 0,
      is_featured: is_featured === 'on' || is_featured === 'true',
      is_active: is_active === 'on' || is_active === 'true'
    });

    res.redirect('/super-admin/landing-page/schools?success=School added successfully');
  } catch (err) {
    logger.error('Create Trusted School Error:', err);
    res.redirect('/super-admin/landing-page/schools/new?error=Failed to add school');
  }
}

async function editTrustedSchoolPage(req, res) {
  try {
    const school = await sequelize.models.LandingPageSchool.findByPk(req.params.id);
    if (!school) return res.redirect('/super-admin/landing-page/schools?error=School not found');

    res.render('super-admin/trusted-school-form', {
      title: 'Landing Page CMS - Edit Trusted School',
      school,
      activeTab: 'schools',
      currentUser: req.user,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    logger.error('Edit Trusted School Page Error:', err);
    res.redirect('/super-admin/landing-page/schools?error=Unable to load form');
  }
}

async function updateTrustedSchool(req, res) {
  try {
    const school = await sequelize.models.LandingPageSchool.findByPk(req.params.id);
    if (!school) return res.redirect('/super-admin/landing-page/schools?error=School not found');

    const { school_name, school_website, principal_name, principal_designation, testimonial, display_order, is_featured, is_active } = req.body;

    if (!school_name || !school_name.trim()) {
      return res.redirect(`/super-admin/landing-page/schools/${school.id}/edit?error=School Name is required`);
    }

    let school_logo = school.school_logo;
    let principal_photo = school.principal_photo;
    const uploadDir = path.join(__dirname, '..', '..', 'uploads', 'public', 'trusted-schools');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    if (req.files) {
      if (req.files.school_logo && req.files.school_logo[0]) {
        if (school_logo) {
          const oldPath = path.join(__dirname, '..', '..', school_logo.replace(/^\//, ''));
          if (fs.existsSync(oldPath)) { try { fs.unlinkSync(oldPath); } catch(e) {} }
        }
        const file = req.files.school_logo[0];
        const ext = path.extname(file.originalname) || '.png';
        const filename = `school-${Date.now()}${ext}`;
        fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
        school_logo = `/uploads/public/trusted-schools/${filename}`;
      }
      if (req.files.principal_photo && req.files.principal_photo[0]) {
        if (principal_photo) {
          const oldPath = path.join(__dirname, '..', '..', principal_photo.replace(/^\//, ''));
          if (fs.existsSync(oldPath)) { try { fs.unlinkSync(oldPath); } catch(e) {} }
        }
        const file = req.files.principal_photo[0];
        const ext = path.extname(file.originalname) || '.png';
        const filename = `principal-${Date.now()}${ext}`;
        fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
        principal_photo = `/uploads/public/trusted-schools/${filename}`;
      }
    }

    await school.update({
      school_name: school_name.trim(),
      school_website: school_website ? school_website.trim() : null,
      school_logo,
      principal_name: principal_name ? principal_name.trim() : null,
      principal_designation: principal_designation ? principal_designation.trim() : null,
      principal_photo,
      testimonial: testimonial ? testimonial.trim() : null,
      display_order: parseInt(display_order, 10) || 0,
      is_featured: is_featured === 'on' || is_featured === 'true',
      is_active: is_active === 'on' || is_active === 'true'
    });

    res.redirect('/super-admin/landing-page/schools?success=School updated successfully');
  } catch (err) {
    logger.error('Update Trusted School Error:', err);
    res.redirect(`/super-admin/landing-page/schools/${req.params.id}/edit?error=Failed to update school`);
  }
}

async function deleteTrustedSchool(req, res) {
  try {
    const school = await sequelize.models.LandingPageSchool.findByPk(req.params.id);
    if (!school) return res.redirect('/super-admin/landing-page/schools?error=School not found');

    if (school.school_logo) {
      const oldPath = path.join(__dirname, '..', '..', school.school_logo.replace(/^\//, ''));
      if (fs.existsSync(oldPath)) { try { fs.unlinkSync(oldPath); } catch(e) {} }
    }
    if (school.principal_photo) {
      const oldPath = path.join(__dirname, '..', '..', school.principal_photo.replace(/^\//, ''));
      if (fs.existsSync(oldPath)) { try { fs.unlinkSync(oldPath); } catch(e) {} }
    }

    await school.destroy();
    res.redirect('/super-admin/landing-page/schools?success=School deleted successfully');
  } catch (err) {
    logger.error('Delete Trusted School Error:', err);
    res.redirect('/super-admin/landing-page/schools?error=Failed to delete school');
  }
}

module.exports = {
  dashboard,
  listTenants,
  newTenantPage,
  createTenant,
  editTenantPage,
  updateTenant,
  renewSubscription,
  createTenantAdmin,
  resetTenantAdminPassword,
  masterClassesPage,
  createMasterClass,
  updateMasterClass,
  toggleMasterClass,
  deleteMasterClass,
  masterStreamsPage,
  createMasterStream,
  updateMasterStream,
  toggleMasterStream,
  deleteMasterStream,
  masterSubjectsPage,
  createMasterSubject,
  updateMasterSubject,
  toggleMasterSubject,
  deleteMasterSubject,
  masterAssessmentTypesPage,
  createMasterAssessmentType,
  updateMasterAssessmentType,
  toggleMasterAssessmentType,
  deleteMasterAssessmentType,
  leadsPage,
  updateLeadStatus,
  deleteLead,
  landingPageSettings,
  uploadLandingPageAsset,
  deleteLandingPageAsset,
  listTrustedSchools,
  newTrustedSchoolPage,
  createTrustedSchool,
  editTrustedSchoolPage,
  updateTrustedSchool,
  deleteTrustedSchool,
  recordPayment
};
