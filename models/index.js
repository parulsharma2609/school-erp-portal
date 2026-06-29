const { DataTypes, Op } = require('sequelize');
const sequelize = require('../config/database');

const MasterClass = sequelize.define('MasterClass', {
  name: { type: DataTypes.STRING(100), allowNull: false },
  level_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { 
  tableName: 'master_classes',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const MasterStream = sequelize.define('MasterStream', {
  name: { type: DataTypes.STRING(100), allowNull: false },
  is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { 
  tableName: 'master_streams',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const MasterSubject = sequelize.define('MasterSubject', {
  name: { type: DataTypes.STRING(100), allowNull: false },
  code: { type: DataTypes.STRING(50), allowNull: true },
  is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { 
  tableName: 'master_subjects',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const MasterAssessmentType = sequelize.define('MasterAssessmentType', {
  category_code: { type: DataTypes.STRING(50), allowNull: false, unique: true },
  category_name: { type: DataTypes.STRING(100), allowNull: false },
  display_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  allows_sequence: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, {
  tableName: 'master_assessment_types',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const AssessmentType = sequelize.define('AssessmentType', {
  name: { type: DataTypes.STRING(100), allowNull: false },
  master_assessment_type_id: { type: DataTypes.INTEGER, allowNull: false },
  tenant_id: { type: DataTypes.INTEGER, allowNull: true },
  is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, {
  tableName: 'assessment_types',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const Class = sequelize.define('Class', {
  class_name: {
    type: DataTypes.STRING(50),
    allowNull: false
  },
  master_class_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  master_stream_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  section_name: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  },
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  indexes: [{ name: 'unique_tenant_class', unique: true, fields: ['tenant_id', 'class_name'] }]
});

const User = sequelize.define('User', {
  name: {
    type: DataTypes.STRING(120),
    allowNull: false
  },
  username: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  roll_number: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  password_hash: {
    type: DataTypes.STRING,
    allowNull: false
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  },
  role: {
    type: DataTypes.ENUM('admin', 'student', 'teacher', 'super_admin'),
    allowNull: false,
    defaultValue: 'student'
  },
  class_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true
  },
  apaar_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  admission_no: {
    type: DataTypes.STRING,
    allowNull: true
  },
  admission_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  dob: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  gender: {
    type: DataTypes.STRING,
    allowNull: true
  },
  student_photo_url: {
    type: DataTypes.STRING,
    allowNull: true
  },
  father_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  mother_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  guardian_phone: {
    type: DataTypes.STRING,
    allowNull: true
  },
  blood_group: {
    type: DataTypes.STRING,
    allowNull: true
  },
  emergency_contact: {
    type: DataTypes.STRING,
    allowNull: true
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  indexes: [
    { name: 'unique_tenant_username', unique: true, fields: ['tenant_id', 'username'] },
    { name: 'users_role_idx', fields: ['role'] },
    { fields: ['tenant_id', 'role'] }
  ]
});

const AcademicSession = sequelize.define('AcademicSession', {
  session_name: {
    type: DataTypes.STRING(30),
    allowNull: false
  },
  is_current: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  indexes: [
    { name: 'unique_tenant_session', unique: true, fields: ['tenant_id', 'session_name'] }
  ]
});

const SubjectMaster = sequelize.define('SubjectMaster', {
  subject_name: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  master_subject_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  },
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  indexes: [{ name: 'unique_tenant_subject', unique: true, fields: ['tenant_id', 'subject_name'] }]
});

const StudentClass = sequelize.define('StudentClass', {
  class_name: {
    type: DataTypes.STRING(50),
    allowNull: false
  }
});

const Test = sequelize.define('Test', {
  title: {
    type: DataTypes.STRING(160),
    allowNull: false
  },
  subject: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  type: {
    type: DataTypes.ENUM('online_test', 'class_test', 'learning_quiz'),
    allowNull: false,
    defaultValue: 'online_test'
  },
  subject_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  teacher_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: User,
      key: 'id'
    }
  },
  duration: {
    type: DataTypes.INTEGER,
    allowNull: false,
    validate: { min: 1 }
  },
  class_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: Class,
      key: 'id'
    }
  },
  session_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: AcademicSession,
      key: 'id'
    }
  },
  start_time: {
    type: DataTypes.DATE,
    allowNull: false
  },
  end_time: {
    type: DataTypes.DATE,
    allowNull: false
  },
  max_attempts: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  },
  is_published: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  module_type: {
    type: DataTypes.ENUM('exam', 'learning'),
    allowNull: false,
    defaultValue: 'exam'
  },
  assessment_type_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: AssessmentType,
      key: 'id'
    }
  },
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  indexes: [
    { fields: ['class_id'] },
    { fields: ['session_id'] },
    { fields: ['teacher_id'] },
    { fields: ['type'] }
  ]
});

const Question = sequelize.define('Question', {
  question_type: {
    type: DataTypes.ENUM('mcq', 'true_false', 'fill_blank', 'numerical', 'assertion_reason', 'match_following'),
    allowNull: false,
    defaultValue: 'mcq'
  },
  question: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  option_a: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  option_b: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  option_c: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  option_d: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  image_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  option_a_image_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  option_b_image_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  option_c_image_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  option_d_image_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  correct_answer: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  explanation: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  numerical_tolerance: {
    type: DataTypes.FLOAT,
    allowNull: true
  },
  numerical_unit: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  assertion_text: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  reason_text: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  match_left_json: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  match_right_json: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  subject_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  teacher_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  indexes: [{ fields: ['tenant_id', 'subject_id'] }]
});

const TestQuestion = sequelize.define('TestQuestion', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    allowNull: false
  },
  test_id: { type: DataTypes.INTEGER, allowNull: false },
  question_id: { type: DataTypes.INTEGER, allowNull: false },
  sort_order: { type: DataTypes.INTEGER, defaultValue: 0 },
  marks: { type: DataTypes.INTEGER, defaultValue: 1 }
}, {
  tableName: 'test_questions',
  timestamps: false
});

const Result = sequelize.define('Result', {
  score: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  total_questions: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  answers_json: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    get() {
      const raw = this.getDataValue('answers_json');
      return raw ? JSON.parse(raw) : {};
    },
    set(value) {
      this.setDataValue('answers_json', JSON.stringify(value || {}));
    }
  },
  question_order_json: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    get() {
      const raw = this.getDataValue('question_order_json');
      return raw ? JSON.parse(raw) : [];
    },
    set(value) {
      this.setDataValue('question_order_json', JSON.stringify(value || []));
    }
  },
  status: {
    type: DataTypes.ENUM('in_progress', 'submitted', 'expired'),
    allowNull: false,
    defaultValue: 'in_progress'
  },
  start_time: {
    type: DataTypes.DATE,
    allowNull: true
  },
  end_time: {
    type: DataTypes.DATE,
    allowNull: true
  },
  warnings: {
    type: DataTypes.STRING(100),
    allowNull: false,
    defaultValue: '0'
  },
  attempt_number: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  },
  historical_roll_number: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  historical_class_name: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  historical_session_name: {
    type: DataTypes.STRING(30),
    allowNull: true
  },
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  indexes: [
    { fields: ['tenant_id', 'test_id'] },
    { fields: ['tenant_id', 'status'] },
    { fields: ['user_id', 'test_id'] },
    { fields: ['status'] },
    { fields: ['historical_session_name'] },
    { fields: ['tenant_id', 'historical_session_name'] }
  ]
});

