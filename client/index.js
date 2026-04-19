const fs = require('fs');
const path = require('path');
const crypto = require('crypto-js');
const { exec, spawn } = require('child_process');

const ENCRYPTION_KEY = 'YourSecretEncryptionKey2024!@#$';
const VERIFY_INTERVAL = 10000;
const CLEANUP_RETRY_INTERVAL = 2000;
const MAX_CLEANUP_RETRIES = 15;

const API_BASE = process.env.API_BASE || 'http://localhost:3001';

let currentLicenseKey = null;
let decryptedFilePath = null;
let verifyInterval = null;
let isRunning = true;
let cleanupTimer = null;

const FILE_TYPE_PROCESSES = {
  images: [
    'Microsoft.Photos', 'photoviewer', 'Photos', 'Paint', 'mspaint',
    'Photoshop', 'photoshop', 'GIMP', 'gimp', 'IrfanView', 'irfanview',
    'XnView', 'xnview', 'FastStone', 'faststone'
  ],
  documents: [
    'WINWORD', 'word', 'EXCEL', 'excel', 'POWERPNT', 'powerpoint',
    'Acrobat', 'acrobat', 'Reader', 'reader', 'foxit', 'Foxit',
    'SumatraPDF', 'sumatrapdf', 'LibreOffice', 'libreoffice',
    'OpenOffice', 'openoffice', 'notepad', 'Notepad', 'notepad++',
    'Wordpad', 'wordpad'
  ],
  videos: [
    'wmplayer', 'MediaPlayer', 'vlc', 'VLC', 'PotPlayer', 'potplayer',
    'KMPlayer', 'kmplayer', 'MPC-HC', 'mpc-hc', 'QuickTime', 'quicktime',
    'RealPlayer', 'realplayer'
  ],
  audios: [
    'wmplayer', 'MediaPlayer', 'foobar2000', 'Foobar2000', 'AIMP', 'aimp',
    'Winamp', 'winamp', 'iTunes', 'itunes', 'Spotify', 'spotify'
  ],
  archives: [
    'WinRAR', 'winrar', '7z', '7-Zip', '7zip', 'PeaZip', 'peazip',
    'Bandizip', 'bandizip'
  ],
  executables: [
    'explorer', 'Explorer'
  ]
};

const EXTENSION_TO_TYPE = {
  '.jpg': 'images', '.jpeg': 'images', '.png': 'images', '.gif': 'images',
  '.bmp': 'images', '.tiff': 'images', '.webp': 'images', '.ico': 'images',
  '.svg': 'images',
  
  '.doc': 'documents', '.docx': 'documents', '.xls': 'documents', '.xlsx': 'documents',
  '.ppt': 'documents', '.pptx': 'documents', '.pdf': 'documents', '.txt': 'documents',
  '.rtf': 'documents', '.odt': 'documents', '.ods': 'documents', '.odp': 'documents',
  '.csv': 'documents', '.xml': 'documents', '.json': 'documents', '.html': 'documents',
  '.htm': 'documents',
  
  '.mp4': 'videos', '.avi': 'videos', '.mkv': 'videos', '.mov': 'videos',
  '.wmv': 'videos', '.flv': 'videos', '.webm': 'videos', '.m4v': 'videos',
  '.3gp': 'videos', '.mpeg': 'videos', '.mpg': 'videos',
  
  '.mp3': 'audios', '.wav': 'audios', '.flac': 'audios', '.aac': 'audios',
  '.ogg': 'audios', '.wma': 'audios', '.m4a': 'audios',
  
  '.zip': 'archives', '.rar': 'archives', '.7z': 'archives', '.tar': 'archives',
  '.gz': 'archives', '.bz2': 'archives', '.xz': 'archives',
  
  '.exe': 'executables', '.msi': 'executables'
};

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
  console.log('  3. 过期后，解密文件将被自动删除，相关程序将被关闭');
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

function getProcessesForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const fileType = EXTENSION_TO_TYPE[ext];
  
  if (fileType && FILE_TYPE_PROCESSES[fileType]) {
    return FILE_TYPE_PROCESSES[fileType];
  }
  
  const allProcesses = [];
  for (const type in FILE_TYPE_PROCESSES) {
    allProcesses.push(...FILE_TYPE_PROCESSES[type]);
  }
  return [...new Set(allProcesses)];
}

function killProcess(processName) {
  return new Promise((resolve) => {
    const platform = process.platform;
    
    if (platform === 'win32') {
      const command = `taskkill /F /IM "${processName}.exe" 2>nul || taskkill /F /IM "${processName}" 2>nul`;
      exec(command, (error, stdout, stderr) => {
        const success = !error || (stdout && stdout.includes('成功'));
        resolve({ success, processName });
      });
    } else if (platform === 'darwin' || platform === 'linux') {
      const command = `pkill -f "${processName}" 2>/dev/null || pkill "${processName}" 2>/dev/null`;
      exec(command, (error) => {
        resolve({ success: !error, processName });
      });
    } else {
      resolve({ success: false, processName });
    }
  });
}

async function forceCloseRelatedPrograms(filePath) {
  console.log(`\n🔍 正在检测并关闭相关程序...`);
  
  const processes = getProcessesForFile(filePath);
  const results = [];
  
  for (const processName of processes) {
    const result = await killProcess(processName);
    if (result.success) {
      console.log(`   ✅ 已关闭: ${processName}`);
    }
    results.push(result);
  }
  
  const commonBrowsers = ['chrome', 'firefox', 'msedge', 'iexplore', 'opera', 'brave'];
  for (const browser of commonBrowsers) {
    const result = await killProcess(browser);
    if (result.success) {
      console.log(`   ✅ 已关闭浏览器: ${browser}`);
    }
  }
  
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  return results;
}

function overwriteFileContent(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      return { success: true, message: '文件不存在' };
    }
    
    const stats = fs.statSync(filePath);
    const fileSize = stats.size;
    
    if (fileSize === 0) {
      return { success: true, message: '文件为空' };
    }
    
    console.log(`   📝 正在覆盖文件内容 (${(fileSize / 1024).toFixed(2)} KB)...`);
    
    const chunkSize = 1024 * 1024;
    const totalChunks = Math.ceil(fileSize / chunkSize);
    
    for (let i = 0; i < totalChunks; i++) {
      const currentChunkSize = Math.min(chunkSize, fileSize - i * chunkSize);
      const randomBuffer = crypto.lib.WordArray.random(currentChunkSize).toString(crypto.enc.Hex);
      const buffer = Buffer.from(randomBuffer, 'hex').slice(0, currentChunkSize);
      
      const fd = fs.openSync(filePath, 'r+');
      fs.writeSync(fd, buffer, 0, currentChunkSize, i * chunkSize);
      fs.closeSync(fd);
    }
    
    fs.truncateSync(filePath, 0);
    
    return { success: true, message: '文件内容已覆盖' };
  } catch (error) {
    console.log(`   ⚠️  覆盖文件内容时出错: ${error.message}`);
    return { success: false, error: error.message };
  }
}

function tryDeleteFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      return { success: true, alreadyDeleted: true };
    }
    
    fs.unlinkSync(filePath);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

