console.log('🔥 SERVER STARTING - AcademyOS Exam Tracker');
console.log('Node version:', process.version);
console.log('Environment:', process.env.NODE_ENV || 'development');

process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err && err.stack ? err.stack : err);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('UNHANDLED REJECTION:', reason);
});

require('dotenv').config({ quiet: true });

// Validate essential ENV variables before starting
const requiredEnvs = ['JWT_SECRET'];
const missingEnvs = requiredEnvs.filter(env => !process.env[env]);
if (missingEnvs.length > 0) {
  console.error(`\n❌ FATAL ERROR: Missing required environment variables: ${missingEnvs.join(', ')}`);
  process.exit(1);
}

const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const morgan = require('morgan');
const fs = require('fs');
const multer = require('multer');
const sharp = require('sharp');
const { QueryTypes, Op } = require('sequelize');
const { sequelize } = require('./models');
const superAdminRoutes = require('./routes/superAdminRoutes');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const studentRoutes = require('./routes/studentRoutes');
const learningTeacherRoutes = require('./routes/learningTeacherRoutes');
const studentLearningRoutes = require('./routes/studentLearningRoutes');
const studentController = require('./controllers/studentController');
const teacherController = require('./controllers/teacherController');
const adminController = require('./controllers/adminController');
const superAdminController = require('./controllers/superAdminController');
const reportCardController = require('./controllers/reportCardController');
const { sanitizeRequest } = require('./middleware/sanitize');
const { requireAuth, requireSetup } = require('./middleware/auth');
const logger = require('./utils/logger');
const { isConnectionError, printDatabaseHelp } = require('./utils/db-error');
const { getSubscriptionLifecycle } = require('./utils/subscriptionLifecycle');
const { bootstrapInitialData } = require('./services/bootstrap');
const { setTenantSettingsCache, getTenantSettingsCacheEntry } = require('./utils/tenantSettingsCache');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Custom Rate Limiter to prevent brute-force attacks safely
const loginAttempts = new Map();

// Prevent memory leak by safely pruning expired IP records
setInterval(() => {
  const now = Date.now();
  for (const [ip, attempt] of loginAttempts.entries()) {
    if (now > attempt.resetTime) {
      loginAttempts.delete(ip);
    }
  }
}, 15 * 60 * 1000);

function loginRateLimiter(req, res, next) {
  const ip = req.ip || req.connection?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000; // 15 minutes
  const maxAttempts = 5;

  if (!loginAttempts.has(ip)) {
    loginAttempts.set(ip, { count: 1, resetTime: now + windowMs });
    return next();
  }

  const attempt = loginAttempts.get(ip);
  if (now > attempt.resetTime) {
    attempt.count = 1;
    attempt.resetTime = now + windowMs;
    return next();
  }

  attempt.count++;
  if (attempt.count > maxAttempts) {
    logger.warn('Rate limit exceeded for IP', { ip });
    return res.status(429).send('Too many login attempts from this IP. Please try again after 15 minutes.');
  }
  next();
}

// Custom Rate Limiter for Demo Requests to prevent spam
const demoAttempts = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [ip, attempt] of demoAttempts.entries()) {
    if (now > attempt.resetTime) {
      demoAttempts.delete(ip);
    }
  }
}, 10 * 60 * 1000); // 10 minutes

function demoRateLimiter(req, res, next) {
  if (demoAttempts.size > 50000) {
    logger.warn('Demo rate limiter cache exceeded safety limit, clearing cache');
    demoAttempts.clear();
  }

  const ip = req.ip || req.connection?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const maxAttempts = 5;

  const attempt = demoAttempts.get(ip) || { count: 0, resetTime: now + windowMs };
  if (now > attempt.resetTime) { attempt.count = 0; attempt.resetTime = now + windowMs; }
  
  attempt.count++;
  demoAttempts.set(ip, attempt);

  if (attempt.count > maxAttempts) {
    logger.warn('Rate limit exceeded for demo request IP', { ip });
    return res.status(429).json({ success: false, message: 'Too many requests. Please try again later.' });
  }
  next();
}