const TestClass = sequelize.define('TestClass', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    allowNull: false
  },
  test_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'tests', key: 'id' } },
  class_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'classes', key: 'id' } }
}, {
  tableName: 'test_classes',
  timestamps: false
});

const LearningChapterClass = sequelize.define('LearningChapterClass', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    allowNull: false
  },
  chapter_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'learning_chapters', key: 'id' } },
  class_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'classes', key: 'id' } }
}, {
  tableName: 'learning_chapter_classes',
  timestamps: false
});

const Session = sequelize.define('Session', {
  token: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  }
}, {
  indexes: [
    { fields: ['user_id', 'is_active'] },
    { fields: ['token'] }
  ]
});

// Multi-Tenant Models
const Tenant = sequelize.define('Tenant', {
  name: { type: DataTypes.STRING(100), allowNull: false },
  slug: { type: DataTypes.STRING(100), allowNull: true }
}, { 
  tableName: 'tenants',
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const Plan = sequelize.define('Plan', {
  name: { type: DataTypes.STRING(50), allowNull: false },
  yearly_price: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  student_limit: { type: DataTypes.INTEGER, defaultValue: 0 },
  teacher_limit: { type: DataTypes.INTEGER, defaultValue: 0 },
  admin_limit: { type: DataTypes.INTEGER, defaultValue: 1 },
  storage_limit_gb: { type: DataTypes.INTEGER, defaultValue: 0 },
  is_public: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  is_featured: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }
}, { 
  tableName: 'plans',
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const TenantSetting = sequelize.define('TenantSetting', {
  tenant_id: { type: DataTypes.INTEGER, allowNull: false },
  school_name: { type: DataTypes.STRING, allowNull: true },
  logo_url: { type: DataTypes.TEXT, allowNull: true },
  school_short_name: { type: DataTypes.STRING(150), allowNull: true },
  report_card_logo_url: { type: DataTypes.TEXT, allowNull: true },
  favicon_url: { type: DataTypes.TEXT, allowNull: true },
  school_stamp_url: { type: DataTypes.TEXT, allowNull: true },
  board_name: { type: DataTypes.STRING(120), allowNull: true },
  affiliation_no: { type: DataTypes.STRING(100), allowNull: true },
  school_code: { type: DataTypes.STRING(100), allowNull: true },
  udise_code: { type: DataTypes.STRING(100), allowNull: true },
  primary_color: { type: DataTypes.STRING, allowNull: true },
  secondary_color: { type: DataTypes.STRING, allowNull: true },
  contact_email: { type: DataTypes.STRING, allowNull: true },
  contact_phone: { type: DataTypes.STRING, allowNull: true },
  school_office_phone: { type: DataTypes.STRING(30), allowNull: true },
  school_website_url: { type: DataTypes.TEXT, allowNull: true },
  school_address: { type: DataTypes.TEXT, allowNull: true },
  city: { type: DataTypes.STRING(100), allowNull: true },
  state: { type: DataTypes.STRING(100), allowNull: true },
  country: { type: DataTypes.STRING(100), allowNull: true },
  pincode: { type: DataTypes.STRING(20), allowNull: true },
  principal_name: { type: DataTypes.STRING(150), allowNull: true },
  principal_email: { type: DataTypes.STRING, allowNull: true },
  principal_phone: { type: DataTypes.STRING(30), allowNull: true },
  principal_signature_url: { type: DataTypes.TEXT, allowNull: true },
  school_motto: { type: DataTypes.TEXT, allowNull: true },
  established_year: { type: DataTypes.INTEGER, allowNull: true },
  timezone: { type: DataTypes.STRING(100), allowNull: true },
  report_card_defaults: { type: DataTypes.JSON, allowNull: true }
}, { 
  tableName: 'tenant_settings',
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const TenantSubscription = sequelize.define('TenantSubscription', {
  tenant_id: { type: DataTypes.INTEGER, allowNull: false },
  plan_id: { type: DataTypes.INTEGER, allowNull: false },
  status: { type: DataTypes.STRING(20), defaultValue: 'ACTIVE' },
  starts_at: { type: DataTypes.DATE, allowNull: true },
  expires_at: { type: DataTypes.DATE, allowNull: true }
}, { 
  tableName: 'tenant_subscriptions',
  createdAt: 'created_at',
  updatedAt: false
});

const SubscriptionPayment = sequelize.define('SubscriptionPayment', {
  tenant_id: { type: DataTypes.INTEGER, allowNull: false },
  subscription_id: { type: DataTypes.INTEGER, allowNull: true },
  plan_id: { type: DataTypes.INTEGER, allowNull: true },
  plan_name_snapshot: { type: DataTypes.STRING, allowNull: false },
  plan_price_snapshot: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  amount_paid: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  discount_amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0.00 },
  payment_type: { 
    type: DataTypes.ENUM('NEW', 'RENEWAL', 'UPGRADE', 'DOWNGRADE', 'MANUAL'), 
    allowNull: false, 
    defaultValue: 'MANUAL' 
  },
  payment_date: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  notes: { type: DataTypes.TEXT, allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: true }
}, { 
  tableName: 'subscription_payments',
  createdAt: 'created_at',
  updatedAt: false // Ledger records are immutable
});

// Learning Module Models
const LearningChapter = sequelize.define('LearningChapter', {
  class_id: DataTypes.INTEGER,
  subject_id: DataTypes.INTEGER,
  title: DataTypes.STRING,
  description: DataTypes.TEXT,
  sequence_order: DataTypes.INTEGER,
  unlock_type: {
    type: DataTypes.ENUM('free', 'sequential', 'manual'),
    defaultValue: 'free'
  },
  created_by: DataTypes.INTEGER,
  updated_by: DataTypes.INTEGER,
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  deleted_at: DataTypes.DATE
}, {
  tableName: 'learning_chapters',
  paranoid: true, // Enables soft deletes
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  deletedAt: 'deleted_at'
});

const LearningMaterial = sequelize.define('LearningMaterial', {
  chapter_id: DataTypes.INTEGER,
  material_type: {
    type: DataTypes.ENUM('pdf', 'notes', 'youtube', 'drive_video', 'embed')
  },
  title: DataTypes.STRING,
  content_data: DataTypes.JSON,
  sequence_order: DataTypes.INTEGER,
  created_by: DataTypes.INTEGER,
  updated_by: DataTypes.INTEGER,
  tenant_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  deleted_at: DataTypes.DATE
}, {
  tableName: 'learning_materials',
  paranoid: true, // Enables soft deletes
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  deletedAt: 'deleted_at'
});

const LearningQuizMapping = sequelize.define('LearningQuizMapping', {
  chapter_id: DataTypes.INTEGER,
  test_id: DataTypes.INTEGER,
  passing_marks: DataTypes.INTEGER,
  allow_retry: DataTypes.BOOLEAN,
  unlock_next: DataTypes.BOOLEAN,
  created_by: DataTypes.INTEGER,
  updated_by: DataTypes.INTEGER
}, {
  tableName: 'learning_quiz_mappings',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

const LearningProgress = sequelize.define('LearningProgress', {
  user_id: DataTypes.INTEGER,
  chapter_id: DataTypes.INTEGER,
  status: {
    type: DataTypes.ENUM('not_started', 'in_progress', 'completed'),
    defaultValue: 'not_started'
  },
  completion_percentage: DataTypes.DECIMAL(5, 2),
  time_spent_seconds: DataTypes.INTEGER,
  last_material_id: DataTypes.INTEGER,
  started_at: DataTypes.DATE,
  completed_at: DataTypes.DATE,
  last_accessed_at: DataTypes.DATE
}, {
  tableName: 'learning_progress',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [{ unique: true, fields: ['user_id', 'chapter_id'] }]
});

const LearningMaterialProgress = sequelize.define('LearningMaterialProgress', {
  student_id: DataTypes.INTEGER,
  material_id: DataTypes.INTEGER,
  completed_at: DataTypes.DATE
}, {
  tableName: 'learning_material_progress',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [{ unique: true, fields: ['student_id', 'material_id'] }]
});

const AuditLog = sequelize.define('AuditLog', {
  tenant_id: { type: DataTypes.INTEGER, allowNull: true },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  user_role: { type: DataTypes.STRING, allowNull: true },
  action: { type: DataTypes.STRING, allowNull: false },
  entity_type: { type: DataTypes.STRING, allowNull: true },
  entity_id: { type: DataTypes.STRING, allowNull: true },
  details_json: { type: DataTypes.TEXT, allowNull: true },
  ip_address: { type: DataTypes.STRING, allowNull: true }
}, {
  tableName: 'audit_logs',
  createdAt: 'created_at',
  updatedAt: false,
  indexes: [
    { fields: ['tenant_id'] },
    { fields: ['user_id'] },
    { fields: ['action'] },
    { fields: ['created_at'] }
  ]
});

const DemoRequest = require('./DemoRequest')(sequelize, DataTypes);
const LandingPageSchool = require('./LandingPageSchool')(sequelize, DataTypes);

const ReportCardTerm = require('./reportCardTerm')(sequelize, DataTypes);
const ReportCardAssessmentMapping = require('./reportCardAssessmentMapping')(sequelize, DataTypes);
const ReportCardTermCategory = require('./reportCardTermCategory')(sequelize, DataTypes);

const AttendanceRegister = require('./AttendanceRegister')(sequelize, DataTypes);
const AttendanceEntry = require('./AttendanceEntry')(sequelize, DataTypes);
const AttendanceSummary = require('./AttendanceSummary')(sequelize, DataTypes);

const ERPModule = require('./ERPModule')(sequelize, DataTypes);
const UserERPAccess = require('./UserERPAccess')(sequelize, DataTypes);

const CertificateSettings = require('./CertificateSettings')(sequelize, DataTypes);
const CertificateIssues = require('./CertificateIssues')(sequelize, DataTypes);
const CertificateSequences = require('./CertificateSequences')(sequelize, DataTypes);

const LandingPageAsset = sequelize.define('LandingPageAsset', {
  asset_key: { type: DataTypes.STRING(50), allowNull: false, unique: true },
  asset_name: { type: DataTypes.STRING(100), allowNull: false },
  file_path: { type: DataTypes.STRING(255), allowNull: false },
  asset_type: { type: DataTypes.STRING(50) },
  mime_type: { type: DataTypes.STRING(100) },
  original_filename: { type: DataTypes.STRING(255) },
  file_size: { type: DataTypes.INTEGER },
  uploaded_by: { type: DataTypes.INTEGER }
}, {
  tableName: 'landing_page_assets',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
});

// --- SCOPES ---
Test.addScope('examOnly', {
  where: { type: { [Op.in]: ['online_test', 'class_test'] } }
});

Test.addScope('learningOnly', {
  where: { type: 'learning_quiz' }
});

Result.addScope('examOnly', {
  include: [{
    model: Test,
    where: { type: { [Op.in]: ['online_test', 'class_test'] } },
    required: true
  }]
});

// --- ASSOCIATIONS ---

User.belongsTo(Tenant, { foreignKey: 'tenant_id' });
Tenant.hasMany(User, { foreignKey: 'tenant_id' });

TenantSetting.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(TenantSetting, { foreignKey: 'tenant_id' });

TenantSubscription.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(TenantSubscription, { foreignKey: 'tenant_id' });

TenantSubscription.belongsTo(Plan, { foreignKey: 'plan_id', onDelete: 'RESTRICT' });
Plan.hasMany(TenantSubscription, { foreignKey: 'plan_id' });

SubscriptionPayment.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(SubscriptionPayment, { foreignKey: 'tenant_id' });

SubscriptionPayment.belongsTo(TenantSubscription, { foreignKey: 'subscription_id', onDelete: 'SET NULL' });
TenantSubscription.hasMany(SubscriptionPayment, { foreignKey: 'subscription_id' });

SubscriptionPayment.belongsTo(Plan, { foreignKey: 'plan_id', onDelete: 'SET NULL' });
Plan.hasMany(SubscriptionPayment, { foreignKey: 'plan_id' });

SubscriptionPayment.belongsTo(User, { as: 'Creator', foreignKey: 'created_by', onDelete: 'SET NULL' });
User.hasMany(SubscriptionPayment, { as: 'PaymentsRecorded', foreignKey: 'created_by' });

MasterClass.hasMany(Class, { foreignKey: 'master_class_id' });
Class.belongsTo(MasterClass, { foreignKey: 'master_class_id' });

MasterStream.hasMany(Class, { foreignKey: 'master_stream_id' });
Class.belongsTo(MasterStream, { foreignKey: 'master_stream_id' });

MasterSubject.hasMany(SubjectMaster, { foreignKey: 'master_subject_id' });
SubjectMaster.belongsTo(MasterSubject, { foreignKey: 'master_subject_id' });

User.hasMany(StudentClass, { foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });
StudentClass.belongsTo(User, { foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });

User.belongsTo(Class, { foreignKey: 'class_id', onDelete: 'SET NULL' });
Class.hasMany(User, { foreignKey: 'class_id', onDelete: 'CASCADE' });

AcademicSession.hasMany(StudentClass, { foreignKey: { name: 'session_id', allowNull: false }, onDelete: 'CASCADE' });
StudentClass.belongsTo(AcademicSession, { foreignKey: { name: 'session_id', allowNull: false }, onDelete: 'CASCADE' });

AcademicSession.hasMany(Test, { foreignKey: { name: 'session_id', allowNull: false }, onDelete: 'CASCADE' });
Test.belongsTo(AcademicSession, { foreignKey: { name: 'session_id', allowNull: false }, onDelete: 'CASCADE' });

Test.belongsTo(Class, { foreignKey: 'class_id', onDelete: 'CASCADE' });
Class.hasMany(Test, { foreignKey: 'class_id', onDelete: 'CASCADE' });

Test.belongsToMany(Class, { through: TestClass, foreignKey: 'test_id', otherKey: 'class_id' });
Class.belongsToMany(Test, { through: TestClass, foreignKey: 'class_id', otherKey: 'test_id' });

Test.hasMany(TestClass, { foreignKey: 'test_id', onDelete: 'CASCADE' });
TestClass.belongsTo(Test, { foreignKey: 'test_id', onDelete: 'CASCADE' });
Class.hasMany(TestClass, { foreignKey: 'class_id', onDelete: 'CASCADE' });
TestClass.belongsTo(Class, { foreignKey: 'class_id', onDelete: 'CASCADE' });

User.hasMany(Test, { foreignKey: 'teacher_id', onDelete: 'SET NULL' });
Test.belongsTo(User, { as: 'Teacher', foreignKey: 'teacher_id', onDelete: 'SET NULL' });

Test.hasMany(TestQuestion, { foreignKey: 'test_id', onDelete: 'CASCADE' });
TestQuestion.belongsTo(Test, { foreignKey: 'test_id', onDelete: 'CASCADE' });

Question.hasMany(TestQuestion, { foreignKey: 'question_id', onDelete: 'CASCADE' });
TestQuestion.belongsTo(Question, { foreignKey: 'question_id', onDelete: 'CASCADE' });

SubjectMaster.hasMany(Question, { foreignKey: 'subject_id', onDelete: 'SET NULL' });
Question.belongsTo(SubjectMaster, { foreignKey: 'subject_id', onDelete: 'SET NULL' });

MasterAssessmentType.hasMany(AssessmentType, { foreignKey: 'master_assessment_type_id' });
AssessmentType.belongsTo(MasterAssessmentType, { foreignKey: 'master_assessment_type_id' });

Tenant.hasMany(AssessmentType, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
AssessmentType.belongsTo(Tenant, { foreignKey: 'tenant_id' });

AssessmentType.hasMany(Test, { foreignKey: 'assessment_type_id' });
Test.belongsTo(AssessmentType, { foreignKey: 'assessment_type_id' });

User.hasMany(Question, { foreignKey: 'teacher_id', onDelete: 'SET NULL' });
Question.belongsTo(User, { as: 'Teacher', foreignKey: 'teacher_id', onDelete: 'SET NULL' });

User.hasMany(Result, { foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });
Result.belongsTo(User, { foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });

Test.hasMany(Result, { foreignKey: { name: 'test_id', allowNull: false }, onDelete: 'CASCADE' });
Result.belongsTo(Test, { foreignKey: { name: 'test_id', allowNull: false }, onDelete: 'CASCADE' });

User.hasMany(Session, { foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });
Session.belongsTo(User, { foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });

SubjectMaster.hasMany(Test, { foreignKey: 'subject_id', onDelete: 'SET NULL' });
Test.belongsTo(SubjectMaster, { foreignKey: 'subject_id', onDelete: 'SET NULL' });

// Learning Module Associations
LearningChapter.belongsTo(Class, { foreignKey: 'class_id' });
Class.hasMany(LearningChapter, { foreignKey: 'class_id' });

LearningChapter.belongsToMany(Class, { through: LearningChapterClass, foreignKey: 'chapter_id', otherKey: 'class_id' });
Class.belongsToMany(LearningChapter, { through: LearningChapterClass, foreignKey: 'class_id', otherKey: 'chapter_id' });

LearningChapter.hasMany(LearningChapterClass, { foreignKey: 'chapter_id', onDelete: 'CASCADE' });
LearningChapterClass.belongsTo(LearningChapter, { foreignKey: 'chapter_id', onDelete: 'CASCADE' });
Class.hasMany(LearningChapterClass, { foreignKey: 'class_id', onDelete: 'CASCADE' });
LearningChapterClass.belongsTo(Class, { foreignKey: 'class_id', onDelete: 'CASCADE' });

LearningChapter.belongsTo(SubjectMaster, { foreignKey: 'subject_id' });
SubjectMaster.hasMany(LearningChapter, { foreignKey: 'subject_id' });
LearningChapter.belongsTo(User, { as: 'Creator', foreignKey: 'created_by' });
LearningChapter.belongsTo(User, { as: 'Updater', foreignKey: 'updated_by' });

LearningChapter.hasMany(LearningMaterial, { foreignKey: 'chapter_id' });
LearningMaterial.belongsTo(LearningChapter, { foreignKey: 'chapter_id' });
LearningChapter.hasMany(LearningQuizMapping, { foreignKey: 'chapter_id' });
LearningQuizMapping.belongsTo(LearningChapter, { foreignKey: 'chapter_id' });
LearningQuizMapping.belongsTo(Test, { foreignKey: 'test_id' });
Test.hasMany(LearningQuizMapping, { foreignKey: 'test_id' });

LearningChapter.hasMany(LearningProgress, { foreignKey: 'chapter_id' });
LearningProgress.belongsTo(LearningChapter, { foreignKey: 'chapter_id' });
User.hasMany(LearningProgress, { foreignKey: 'user_id' });
LearningProgress.belongsTo(User, { foreignKey: 'user_id' });
LearningProgress.belongsTo(LearningMaterial, { as: 'LastMaterial', foreignKey: 'last_material_id' });

LearningMaterialProgress.belongsTo(User, { as: 'Student', foreignKey: 'student_id' });
User.hasMany(LearningMaterialProgress, { foreignKey: 'student_id' });
LearningMaterialProgress.belongsTo(LearningMaterial, { foreignKey: 'material_id' });
LearningMaterial.hasMany(LearningMaterialProgress, { foreignKey: 'material_id' });

AcademicSession.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(AcademicSession, { foreignKey: 'tenant_id' });

Class.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(Class, { foreignKey: 'tenant_id' });

SubjectMaster.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(SubjectMaster, { foreignKey: 'tenant_id' });

Test.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(Test, { foreignKey: 'tenant_id' });

Question.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(Question, { foreignKey: 'tenant_id' });

LearningChapter.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(LearningChapter, { foreignKey: 'tenant_id' });

LearningMaterial.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(LearningMaterial, { foreignKey: 'tenant_id' });

AuditLog.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(AuditLog, { foreignKey: 'tenant_id' });

ReportCardTermCategory.belongsTo(ReportCardTerm, { foreignKey: 'term_id', onDelete: 'CASCADE' });
ReportCardTerm.hasMany(ReportCardTermCategory, { foreignKey: 'term_id', onDelete: 'CASCADE' });

ReportCardTermCategory.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(ReportCardTermCategory, { foreignKey: 'tenant_id' });

ReportCardAssessmentMapping.belongsTo(ReportCardTermCategory, { foreignKey: 'term_category_id', onDelete: 'CASCADE' });
ReportCardTermCategory.hasMany(ReportCardAssessmentMapping, { foreignKey: 'term_category_id', onDelete: 'CASCADE' });

ReportCardAssessmentMapping.belongsTo(ReportCardTerm, { foreignKey: 'term_id', onDelete: 'CASCADE' });
ReportCardTerm.hasMany(ReportCardAssessmentMapping, { foreignKey: 'term_id', onDelete: 'CASCADE' });

ReportCardAssessmentMapping.belongsTo(AssessmentType, { foreignKey: 'assessment_type_id' });
AssessmentType.hasMany(ReportCardAssessmentMapping, { foreignKey: 'assessment_type_id' });

ReportCardTerm.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(ReportCardTerm, { foreignKey: 'tenant_id' });

ReportCardAssessmentMapping.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(ReportCardAssessmentMapping, { foreignKey: 'tenant_id' });

// Attendance Module Associations
AttendanceRegister.hasMany(AttendanceEntry, { foreignKey: 'register_id', onDelete: 'CASCADE' });
AttendanceEntry.belongsTo(AttendanceRegister, { foreignKey: 'register_id', onDelete: 'CASCADE' });

AttendanceRegister.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(AttendanceRegister, { foreignKey: 'tenant_id' });

AttendanceRegister.belongsTo(Class, { foreignKey: 'class_id', onDelete: 'CASCADE' });
Class.hasMany(AttendanceRegister, { foreignKey: 'class_id' });

AttendanceRegister.belongsTo(AcademicSession, { foreignKey: 'session_id', onDelete: 'CASCADE' });
AcademicSession.hasMany(AttendanceRegister, { foreignKey: 'session_id' });

AttendanceRegister.belongsTo(User, { as: 'Creator', foreignKey: 'created_by' });
AttendanceRegister.belongsTo(User, { as: 'Updater', foreignKey: 'updated_by' });

AttendanceEntry.belongsTo(User, { as: 'Student', foreignKey: 'student_id', onDelete: 'CASCADE' });
User.hasMany(AttendanceEntry, { foreignKey: 'student_id' });

AttendanceEntry.belongsTo(User, { as: 'Marker', foreignKey: 'marked_by' });

AttendanceSummary.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(AttendanceSummary, { foreignKey: 'tenant_id' });

AttendanceSummary.belongsTo(AcademicSession, { foreignKey: 'session_id', onDelete: 'CASCADE' });
AcademicSession.hasMany(AttendanceSummary, { foreignKey: 'session_id' });

AttendanceSummary.belongsTo(Class, { foreignKey: 'class_id', onDelete: 'CASCADE' });
Class.hasMany(AttendanceSummary, { foreignKey: 'class_id' });

AttendanceSummary.belongsTo(User, { as: 'Student', foreignKey: 'student_id', onDelete: 'CASCADE' });
User.hasMany(AttendanceSummary, { foreignKey: 'student_id' });

AttendanceSummary.belongsTo(User, { as: 'CreatedBy', foreignKey: 'created_by' });
AttendanceSummary.belongsTo(User, { as: 'UpdatedBy', foreignKey: 'updated_by' });

// ERP Module Associations
ERPModule.hasMany(UserERPAccess, { foreignKey: 'module_id', onDelete: 'CASCADE' });
UserERPAccess.belongsTo(ERPModule, { foreignKey: 'module_id', onDelete: 'CASCADE' });

User.hasMany(UserERPAccess, { foreignKey: 'user_id', onDelete: 'CASCADE' });
UserERPAccess.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });

UserERPAccess.belongsTo(User, { as: 'Granter', foreignKey: 'granted_by', onDelete: 'SET NULL' });

Tenant.hasMany(UserERPAccess, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
UserERPAccess.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });

// Certificate Module Associations
CertificateSettings.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasOne(CertificateSettings, { foreignKey: 'tenant_id' });

CertificateIssues.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(CertificateIssues, { foreignKey: 'tenant_id' });

CertificateIssues.belongsTo(User, { as: 'Student', foreignKey: 'student_id', onDelete: 'SET NULL' });
User.hasMany(CertificateIssues, { as: 'StudentCertificates', foreignKey: 'student_id' });

CertificateIssues.belongsTo(User, { as: 'Teacher', foreignKey: 'teacher_id', onDelete: 'SET NULL' });
User.hasMany(CertificateIssues, { as: 'TeacherCertificates', foreignKey: 'teacher_id' });

CertificateIssues.belongsTo(User, { as: 'Creator', foreignKey: 'created_by', onDelete: 'RESTRICT' });
CertificateIssues.belongsTo(User, { as: 'Issuer', foreignKey: 'issued_by', onDelete: 'RESTRICT' });

CertificateIssues.belongsTo(AcademicSession, { foreignKey: 'session_id', onDelete: 'CASCADE' });
AcademicSession.hasMany(CertificateIssues, { foreignKey: 'session_id' });

CertificateSequences.belongsTo(Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
Tenant.hasMany(CertificateSequences, { foreignKey: 'tenant_id' });

CertificateSequences.belongsTo(AcademicSession, { foreignKey: 'session_id', onDelete: 'CASCADE' });
AcademicSession.hasMany(CertificateSequences, { foreignKey: 'session_id' });

module.exports = {
  sequelize,
  MasterClass,
  MasterStream,
  MasterSubject,
  MasterAssessmentType,
  AssessmentType,
  User,
  AcademicSession,
  StudentClass,
  Class,
  SubjectMaster,
  Test,
  Question,
  TestQuestion,
  Result,
  Session,
  LearningChapter,
  LearningMaterial,
  LearningQuizMapping,
  LearningProgress,
  LearningMaterialProgress,
  TestClass,
  LearningChapterClass,
  Tenant,
  Plan,
  TenantSetting,
  TenantSubscription,
  SubscriptionPayment,
  AuditLog,
  DemoRequest,
  LandingPageAsset,
  LandingPageSchool,
  ReportCardTerm,
  ReportCardAssessmentMapping,
  ReportCardTermCategory,
  AttendanceRegister,
  AttendanceEntry,
  AttendanceSummary,
  ERPModule,
  UserERPAccess,
  CertificateSettings,
  CertificateIssues,
  CertificateSequences
};
