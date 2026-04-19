const crypto = require('crypto-js');
const fs = require('fs');
const path = require('path');

const ENCRYPTION_KEY = 'YourSecretEncryptionKey2024!@#$';

function encryptFile(inputPath, outputPath, licenseKey) {
  try {
    const fileContent = fs.readFileSync(inputPath);
    const base64Content = fileContent.toString('base64');
    
    const encrypted = crypto.AES.encrypt(base64Content, licenseKey + ENCRYPTION_KEY).toString();
    
    const metadata = {
      originalName: path.basename(inputPath),
      encrypted: true,
      version: '1.0'
    };
    
    const outputContent = JSON.stringify({
      metadata,
      data: encrypted
    });
    
    fs.writeFileSync(outputPath, outputContent, 'utf8');
    return true;
  } catch (error) {
    console.error('加密文件时出错:', error);
    return false;
  }
}

function decryptFile(inputPath, outputPath, licenseKey) {
  try {
    const fileContent = fs.readFileSync(inputPath, 'utf8');
    const parsed = JSON.parse(fileContent);
    
    if (!parsed.metadata || !parsed.metadata.encrypted) {
      throw new Error('文件不是加密文件');
    }
    
    const decrypted = crypto.AES.decrypt(parsed.data, licenseKey + ENCRYPTION_KEY);
    const base64Content = decrypted.toString(crypto.enc.Utf8);
    
    if (!base64Content) {
      throw new Error('解密失败，卡密可能无效');
    }
    
    const fileBuffer = Buffer.from(base64Content, 'base64');
    fs.writeFileSync(outputPath, fileBuffer);
    
    return {
      success: true,
      originalName: parsed.metadata.originalName
    };
  } catch (error) {
    console.error('解密文件时出错:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

function generateLicenseKey() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let key = '';
  for (let i = 0; i < 16; i++) {
    if (i > 0 && i % 4 === 0) {
      key += '-';
    }
    key += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return key;
}

module.exports = {
  encryptFile,
  decryptFile,
  generateLicenseKey
};