app.use(helmet({ 
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://www.googletagmanager.com"], // Required for your EJS inline scripts
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:", "https://www.googletagmanager.com", "https://*.google-analytics.com"],
      connectSrc: ["'self'", "https://www.googletagmanager.com", "https://*.google-analytics.com", "https://*.analytics.google.com"],
      frameSrc: ["'self'", "https://www.youtube.com", "https://drive.google.com"]
    }
  }, 
  frameguard: { action: 'sameorigin' }, 
  hidePoweredBy: true, 
  xssFilter: true, 
  noSniff: true, 
  referrerPolicy: { policy: 'same-origin' } 
}));
app.use(morgan('combined', {
  stream: {
    write: (message) => logger.info('HTTP request', { accessLog: message.trim() })
  }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
app.use(sanitizeRequest);
app.use(express.static(path.join(__dirname, 'public')));

// Serve public landing page assets safely
const publicLandingDir = path.join(__dirname, '..', 'uploads', 'public', 'landing-page');
if (!fs.existsSync(publicLandingDir)) fs.mkdirSync(publicLandingDir, { recursive: true });
app.use('/uploads/public/landing-page', express.static(publicLandingDir));

// Serve public trusted schools assets safely
const publicSchoolsDir = path.join(__dirname, '..', 'uploads', 'public', 'trusted-schools');
if (!fs.existsSync(publicSchoolsDir)) fs.mkdirSync(publicSchoolsDir, { recursive: true });
app.use('/uploads/public/trusted-schools', express.static(publicSchoolsDir));

function resolveProjectPath(value, fallback) {
  if (!value) return fallback;
  return path.isAbsolute(value) ? value : path.join(__dirname, value);
}

// Secure file serving for tenant uploads
app.use('/uploads/tenants', requireAuth, (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const match = req.path.match(/^\/(\d+)\/(.+)$/);
  if (!match) {
    return res.status(400).send('Invalid path');
  }

  const requestedTenantId = parseInt(match[1], 10);

  if (req.user.role !== 'super_admin' && req.user.tenant_id !== requestedTenantId) {
    logger.warn('Authorization Failure: Cross-Tenant File Access Attempt', { req, requestedTenantId });
    return res.status(403).send('Forbidden: Unauthorized access to tenant files');
  }

  const filePath = path.join(__dirname, '..', 'uploads', 'tenants', String(requestedTenantId), match[2]);
  const normalizedBase = path.normalize(path.join(__dirname, '..', 'uploads', 'tenants', String(requestedTenantId)));
  const normalizedPath = path.normalize(filePath);

  if (!normalizedPath.startsWith(normalizedBase)) {
    return res.status(403).send('Forbidden: Invalid path');
  }

  res.sendFile(normalizedPath, (err) => {
    if (err && err.code !== 'ECONNABORTED' && !res.headersSent) {
      res.status(404).send('File not found');
    }
  });
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // Increased to 20MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only images are allowed'));
  }
});

const landingAssetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB for landing page assets (includes video)
  fileFilter: (req, file, cb) => {
    cb(null, true); // Actual file type validation is handled inside superAdminController
  }
});

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.originalname.toLowerCase().endsWith('.csv') || file.mimetype === 'text/csv' || file.mimetype === 'application/csv' || file.mimetype === 'application/vnd.ms-excel') {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files are allowed'));
    }
  }
});

const pdfStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!req.user || !req.user.tenant_id) return cb(new Error('Unauthorized'));
    const tempDir = path.join(__dirname, '..', 'uploads', 'tenants', String(req.user.tenant_id), 'learning', 'temp');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
    cb(null, tempDir);
  },
  filename: (req, file, cb) => {
    const sanitizedName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    const finalName = sanitizedName.toLowerCase().endsWith('.pdf') ? sanitizedName : `${sanitizedName}.pdf`;
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}-${finalName}`);
  }
});

const uploadPdf = multer({
  storage: pdfStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Only PDFs are allowed'));
  }
});

const jwt = require('jsonwebtoken');
const { TenantSetting, Tenant, TenantSubscription, Plan, User } = require('./models');

// In-memory cache to prevent DB queries on every request for tenant branding
app.locals.tenantSettingsCache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

app.use(async (req, res, next) => {
  res.locals.currentUser = null;
  res.locals.path = req.path;
  res.locals.tenantSettings = null;
  res.locals.tenantName = 'AcademyOS';

  // Safely extract token to identify the tenant without modifying route-specific auth logic
  const token = (req.cookies && (req.cookies.jk_exam_token || req.cookies.token || req.cookies.jwt || req.cookies.auth_token)) || 
                (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : null);
  
  if (token && process.env.JWT_SECRET) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      
      let tenantId = decoded.tenant_id;
      if (!tenantId && decoded.id) {
        const userCheck = await User.findOne({
          where: { id: decoded.id },
          attributes: ['tenant_id']
        });
        if (userCheck) {
          tenantId = userCheck.tenant_id;
        }
      }

      res.locals.userRole = decoded.role;
      if (decoded.role === 'super_admin') res.locals.dashboardUrl = '/super-admin/dashboard';
      else if (decoded.role === 'admin') res.locals.dashboardUrl = '/admin/dashboard';
      else if (decoded.role === 'teacher') res.locals.dashboardUrl = '/teacher/dashboard';
      else res.locals.dashboardUrl = '/student/dashboard';

      if (tenantId) {
        const now = Date.now();
        
        const cached = getTenantSettingsCacheEntry(req.app, tenantId);
        if (cached && cached.expiresAt > now) {
          res.locals.tenantSettings = cached.settings;
          res.locals.tenantName = cached.name;
        } else {
          const tenantInfo = await Tenant.findOne({ 
            where: { id: tenantId },
            include: [
              { model: TenantSetting },
              { model: TenantSubscription, include: [Plan] }
            ]
          });
          
          let settingsData = null;
          let tName = 'AcademyOS';
          if (tenantInfo) {
            tName = tenantInfo.name || 'AcademyOS';

            settingsData = (tenantInfo.TenantSettings && tenantInfo.TenantSettings.length > 0)
              ? tenantInfo.TenantSettings[0].get({ plain: true }) 
              : null;
              
            let planName = '';
          // Handle both hasOne (TenantSubscription) and hasMany (TenantSubscriptions) mappings safely
          if (tenantInfo.TenantSubscription) {
            const lifecycle = getSubscriptionLifecycle(tenantInfo.TenantSubscription);
            if ((tenantInfo.TenantSubscription.status === 'ACTIVE' || lifecycle === 'GRACE_PERIOD') && tenantInfo.TenantSubscription.Plan) {
              planName = tenantInfo.TenantSubscription.Plan.name.toLowerCase();
            }
          } else if (tenantInfo.TenantSubscriptions && tenantInfo.TenantSubscriptions.length > 0) {
            const activeSub = tenantInfo.TenantSubscriptions.find(sub => sub.status === 'ACTIVE' || getSubscriptionLifecycle(sub) === 'GRACE_PERIOD');
            if (activeSub && activeSub.Plan) {
              planName = activeSub.Plan.name.toLowerCase();
            }
          }

          const isPremium = planName.includes('professional') || planName.includes('enterprise');
          if (!isPremium && settingsData) {
            // Gracefully lock custom logo for downgraded or non-premium plans
            settingsData.logo_url = null;
          }

          setTenantSettingsCache(req.app, tenantId, { settings: settingsData, name: tName, expiresAt: now + CACHE_TTL });
          res.locals.tenantSettings = settingsData;
          res.locals.tenantName = tName;
        }
      }
    }
    } catch (err) {
      // Silently ignore token errors here; requireAuth middleware handles actual enforcement
    }
  }
  
  next();
});

// Lead Capture Route
app.post('/api/demo-request', demoRateLimiter, async (req, res) => {
  try {
    const { name, academy_name, phone, email, student_count, message } = req.body;
    if (!name || !academy_name || !phone) {
      return res.status(400).json({ success: false, message: 'Name, Academy Name, and Mobile Number are required.' });
    }
    
    // Dynamically retrieve model in case index.js is managing the loader
    const DemoRequest = sequelize.models.DemoRequest;
    if (DemoRequest) {
      await DemoRequest.create({ name, academy_name, phone, email, student_count, message, status: 'new' });
    }
    
    res.json({ success: true, message: 'Thank you. Our team will contact you shortly.' });
  } catch (err) {
    logger.error('Demo request save failed', err);
    res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
});

async function getLandingPageAssets() {
  try {
    const records = await sequelize.models.LandingPageAsset.findAll();
    const assets = {}; 
    records.forEach(r => {
      assets[r.asset_key] = r.file_path;
      assets[`${r.asset_key}_mime_type`] = r.mime_type;
    });
    return assets;
  } catch (e) {
    return {};
  }
}

app.get('/', async (req, res) => {
  try {
    const plans = await Plan.findAll({ where: { is_public: true }, order: [['id', 'ASC']] });
    const assets = await getLandingPageAssets();
    const trustedSchools = await sequelize.models.LandingPageSchool.findAll({
      where: { is_active: true },
      order: [['display_order', 'ASC'], ['id', 'ASC']]
    });
    logger.info(`[Landing Page] Detected ${trustedSchools.length} active trusted schools for render.`);
    // Preload critical CSS for Core Web Vitals
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.render('landing', { title: 'AcademyOS – Online Examination Software for Schools & Academies', plans, assets, trustedSchools, baseUrl });
  } catch (err) {
    logger.error('[Landing Page] Render Error:', err);
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.render('landing', { title: 'AcademyOS – Online Examination Software for Schools & Academies', plans: [], assets: {}, trustedSchools: [], baseUrl });
  }
});

app.get('/privacy', async (req, res) => {
  const assets = await getLandingPageAssets();
  res.render('privacy', { title: 'Privacy Policy - AcademyOS', assets });
});

app.get('/terms', async (req, res) => {
  const assets = await getLandingPageAssets();
  res.render('terms', { title: 'Terms & Conditions - AcademyOS', assets });
});

app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.send(`User-agent: *
Disallow: /admin/
Disallow: /teacher/
Disallow: /student/
Disallow: /super-admin/
Disallow: /api/
Allow: /

