const fs = require('fs');
const path = require('path');
const crypto = require('crypto-js');
const { exec, spawn } = require('child_process');

const ENCRYPTION_KEY = 'YourSecretEncryptionKey2024!@#$';
const VERIFY_INTERVAL = 10000;

const API_BASE = process.env.API_BASE || 'http://localhost:3001';

let currentLicenseKey = null;
let decryptedFilePath = null;
let verifyInterval = null;
let fileProcess = null;
let isRunning = true;

function showLogo() {
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║           🔐 文件加密过期删除系统 - 解密客户端            ║');
  console.log('║           File Encryption Expiration System                ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('\n');
}

function showHelp() {
  console.log('使用方法:');
  console.log('  decryptor.exe <加密文件路径>');
  console.log('');
  console.log('示例:');
  console.log('  decryptor.exe C:\\downloads\\ABCD-1234.enc');
  console.log('');
  console.log('功能说明:');
  console.log('  1. 输入卡密激活文件');
  console.log('  2. 卡密激活后，在设置的时长内有效');
  console.log('  3. 过期后，解密文件将被自动删除，无法继续使用');
  console.log('\n');
}

function getEncryptedFilePath() {
  const args = process.argv.slice(2);
  
  if (args.length > 0) {
    const filePath = args[0];
    if (fs.existsSync(filePath)) {
      return path.resolve(filePath);
    } else {
      console.log(`❌ 文件不存在: ${filePath}`);
    }
  }
  
  return null;
}

function promptUser(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    process.stdin.once('data', (data) => {
      resolve(data.toString().trim());
    });
  });
}

async function verifyLicenseOnline(licenseKey) {
  try {
    const https = require('https');
    const http = require('http');
    
    const url = new URL(`${API_BASE}/api/license/verify`);
    const protocol = url.protocol === 'https:' ? https : http;
    
    const postData = JSON.stringify({ licenseKey });
    
    const options = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };
    
    return new Promise((resolve) => {
      const req = protocol.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve({ success: false, error: '服务器响应错误' });
          }
        });
      });
      
      req.on('error', (err) => {
        resolve({ success: false, error: `网络错误: ${err.message}` });
      });
      
      req.write(postData);
      req.end();
    });
  } catch (error) {
    return { success: false, error: `验证失败: ${error.message}` };
  }
}

async function activateLicenseOnline(licenseKey) {
  try {
    const https = require('https');
    const http = require('http');
    
    const url = new URL(`${API_BASE}/api/license/activate`);
    const protocol = url.protocol === 'https:' ? https : http;
    
    const postData = JSON.stringify({ licenseKey });
    
    const options = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };
    
    return new Promise((resolve) => {
      const req = protocol.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve({ success: false, error: '服务器响应错误' });
          }
        });
      });
      
      req.on('error', (err) => {
        resolve({ success: false, error: `网络错误: ${err.message}` });
      });
      
      req.write(postData);
      req.end();
    });
  } catch (error) {
    return { success: false, error: `激活失败: ${error.message}` };
  }
}

