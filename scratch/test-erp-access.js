require('dotenv').config();
const { sequelize, User, Tenant, ERPModule, UserERPAccess } = require('../models');
const erpAccessService = require('../services/erpAccessService');
const requireERPAccess = require('../middleware/requireERPAccess');
const { bootstrapInitialData } = require('../services/bootstrap');

async function run() {
  console.log('🔄 Syncing database tables...');
  await sequelize.sync();

  console.log('🌱 Seeding default ERP modules registry...');
  await bootstrapInitialData();

  // Find or create test tenant
  const [tenant] = await Tenant.findOrCreate({
    where: { id: 1 },
    defaults: { name: 'Test School', slug: 'test-school' }
  });

  // Find or create test admin user
  const [adminUser] = await User.findOrCreate({
    where: { username: 'test_admin_erp' },
    defaults: {
      name: 'Test Admin',
      role: 'admin',
      tenant_id: tenant.id,
      password_hash: 'dummy'
    }
  });

  // Find or create test teacher user
  const [teacherUser] = await User.findOrCreate({
    where: { username: 'test_teacher_erp' },
    defaults: {
      name: 'Test Teacher',
      role: 'teacher',
      tenant_id: tenant.id,
      password_hash: 'dummy'
    }
  });

  console.log('🧪 Running access tests...');

  // Test 1: Admin access
  const adminHasAccess = await erpAccessService.hasAccess(adminUser, 'attendance');
  console.log(`Test 1: Admin has access to 'attendance'? Expected: true | Actual: ${adminHasAccess}`);
  if (!adminHasAccess) throw new Error('Test 1 failed');

  // Test 2: Teacher with no record
  const teacherHasNoAccess = await erpAccessService.hasAccess(teacherUser, 'attendance');
  console.log(`Test 2: Teacher with no access record has access to 'attendance'? Expected: false | Actual: ${teacherHasNoAccess}`);
  if (teacherHasNoAccess) throw new Error('Test 2 failed');

  // Fetch the attendance module
  const attendanceModule = await ERPModule.findOne({ where: { module_key: 'attendance' } });
  if (!attendanceModule) throw new Error('Attendance module not seeded!');

  // Test 3: Active access record
  const [activeAccess] = await UserERPAccess.findOrCreate({
    where: {
      tenant_id: tenant.id,
      user_id: teacherUser.id,
      module_id: attendanceModule.id
    },
    defaults: {
      expires_at: null
    }
  });
  const teacherHasActiveAccess = await erpAccessService.hasAccess(teacherUser, 'attendance');
  console.log(`Test 3: Teacher with active access record has access to 'attendance'? Expected: true | Actual: ${teacherHasActiveAccess}`);
  if (!teacherHasActiveAccess) throw new Error('Test 3 failed');

  // Test 4: Expired access record
  // Update access record to be expired (1 hour ago)
  const oneHourAgo = new Date(Date.now() - 3600000);
  await activeAccess.update({ expires_at: oneHourAgo });
  const teacherHasExpiredAccess = await erpAccessService.hasAccess(teacherUser, 'attendance');
  console.log(`Test 4: Teacher with expired access record has access to 'attendance'? Expected: false | Actual: ${teacherHasExpiredAccess}`);
  if (teacherHasExpiredAccess) throw new Error('Test 4 failed');

  // Reset/Delete the access record
  await activeAccess.destroy();

  // Test 5: Middleware logic
  const middleware = requireERPAccess('attendance');
  
  // Test 5a: Access granted to admin
  let nextCalled = false;
  const mockReqAdmin = { user: adminUser };
  const mockRes = {
    status: (code) => {
      console.log(`Res.status called with: ${code}`);
      return mockRes;
    },
    render: (view, data) => {
      console.log(`Res.render called for: ${view} with ${JSON.stringify(data)}`);
      return mockRes;
    },
    json: (data) => {
      console.log(`Res.json called with: ${JSON.stringify(data)}`);
      return mockRes;
    }
  };
  await middleware(mockReqAdmin, mockRes, () => { nextCalled = true; });
  console.log(`Test 5a: Middleware calls next() for admin? Expected: true | Actual: ${nextCalled}`);
  if (!nextCalled) throw new Error('Test 5a failed');

  // Test 5b: Access denied to teacher (no record)
  let nextCalledTeacher = false;
  let renderCalled = false;
  let responseStatus = null;
  const mockResTeacher = {
    status: (code) => {
      responseStatus = code;
      return mockResTeacher;
    },
    render: (view, data) => {
      renderCalled = true;
      return mockResTeacher;
    }
  };
  const mockReqTeacher = { user: teacherUser };
  await middleware(mockReqTeacher, mockResTeacher, () => { nextCalledTeacher = true; });
  console.log(`Test 5b: Middleware denies access to teacher (next not called)? Expected: true | Actual: ${!nextCalledTeacher}`);
  console.log(`Test 5b: Middleware status set to 403? Expected: 403 | Actual: ${responseStatus}`);
  console.log(`Test 5b: Middleware calls render? Expected: true | Actual: ${renderCalled}`);
  if (nextCalledTeacher || responseStatus !== 403 || !renderCalled) throw new Error('Test 5b failed');

  console.log('🎉 All integration tests passed successfully!');
}

run()
  .then(() => sequelize.close())
  .catch(async (err) => {
    console.error('❌ Test failed:', err);
    await sequelize.close();
    process.exit(1);
  });