Sitemap: ${req.protocol}://${req.get('host')}/sitemap.xml`);
});

app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml');
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${baseUrl}/privacy</loc>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>${baseUrl}/terms</loc>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
</urlset>`);
});

app.get('/health', async (req, res) => {
  const health = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    version: process.version,
    environment: process.env.NODE_ENV || 'development'
  };

  try {
    // Test database connection
    await sequelize.authenticate();
    health.database = { status: 'connected' };
  } catch (err) {
    health.status = 'error';
    health.database = {
      status: 'disconnected',
      error: err.message
    };
  }

  const statusCode = health.status === 'ok' ? 200 : 503;
  res.status(statusCode).json(health);
});

// Apply brute-force protection to actual login attempts (POST) BEFORE the auth routes handle them
app.post('/login', loginRateLimiter);

app.use(authRoutes);

// Map result review routes for teachers and admins to the existing student controller logic
adminRoutes.get('/result/:id', requireSetup, studentController.resultPage);
teacherRoutes.get('/result/:id', requireSetup, studentController.resultPage);

// Map offline class tests edit routes
teacherRoutes.get('/class-tests/:id/edit', requireSetup, teacherController.editClassTestPage);
teacherRoutes.post('/class-tests/:id/edit', requireSetup, teacherController.updateClassTestRecord);
teacherRoutes.get('/class-tests/:id/csv', requireSetup, teacherController.exportClassTestCsv);
teacherRoutes.post('/class-tests/:id/publish', requireSetup, teacherController.publishTest);

// Map admin session management
adminRoutes.post('/session/set-current', adminController.setCurrentSession);
adminRoutes.post('/session/create', adminController.createSession);

// Map admin class tests edit routes
adminRoutes.get('/class-tests', requireSetup, adminController.classTestRecordsPage);
adminRoutes.post('/class-tests', requireSetup, adminController.createClassTestRecord);
adminRoutes.get('/class-tests/:id/edit', requireSetup, adminController.editClassTestPage);
adminRoutes.post('/class-tests/:id/edit', requireSetup, adminController.updateClassTestRecord);
adminRoutes.get('/class-tests/:id/csv', requireSetup, adminController.exportClassTestCsv);
adminRoutes.post('/class-tests/:id/publish', requireSetup, adminController.publishTest);
adminRoutes.post('/class-tests/:id/delete', requireSetup, adminController.deleteTest);
adminRoutes.post('/tests/:id/delete', requireSetup, adminController.deleteTest);

// Map admin assessment types management
adminRoutes.get('/assessment-types', adminController.assessmentTypesPage);
adminRoutes.post('/assessment-types', adminController.createAssessmentType);
adminRoutes.post('/assessment-types/:id/edit', adminController.updateAssessmentType);
adminRoutes.post('/assessment-types/:id/toggle', adminController.toggleAssessmentType);
adminRoutes.post('/assessment-types/:id/delete', adminController.deleteAssessmentType);

// Map missing admin online test creation and edit routes natively
adminRoutes.get('/tests/new', requireSetup, adminController.newTestPage);
adminRoutes.post('/tests', requireSetup, adminController.createTest);
adminRoutes.get('/tests/:id/edit', requireSetup, adminController.editTestPage);
adminRoutes.post('/tests/:id', requireSetup, adminController.updateTest);
adminRoutes.get('/api/question-bank', requireSetup, adminController.searchQuestionBank);
adminRoutes.get('/api/class-students', requireSetup, adminController.fetchClassStudents);
adminRoutes.post('/api/questions/lock-status', requireSetup, adminController.getQuestionsLockStatus);
adminRoutes.get('/students/import', requireSetup, adminController.importStudentsPage);
adminRoutes.get('/students/import/sample', requireSetup, adminController.downloadSampleCsv);
adminRoutes.post('/students/import/validate', requireSetup, csvUpload.single('csv_file'), adminController.validateStudentsCsv);
adminRoutes.post('/students/import/execute', requireSetup, express.json({limit: '50mb'}), adminController.executeStudentsImport);
adminRoutes.get('/report-cards', requireSetup, adminController.reportCardsPage);
adminRoutes.get('/report-cards/terms', requireSetup, adminController.reportCardTermsPage);
adminRoutes.post('/report-cards/terms', requireSetup, adminController.createReportCardTerm);
adminRoutes.post('/report-cards/terms/:id/edit', requireSetup, adminController.updateReportCardTerm);
adminRoutes.post('/report-cards/terms/:id/toggle', requireSetup, adminController.toggleReportCardTerm);
adminRoutes.post('/report-cards/terms/:id/delete', requireSetup, adminController.deleteReportCardTerm);
adminRoutes.get('/report-cards/mapping', requireSetup, adminController.reportCardMappingPage);
adminRoutes.post('/report-cards/mapping', requireSetup, adminController.updateReportCardMapping);
adminRoutes.get('/report-cards/generate', requireSetup, reportCardController.reportCardGenerationPage);
adminRoutes.get('/report-cards/preview/:studentId', requireSetup, reportCardController.reportCardPreview);
adminRoutes.post('/report-cards/defaults', requireSetup, reportCardController.saveReportCardDefaults);
adminRoutes.get('/settings', requireSetup, adminController.settingsPage);
adminRoutes.post(
  '/settings',
  requireSetup,
  upload.fields([
    { name: 'logo', maxCount: 1 },
    { name: 'report_card_logo', maxCount: 1 },
    { name: 'favicon', maxCount: 1 },
    { name: 'school_stamp', maxCount: 1 },
    { name: 'principal_signature', maxCount: 1 }
  ]),
  adminController.updateSettings
);

// Upload routes for Question & Option Images
const handleImageUpload = async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image uploaded' });
  try {
    const { test_id } = req.body;

    // Backend Safety Validation for Locked Tests
    if (test_id) {
      const test = await sequelize.models.Test.findOne({ where: { id: test_id, tenant_id: req.user.tenant_id } });
      if (test && test.type === 'online_test') {
        const attempts = await sequelize.models.Result.count({ where: { test_id } });
        if (attempts > 0) {
          return res.status(403).json({ error: 'Test is locked. Image upload rejected.' });
        }
      }
    }

    const uploadPathDir = path.join(__dirname, '..', 'uploads', 'tenants', String(req.user.tenant_id), 'question_pics');
    if (!fs.existsSync(uploadPathDir)) fs.mkdirSync(uploadPathDir, { recursive: true });
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}.webp`;
    const uploadPath = path.join(uploadPathDir, filename);
    await sharp(req.file.buffer).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 80 }).toFile(uploadPath);
    
    res.json({ success: true, url: `/uploads/tenants/${req.user.tenant_id}/question_pics/${filename}` });
  } catch (err) {
    logger.error('Image compression failed', err);
    res.status(500).json({ error: 'Image processing failed' });
  }
};
adminRoutes.post('/upload-question-image', requireSetup, upload.single('image'), handleImageUpload);
adminRoutes.post('/upload-student-photo', requireSetup, upload.single('photo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image uploaded' });
  try {
    const { saveTenantImage } = require('./utils/tenantUpload');
    const studentName = req.body.student_name ? req.body.student_name.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase() : 'student';
    const uniqueId = Math.random().toString(36).substring(2, 8);
    const newUrl = await saveTenantImage({
      tenantId: req.user.tenant_id,
      file: req.file,
      folderName: 'student_photos',
      prefix: `${studentName}-${uniqueId}`,
      format: 'webp',
      resize: { width: 450, height: 450, fit: 'cover' },
      quality: 85
    });
    res.json({ success: true, url: newUrl });
  } catch (err) {
    logger.error('Student photo upload failed', err);
    res.status(500).json({ error: 'Upload failed' });
  }
});
teacherRoutes.post('/upload-question-image', requireSetup, upload.single('image'), handleImageUpload);
teacherRoutes.get('/api/question-bank', requireSetup, teacherController.searchQuestionBank);
teacherRoutes.post('/api/questions/lock-status', requireSetup, teacherController.getQuestionsLockStatus);