function decryptFile(encryptedPath, licenseKey) {
  try {
    const fileContent = fs.readFileSync(encryptedPath, 'utf8');
    const parsed = JSON.parse(fileContent);
    
    if (!parsed.metadata || !parsed.metadata.encrypted) {
      return {
        success: false,
        error: '该文件不是加密文件'
      };
    }
    
    const decrypted = crypto.AES.decrypt(parsed.data, licenseKey + ENCRYPTION_KEY);
    const base64Content = decrypted.toString(crypto.enc.Utf8);
    
    if (!base64Content) {
      return {
        success: false,
        error: '解密失败，卡密可能无效'
      };
    }
    
    const tempDir = path.join(process.env.TEMP || process.env.TMP || 'C:\\temp', 'enc_dec_temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    
    const originalName = parsed.metadata.originalName || `decrypted_${Date.now()}`;
    const decryptedPath = path.join(tempDir, originalName);
    
    const fileBuffer = Buffer.from(base64Content, 'base64');
    fs.writeFileSync(decryptedPath, fileBuffer);
    
    return {
      success: true,
      decryptedPath,
      originalName
    };
  } catch (error) {
    return {
      success: false,
      error: `解密错误: ${error.message}`
    };
  }
}

function openFile(filePath) {
  try {
    const platform = process.platform;
    
    let command;
    if (platform === 'win32') {
      command = `start "" "${filePath}"`;
    } else if (platform === 'darwin') {
      command = `open "${filePath}"`;
    } else {
      command = `xdg-open "${filePath}"`;
    }
    
    exec(command, (error) => {
      if (error) {
        console.log(`⚠️  无法自动打开文件: ${error.message}`);
        console.log(`📂 文件已保存到: ${filePath}`);
      }
    });
    
    return true;
  } catch (error) {
    console.log(`⚠️  打开文件时出错: ${error.message}`);
    return false;
  }
}

function cleanupDecryptedFile() {
  if (decryptedFilePath && fs.existsSync(decryptedFilePath)) {
    try {
      fs.unlinkSync(decryptedFilePath);
      console.log(`\n⚠️  卡密已过期，解密文件已被删除`);
      console.log(`📁 路径: ${decryptedFilePath}`);
      decryptedFilePath = null;
    } catch (error) {
      console.log(`\n⚠️  删除解密文件失败: ${error.message}`);
      console.log(`📁 请手动删除: ${decryptedFilePath}`);
    }
  }
}

function formatTime(ms) {
  if (ms <= 0) return '已过期';
  
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  
  if (minutes > 0) {
    return `${minutes}分${seconds}秒`;
  }
  return `${seconds}秒`;
}

async function startVerifyLoop() {
  if (verifyInterval) {
    clearInterval(verifyInterval);
  }
  
  verifyInterval = setInterval(async () => {
    if (!isRunning) return;
    
    const result = await verifyLicenseOnline(currentLicenseKey);
    
    if (result.isExpired || !result.success) {
      console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
      console.log(`❌ 卡密验证失败或已过期！`);
      console.log(`⚠️  原因: ${result.error || '卡密无效'}`);
      console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
      
      cleanupDecryptedFile();
      
      if (verifyInterval) {
        clearInterval(verifyInterval);
        verifyInterval = null;
      }
      
      console.log(`\n程序将在5秒后退出...`);
      setTimeout(() => {
        isRunning = false;
        process.exit(0);
      }, 5000);
    } else {
      console.log(`\n✅ 卡密验证通过，剩余时间: ${formatTime(result.remainingTime)}`);
    }
  }, VERIFY_INTERVAL);
}

async function main() {
  showLogo();
  
  const encryptedFilePath = getEncryptedFilePath();
  
  if (!encryptedFilePath) {
    showHelp();
    
    const filePath = await promptUser('请输入加密文件路径: ');
    if (filePath && fs.existsSync(filePath)) {
      encryptedFilePath = path.resolve(filePath);
    } else {
      console.log('❌ 无效的文件路径');
      process.exit(1);
    }
  }
  
  console.log(`📁 加密文件: ${encryptedFilePath}`);
  console.log('');
  
  let licenseKey = await promptUser('🔑 请输入卡密 (格式: XXXX-XXXX-XXXX-XXXX): ');
  licenseKey = licenseKey.trim().toUpperCase();
  
  if (!licenseKey) {
    console.log('❌ 未输入卡密');
    process.exit(1);
  }
  
  currentLicenseKey = licenseKey;
  
  console.log('\n🔍 正在验证卡密...');
  let verifyResult = await verifyLicenseOnline(licenseKey);
  
  if (!verifyResult.success && verifyResult.error && !verifyResult.error.includes('网络')) {
    console.log(`❌ ${verifyResult.error}`);
    process.exit(1);
  }
  
  if (!verifyResult.isActive && !verifyResult.isExpired) {
    console.log('⏳ 卡密尚未激活，正在激活...');
    const activateResult = await activateLicenseOnline(licenseKey);
    
    if (!activateResult.success) {
      console.log(`❌ 激活失败: ${activateResult.error}`);
      process.exit(1);
    }
    
    console.log('✅ 卡密激活成功！');
    verifyResult = await verifyLicenseOnline(licenseKey);
  }
  
  if (verifyResult.isExpired) {
    console.log('❌ 卡密已过期，请使用新的卡密');
    process.exit(1);
  }
  
  console.log(`⏱️  剩余有效时间: ${formatTime(verifyResult.remainingTime)}`);
  console.log('');
  console.log('🔓 正在解密文件...');
  
  const decryptResult = decryptFile(encryptedFilePath, licenseKey);
  
  if (!decryptResult.success) {
    console.log(`❌ ${decryptResult.error}`);
    process.exit(1);
  }
  
  decryptedFilePath = decryptResult.decryptedPath;
  
  console.log('✅ 文件解密成功！');
  console.log(`📂 解密文件路径: ${decryptedFilePath}`);
  console.log('');
  console.log('📂 正在打开文件...');
  
  openFile(decryptedFilePath);
  
  console.log('');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('✅ 文件已成功打开！');
  console.log('');
  console.log('⚠️  重要提示:');
  console.log('   • 卡密将定期进行网络验证');
  console.log('   • 卡密过期后，解密文件将被自动删除');
  console.log('   • 请勿关闭此程序，否则文件可能无法正常使用');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
  console.log('按 Ctrl+C 退出程序（退出后文件将无法使用）');
  console.log('');
  
  startVerifyLoop();
  
  process.on('SIGINT', () => {
    console.log('\n\n⏳ 正在清理...');
    isRunning = false;
    
    if (verifyInterval) {
      clearInterval(verifyInterval);
    }
    
    cleanupDecryptedFile();
    
    console.log('👋 程序已退出');
    process.exit(0);
  });
}

main().catch((error) => {
  console.error('❌ 程序错误:', error);
  process.exit(1);
});
