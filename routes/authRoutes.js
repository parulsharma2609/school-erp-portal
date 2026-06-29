const express = require('express');
const authController = require('../controllers/authController');
const CertificateController = require('../controllers/erp/CertificateController');
const { requireAuth, redirectIfLoggedIn } = require('../middleware/auth');

const router = express.Router();

router.get('/login', redirectIfLoggedIn, authController.showLogin);
router.post('/login', authController.login);
router.post('/logout', requireAuth, authController.logout);

// Short URL used by QR codes printed on certificates
router.get('/verify/:hash', CertificateController.verifyCertificatePublic);
// Legacy long-form URL — kept for backward compatibility
router.get('/verify-certificate/:hash', CertificateController.verifyCertificatePublic);

module.exports = router;
