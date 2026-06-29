const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const logger = require('./logger');

function getUploadsRoot() {
  return path.join(__dirname, '..', '..', 'uploads');
}

function tenantUploadDir(tenantId, folderName = 'branding') {
  return path.join(getUploadsRoot(), 'tenants', String(tenantId), folderName);
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function normalizeAssetUrl(urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.startsWith('/uploads/tenants/')) return null;
  return urlPath.split('?')[0].split('#')[0];
}

function resolveAssetPath(urlPath) {
  const normalizedUrl = normalizeAssetUrl(urlPath);
  if (!normalizedUrl) return null;

  const relativeFromUploads = normalizedUrl.replace(/^\/uploads\//, '');
  const absolutePath = path.join(getUploadsRoot(), relativeFromUploads);
  const normalizedBase = path.normalize(getUploadsRoot());
  const normalizedPath = path.normalize(absolutePath);

  if (!normalizedPath.startsWith(normalizedBase)) {
    return null;
  }

  return normalizedPath;
}

function deleteTenantAsset(urlPath) {
  const absolutePath = resolveAssetPath(urlPath);
  if (!absolutePath || !fs.existsSync(absolutePath)) return false;

  try {
    fs.unlinkSync(absolutePath);
    return true;
  } catch (err) {
    return false;
  }
}

function buildTenantAssetUrl(tenantId, folderName, filename) {
  return `/uploads/tenants/${tenantId}/${folderName}/${filename}`;
}

async function saveTenantImage({
  tenantId,
  file,
  folderName = 'branding',
  prefix = 'asset',
  format = 'webp',
  resize = null,
  quality = 90
}) {
  if (!file || !file.buffer) return null;

  const uploadDir = tenantUploadDir(tenantId, folderName);
  logger.debug('Tenant asset upload start', {
    tenantId,
    folderName,
    originalFilename: file.originalname,
    fieldName: file.fieldname,
    hasBuffer: Boolean(file.buffer),
    uploadDir
  });

  try {
    ensureDir(uploadDir);
    logger.debug('Tenant asset ensureDir success', { tenantId, folderName, uploadDir });
  } catch (err) {
    logger.error('Tenant asset ensureDir failed', err, { tenantId, folderName, uploadDir });
    throw err;
  }

  const extension = format === 'png' ? '.png' : '.webp';
  const filename = `${prefix}-${Date.now()}${extension}`;
  const filePath = path.join(uploadDir, filename);

  let image = sharp(file.buffer, { failOnError: false }).rotate();
  if (resize) {
    image = image.resize(resize);
  }

  try {
    if (format === 'png') {
      await image.png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(filePath);
    } else {
      await image.webp({ quality }).toFile(filePath);
    }
    logger.debug('Tenant asset sharp write success', {
      tenantId,
      folderName,
      filePath,
      originalFilename: file.originalname
    });
  } catch (err) {
    logger.error('Tenant asset sharp write failed', err, {
      tenantId,
      folderName,
      filePath,
      originalFilename: file.originalname
    });
    throw err;
  }

  return buildTenantAssetUrl(tenantId, folderName, filename);
}

module.exports = {
  tenantUploadDir,
  ensureDir,
  deleteTenantAsset,
  saveTenantImage,
  resolveAssetPath,
  buildTenantAssetUrl
};