const handlePdfUpload = async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No PDF uploaded' });
  try {
    const { chapter_id } = req.body;
    
    if (!chapter_id) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Chapter ID is required for structured storage' });
    }

    const chapter = await sequelize.models.LearningChapter.findOne({
      where: { id: chapter_id, tenant_id: req.user.tenant_id },
      include: [{ model: sequelize.models.Class }, { model: sequelize.models.SubjectMaster }]
    });
    
    if (!chapter || !chapter.Class || !chapter.SubjectMaster) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Invalid chapter for structured storage' });
    }

    const sanitize = str => String(str).replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const folderPath = path.join(__dirname, '..', 'uploads', 'tenants', String(req.user.tenant_id), 'learning', sanitize(chapter.Class.class_name), sanitize(chapter.SubjectMaster.subject_name), sanitize(chapter.title));
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true });
    
    const finalPath = path.join(folderPath, req.file.filename);
    fs.renameSync(req.file.path, finalPath);
    const finalUrl = `/uploads/tenants/${req.user.tenant_id}/learning/${sanitize(chapter.Class.class_name)}/${sanitize(chapter.SubjectMaster.subject_name)}/${sanitize(chapter.title)}/${req.file.filename}`;

    res.json({ success: true, url: finalUrl });
  } catch (err) {
    if (req.file && req.file.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    logger.error('PDF upload processing failed', err);
    res.status(500).json({ error: 'PDF processing failed' });
  }
};
learningTeacherRoutes.post('/upload-pdf', uploadPdf.single('pdf'), handlePdfUpload);

