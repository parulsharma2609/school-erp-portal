const { URL } = require('url');

function normalizeString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isValidEmail(value) {
  if (!value) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isValidUrl(value) {
  if (!value) return true;

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (err) {
    return false;
  }
}

function isValidPhone(value) {
  if (!value) return true;
  return /^[+()0-9\s-]{6,30}$/.test(value);
}

function isValidPincode(value) {
  if (!value) return true;
  return /^[A-Za-z0-9\s-]{3,12}$/.test(value);
}

function isValidTimezone(value) {
  if (!value) return true;

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
    return true;
  } catch (err) {
    return false;
  }
}

function isValidEstablishedYear(value) {
  if (value === null || value === undefined || value === '') return true;
  const year = Number(value);
  const currentYear = new Date().getFullYear();
  return Number.isInteger(year) && year >= 1800 && year <= currentYear + 1;
}

function buildSchoolProfilePayload(body) {
  const profile = {
    school_name: normalizeString(body.school_name),
    school_short_name: normalizeString(body.school_short_name),
    board_name: normalizeString(body.board_name),
    affiliation_no: normalizeString(body.affiliation_no),
    school_code: normalizeString(body.school_code),
    udise_code: normalizeString(body.udise_code),
    school_office_phone: normalizeString(body.school_office_phone),
    school_website_url: normalizeString(body.school_website_url),
    school_address: normalizeString(body.school_address),
    city: normalizeString(body.city),
    state: normalizeString(body.state),
    country: normalizeString(body.country),
    pincode: normalizeString(body.pincode),
    principal_name: normalizeString(body.principal_name),
    principal_email: normalizeString(body.principal_email),
    principal_phone: normalizeString(body.principal_phone),
    school_motto: normalizeString(body.school_motto),
    established_year: body.established_year ? Number(body.established_year) : null,
    timezone: normalizeString(body.timezone),
    contact_email: normalizeString(body.contact_email),
    contact_phone: normalizeString(body.contact_phone)
  };

  const errors = [];
  const maxLengths = {
    school_name: 255,
    school_short_name: 100,
    board_name: 120,
    affiliation_no: 100,
    school_code: 100,
    udise_code: 100,
    school_office_phone: 50,
    city: 100,
    state: 100,
    country: 100,
    pincode: 20,
    principal_name: 255,
    principal_email: 255,
    principal_phone: 50,
    timezone: 100,
    contact_email: 255,
    contact_phone: 50
  };

  Object.entries(maxLengths).forEach(([field, max]) => {
    if (profile[field] && profile[field].length > max) {
      errors.push(field);
    }
  });

  if (profile.principal_email && !isValidEmail(profile.principal_email)) {
    errors.push('principal_email');
  }
  if (profile.contact_email && !isValidEmail(profile.contact_email)) {
    errors.push('contact_email');
  }
  if (profile.school_website_url && !isValidUrl(profile.school_website_url)) {
    errors.push('school_website_url');
  }
  if (profile.principal_phone && !isValidPhone(profile.principal_phone)) {
    errors.push('principal_phone');
  }
  if (profile.school_office_phone && !isValidPhone(profile.school_office_phone)) {
    errors.push('school_office_phone');
  }
  if (profile.contact_phone && !isValidPhone(profile.contact_phone)) {
    errors.push('contact_phone');
  }
  if (profile.pincode && !isValidPincode(profile.pincode)) {
    errors.push('pincode');
  }
  if (!isValidEstablishedYear(profile.established_year)) {
    errors.push('established_year');
  }
  if (!isValidTimezone(profile.timezone)) {
    errors.push('timezone');
  }

  return { profile, errors };
}

module.exports = {
  buildSchoolProfilePayload,
  isValidEmail,
  isValidUrl,
  isValidPhone,
  isValidPincode,
  isValidTimezone,
  isValidEstablishedYear,
  normalizeString
};
