/**
 * QrService — shared utility for generating QR code data URIs.
 *
 * Usage (any controller or template pre-processor):
 *
 *   const QrService = require('../services/qrService');
 *   const qrDataUri = await QrService.generate(verificationUrl);
 *   // => "data:image/png;base64,..."
 *
 * The caller owns the URL construction so this service stays
 * module-agnostic and reusable by certificates, report cards,
 * fee receipts, IDs, etc.
 */

const QRCode = require('qrcode');

class QrService {
  /**
   * Generates a QR code as an inline base64 PNG data URI.
   *
   * @param {string} url   - The full public URL to encode (e.g. https://school.com/verify/abc123)
   * @param {object} opts  - Optional QRCode generation options (width, margin, color, etc.)
   * @returns {Promise<string>} Base64 data URI: "data:image/png;base64,..."
   */
  async generate(url, opts = {}) {
    const options = {
      errorCorrectionLevel: 'M',
      width: 120,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      },
      ...opts
    };
    return await QRCode.toDataURL(url, options);
  }
}

module.exports = new QrService();