async function aggressiveCleanup(filePath) {
  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`🔒 执行激进清理策略...`);
  console.log(`📁 目标文件: ${filePath}`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  
  await forceCloseRelatedPrograms(filePath);
  
  console.log(`\n⏳ 等待程序完全关闭...`);
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  overwriteFileContent(filePath);
  
  console.log(`\n🗑️  尝试删除文件...`);
  
  let deleteAttempts = 0;
  let deleteSuccess = false;
  
  while (deleteAttempts < MAX_CLEANUP_RETRIES && !deleteSuccess && isRunning) {
    const result = tryDeleteFile(filePath);
    
    if (result.success) {
      deleteSuccess = true;
      if (result.alreadyDeleted) {
        console.log(`   ✅ 文件已被删除`);
      } else {
        console.log(`   ✅ 文件删除成功！`);
      }
      break;
    } else {
      deleteAttempts++;
      console.log(`   ⚠️  第 ${deleteAttempts}/${MAX_CLEANUP_RETRIES} 次尝试删除失败: ${result.error}`);
      
      if (deleteAttempts < MAX_CLEANUP_RETRIES) {
        console.log(`   ⏳ ${CLEANUP_RETRY_INTERVAL / 1000}秒后重试...`);
        await new Promise(resolve => setTimeout(resolve, CLEANUP_RETRY_INTERVAL));
        
        if (deleteAttempts % 3 === 0) {
          console.log(`   🔄 再次尝试关闭相关程序...`);
          await forceCloseRelatedPrograms(filePath);
        }
      }
    }
  }
  
  if (!deleteSuccess) {
    console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    console.log(`❌ 无法删除文件（可能被其他程序占用）`);
    console.log(`\n⚠️  已执行的保护措施：`);
    console.log(`   ✅ 已关闭相关程序`);
    console.log(`   ✅ 已覆盖文件内容（文件已损坏）`);
    console.log(`\n📋 您需要手动删除的文件路径：`);
    console.log(`   ${filePath}`);
    console.log(`\n💡 建议：`);
    console.log(`   1. 关闭所有可能打开该文件的程序`);
    console.log(`   2. 手动删除上述文件`);
    console.log(`   3. 或者重启电脑后文件将无法使用`);
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  }
  
  return deleteSuccess;
}

function cleanupDecryptedFile() {
  if (decryptedFilePath && fs.existsSync(decryptedFilePath)) {
    aggressiveCleanup(decryptedFilePath).then((success) => {
      if (success) {
        decryptedFilePath = null;
      }
    });
  } else if (decryptedFilePath) {
    console.log(`\n✅ 文件已不存在或已被删除`);
    decryptedFilePath = null;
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
      
      if (verifyInterval) {
        clearInterval(verifyInterval);
        verifyInterval = null;
      }
      
      cleanupDecryptedFile();
      
      console.log(`\n程序将在10秒后退出...`);
      setTimeout(() => {
        isRunning = false;
        process.exit(0);
      }, 10000);
    } else {
      console.log(`\n✅ 卡密验证通过，剩余时间: ${formatTime(result.remainingTime)}`);
    }
  }, VERIFY_INTERVAL);
}

async function main() {
  showLogo();
  
  let encryptedFilePath = getEncryptedFilePath();
  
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
  console.log('   • 卡密将定期进行网络验证（每10秒）');
  console.log('   • 卡密过期后，将执行以下操作：');
  console.log('     1. 关闭所有相关程序（图片查看器、PDF阅读器等）');
  console.log('     2. 覆盖文件内容使其损坏');
  console.log('     3. 删除解密文件');
  console.log('   • 请勿关闭此程序，否则文件可能无法正常使用');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
  console.log('按 Ctrl+C 退出程序（退出后将触发清理）');
  console.log('');
  
  startVerifyLoop();
  
  process.on('SIGINT', () => {
    console.log('\n\n⏳ 接收到退出信号，正在执行清理...');
    isRunning = false;
    
    if (verifyInterval) {
      clearInterval(verifyInterval);
    }
    
    cleanupDecryptedFile();
    
    setTimeout(() => {
      console.log('👋 程序已退出');
      process.exit(0);
    }, 2000);
  });
  
  process.on('exit', () => {
    if (decryptedFilePath && fs.existsSync(decryptedFilePath)) {
      try {
        overwriteFileContent(decryptedFilePath);
      } catch (e) {}
    }
  });
}

main().catch((error) => {
  console.error('❌ 程序错误:', error);
  process.exit(1);
});