// Map new student dashboard and root redirects natively
studentRoutes.get('/dashboard', studentController.dashboard);
studentRoutes.get('/', (req, res) => res.redirect('/student/dashboard'));

// Super Admin Platform Routes
const requireSuperAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'super_admin') {
    return res.status(403).send('Access Denied: Super Admin Only');
  }
  next();
};
app.get('/super-admin/leads', requireAuth, requireSuperAdmin, superAdminController.leadsPage);
app.post('/super-admin/leads/:id/status', requireAuth, requireSuperAdmin, superAdminController.updateLeadStatus);
app.post('/super-admin/leads/:id/delete', requireAuth, requireSuperAdmin, superAdminController.deleteLead);
app.get('/super-admin/landing-page', requireAuth, requireSuperAdmin, superAdminController.landingPageSettings);
app.post('/super-admin/landing-page/upload', requireAuth, requireSuperAdmin, landingAssetUpload.single('asset_file'), superAdminController.uploadLandingPageAsset);
app.post('/super-admin/landing-page/delete/:id', requireAuth, requireSuperAdmin, superAdminController.deleteLandingPageAsset);

// Trusted Schools CMS Routes
app.get('/super-admin/landing-page/schools', requireAuth, requireSuperAdmin, superAdminController.listTrustedSchools);
app.get('/super-admin/landing-page/schools/new', requireAuth, requireSuperAdmin, superAdminController.newTrustedSchoolPage);
app.post('/super-admin/landing-page/schools', requireAuth, requireSuperAdmin, upload.fields([{name: 'school_logo', maxCount: 1}, {name: 'principal_photo', maxCount: 1}]), superAdminController.createTrustedSchool);
app.get('/super-admin/landing-page/schools/:id/edit', requireAuth, requireSuperAdmin, superAdminController.editTrustedSchoolPage);
app.post('/super-admin/landing-page/schools/:id/edit', requireAuth, requireSuperAdmin, upload.fields([{name: 'school_logo', maxCount: 1}, {name: 'principal_photo', maxCount: 1}]), superAdminController.updateTrustedSchool);
app.post('/super-admin/landing-page/schools/:id/delete', requireAuth, requireSuperAdmin, superAdminController.deleteTrustedSchool);

