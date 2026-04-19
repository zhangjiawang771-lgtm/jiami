const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const LICENSES_FILE = path.join(DATA_DIR, 'licenses.json');
const FILES_FILE = path.join(DATA_DIR, 'files.json');

function initDataStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  
  if (!fs.existsSync(LICENSES_FILE)) {
    fs.writeFileSync(LICENSES_FILE, JSON.stringify({}, null, 2));
  }
  
  if (!fs.existsSync(FILES_FILE)) {
    fs.writeFileSync(FILES_FILE, JSON.stringify({}, null, 2));
  }
}

function readLicenses() {
  if (!fs.existsSync(LICENSES_FILE)) {
    return {};
  }
  const content = fs.readFileSync(LICENSES_FILE, 'utf8');
  return JSON.parse(content);
}

function writeLicenses(licenses) {
  fs.writeFileSync(LICENSES_FILE, JSON.stringify(licenses, null, 2));
}

function readFiles() {
  if (!fs.existsSync(FILES_FILE)) {
    return {};
  }
  const content = fs.readFileSync(FILES_FILE, 'utf8');
  return JSON.parse(content);
}

function writeFiles(files) {
  fs.writeFileSync(FILES_FILE, JSON.stringify(files, null, 2));
}

function createLicense(fileId, durationMinutes) {
  const { generateLicenseKey } = require('./crypto');
  const licenses = readLicenses();
  const files = readFiles();
  
  const licenseKey = generateLicenseKey();
  const now = Date.now();
  
  licenses[licenseKey] = {
    licenseKey,
    fileId,
    durationMinutes,
    createdAt: now,
    activatedAt: null,
    expiresAt: null,
    isActive: false,
    isExpired: false
  };
  
  if (!files[fileId]) {
    files[fileId] = {
      fileId,
      licenses: []
    };
  }
  files[fileId].licenses.push(licenseKey);
  
  writeLicenses(licenses);
  writeFiles(files);
  
  return licenseKey;
}

function getLicense(licenseKey) {
  const licenses = readLicenses();
  return licenses[licenseKey] || null;
}

function activateLicense(licenseKey) {
  const licenses = readLicenses();
  const license = licenses[licenseKey];
  
  if (!license) {
    return {
      success: false,
      error: '卡密不存在'
    };
  }
  
  if (license.isExpired) {
    return {
      success: false,
      error: '卡密已过期'
    };
  }
  
  const now = Date.now();
  const expiresAt = now + (license.durationMinutes * 60 * 1000);
  
  licenses[licenseKey] = {
    ...license,
    activatedAt: now,
    expiresAt,
    isActive: true
  };
  
  writeLicenses(licenses);
  
  return {
    success: true,
    license: licenses[licenseKey]
  };
}

function verifyLicense(licenseKey) {
  const licenses = readLicenses();
  const license = licenses[licenseKey];
  
  if (!license) {
    return {
      success: false,
      error: '卡密不存在',
      isExpired: true
    };
  }
  
  const now = Date.now();
  
  if (license.isActive && license.expiresAt) {
    if (now > license.expiresAt) {
      licenses[licenseKey].isExpired = true;
      licenses[licenseKey].isActive = false;
      writeLicenses(licenses);
      
      return {
        success: false,
        error: '卡密已过期',
        isExpired: true,
        remainingTime: 0
      };
    }
    
    const remainingTime = license.expiresAt - now;
    return {
      success: true,
      isActive: true,
      isExpired: false,
      remainingTime,
      expiresAt: license.expiresAt
    };
  }
  
  return {
    success: true,
    isActive: license.isActive,
    isExpired: license.isExpired,
    remainingTime: 0
  };
}

function getFileLicenses(fileId) {
  const files = readFiles();
  const licenses = readLicenses();
  
  const file = files[fileId];
  if (!file) {
    return [];
  }
  
  return file.licenses.map(key => licenses[key]).filter(Boolean);
}

module.exports = {
  initDataStore,
  createLicense,
  getLicense,
  activateLicense,
  verifyLicense,
  getFileLicenses
};
