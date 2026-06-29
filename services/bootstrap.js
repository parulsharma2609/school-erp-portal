const bcrypt = require('bcryptjs');
const { sequelize, User, AcademicSession, ERPModule } = require('../models');
const logger = require('../utils/logger');

async function bootstrapInitialData() {
  try {
    console.log('\n=========================================');
    console.log('🌱 Seed started: Checking database state...');
    
    // VERIFY MODEL SCHEMA FIRST to prevent "Unknown attributes" crashes
    if (!User.rawAttributes.username) {
      console.error('\n❌ SCHEMA MISMATCH ERROR:');
      console.error('The Sequelize User model is missing the "username" attribute.');
      console.error('Please update models/User.js to include:');
      console.error('  username: { type: DataTypes.STRING, unique: true, allowNull: true }');
      console.error('Seed aborted to prevent partial/failed inserts.\n');
      return;
    }

    // Seed ERP modules
    console.log('📦 Seeding ERP modules registry...');
    const erpModules = [
      { module_key: 'attendance', display_name: 'Attendance Management' },
      { module_key: 'fees', display_name: 'Fees & Finance' },
      { module_key: 'transport', display_name: 'Transport Management' },
      { module_key: 'library', display_name: 'Library Management' },
      { module_key: 'inventory', display_name: 'Inventory Management' },
      { module_key: 'admissions', display_name: 'Admissions & Enrollment' },
      { module_key: 'certificates', display_name: 'Certificates Management' }
    ];

    for (const mod of erpModules) {
      await ERPModule.findOrCreate({
        where: { module_key: mod.module_key },
        defaults: { display_name: mod.display_name, is_active: true }
      });
    }
    console.log('✅ ERP modules registry verified/seeded.');

    // 2. Check if database already has an admin
    const adminCount = await User.count({ where: { role: 'super_admin' } });

    if (adminCount > 0) {
      console.log('✅ Super Admin user exists. Skipping initial bootstrap.');
      console.log('=========================================\n');
      return;
    }

    console.log('⚠️ No Super Admin user found. Creating initial Platform Owner and Session...');
    const transaction = await sequelize.transaction();

    try {
      // 2. Create Initial Active Academic Session
      const now = new Date();
      const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const sessionStr = `${year}-${String(year + 1).slice(-2)}`;
      const [session] = await AcademicSession.findOrCreate({ 
        where: { session_name: sessionStr, tenant_id: 1 }, 
        defaults: { is_current: true },
        transaction 
      });

      function cleanEnvValue(value) {
        if (!value) return '';
        let cleaned = String(value).trim();
        while ((cleaned.startsWith("'") && cleaned.endsWith("'")) || (cleaned.startsWith('"') && cleaned.endsWith('"'))) {
          cleaned = cleaned.slice(1, -1);
        }
        return cleaned;
      }

      // 3. Create Initial Admin
      const adminUsername = cleanEnvValue(process.env.ADMIN_USER || process.env.ADMIN_USERNAME) || 'admin';
      const expectedPassword = cleanEnvValue(process.env.ADMIN_PASSWORD || process.env.ADMIN_PASS);
      const adminPass = expectedPassword || 'admin';

      const adminPasswordHash = await bcrypt.hash(adminPass, 12);
      
      await User.create({
        name: 'System Administrator',
        username: adminUsername,
        password_hash: adminPasswordHash,
        role: 'super_admin',
        tenant_id: 1
      }, { transaction });

      await transaction.commit();
      console.log(`✅ Seed completed successfully!
      - Admin created: 1 (${adminUsername})
      - Session created: ${sessionStr}`);
      
      console.log('\n🔑 Login Credentials:');
      console.log(`   Admin: ${adminUsername} / ${expectedPassword ? '******** (from ENV)' : 'admin'}`);
      console.log('=========================================\n');
    } catch (err) {
      await transaction.rollback();
      console.error('\n❌ ERROR during bootstrapping seed data:', err.message);
      console.error(err.stack);
      console.error('Seed transaction rolled back to prevent partial data.\n');
    }
  } catch (error) {
    console.error('\n❌ Bootstrap initial check failed:', error.message);
    console.error(error.stack);
  }
}

module.exports = { bootstrapInitialData };