app.get('/super-admin/master-assessment-types', requireAuth, requireSuperAdmin, superAdminController.masterAssessmentTypesPage);
app.post('/super-admin/master-assessment-types', requireAuth, requireSuperAdmin, superAdminController.createMasterAssessmentType);
app.post('/super-admin/master-assessment-types/:id/edit', requireAuth, requireSuperAdmin, superAdminController.updateMasterAssessmentType);
app.post('/super-admin/master-assessment-types/:id/toggle', requireAuth, requireSuperAdmin, superAdminController.toggleMasterAssessmentType);
app.post('/super-admin/master-assessment-types/:id/delete', requireAuth, requireSuperAdmin, superAdminController.deleteMasterAssessmentType);

app.use('/super-admin', superAdminRoutes);
app.use('/admin/erp', require('./routes/erpRoutes'));
app.use('/admin', adminRoutes);
app.use('/teacher', teacherRoutes);
app.use('/learning/teacher', learningTeacherRoutes);
// Mount specific /student/learning route BEFORE the generic /student route to prevent double-middleware execution
app.use('/student/learning', studentLearningRoutes);
app.use('/student', studentRoutes);

app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Page not found',
    message: 'The page you requested does not exist.',
    dashboardUrl: res.locals.dashboardUrl || '/login'
  });
});

async function start() {
  logger.info('🚀 Starting AcademyOS Exam Tracker', {
    port: PORT,
    host: HOST,
    nodeVersion: process.version,
    environment: process.env.NODE_ENV || 'development'
  });

  try {
    // Test database connection
    logger.info('Testing database connection...');
    await sequelize.authenticate();
    logger.info('✅ Database connection successful');

    // Final error handler
    app.use((err, req, res, next) => {
      logger.error('Unhandled request error', err, { req });
      const isProd = process.env.NODE_ENV === 'production';
      try {
        res.status(500).render('error', {
          title: 'Something went wrong',
          message: 'Please try again in a few minutes.',
          errorDetails: isProd ? null : err.stack,
          dashboardUrl: res.locals.dashboardUrl || '/login'
        });
      } catch (renderErr) {
        logger.error('Failed to render error page', renderErr);
        res.status(500).send('An internal server error occurred.');
      }
    });

    // Bootstrap initial data
    logger.info('Bootstrapping initial data...');
    await bootstrapInitialData();
    logger.info('✅ Initial data seeded');


    // Start server
    app.listen(PORT, HOST, () => {
      logger.info(`🎉 Server running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
    });

    // Daily task scheduler for subscription management
    const dailyTaskInterval = 24 * 60 * 60 * 1000;
    const runDailyTasks = async () => {
      logger.info('SCHEDULER: Running daily subscription check...');
      try {
        const { TenantSubscription } = require('./models');
        const now = new Date();
        const [updatedCount] = await TenantSubscription.update(
          { status: 'EXPIRED' },
          {
            where: {
              status: 'ACTIVE',
              expires_at: { [Op.lt]: now }
            }
          }
        );
        if (updatedCount > 0) {
          logger.info(`SCHEDULER: Automatically expired ${updatedCount} subscriptions.`);
        }
      } catch (err) {
        logger.error('SCHEDULER: Daily subscription expiry task failed', err);
      }
    };

    // Run once shortly after startup, then every 24 hours
    setTimeout(runDailyTasks, 10 * 1000); // Run 10s after start
    setInterval(runDailyTasks, dailyTaskInterval);

  } catch (err) {
    logger.error('❌ Server startup failed', err);
    console.error('❌ Server startup failed:', err && err.stack ? err.stack : err);

    if (isConnectionError(err)) {
      printDatabaseHelp('Server startup');
    }

    process.exit(1);
  }
}

start();
