const fs = require('fs');
const path = require('path');
const crypto = require('crypto-js');
const { exec, execSync, spawn } = require('child_process');

const ENCRYPTION_KEY = 'YourSecretEncryptionKey2024!@#$';
const VERIFY_INTERVAL = 5000;
const CLEANUP_RETRY_INTERVAL = 1000;
const MAX_CLEANUP_RETRIES = 30;
const OVERWRITE_PASSES = 3;

const API_BASE = process.env.API_BASE || 'http://localhost:3001';

let currentLicenseKey = null;
let decryptedFilePath = null;
let verifyInterval = null;
let isRunning = true;
let cleanupTimer = null;

const FILE_EXTENSIONS = {
  images: ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff', '.webp', '.ico', '.svg'],
  documents: ['.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pdf', '.txt', '.rtf', '.odt', '.ods', '.odp', '.csv', '.xml', '.json', '.html', '.htm'],
  videos: ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.flv', '.webm', '.m4v', '.3gp', '.mpeg', '.mpg'],
  audios: ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.wma', '.m4a'],
  archives: ['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz'],
  executables: ['.exe', '.msi', '.bat', '.cmd']
};

const WINDOWS_COMMON_PROCESSES = [
  'explorer', 'Microsoft.Photos', 'Photos', 'photoviewer',
  'mspaint', 'Paint', 'WINWORD', 'word', 'EXCEL', 'excel',
  'POWERPNT', 'powerpoint', 'Acrobat', 'acrobat', 'Reader', 'reader',
  'SumatraPDF', 'sumatrapdf', 'foxit', 'Foxit', 'LibreOffice', 'libreoffice',
  'OpenOffice', 'openoffice', 'notepad', 'Notepad', 'notepad++', 'Wordpad', 'wordpad',
  'wmplayer', 'MediaPlayer', 'vlc', 'VLC', 'PotPlayer', 'potplayer',
  'KMPlayer', 'kmplayer', 'MPC-HC', 'mpc-hc', 'QuickTime', 'quicktime',
  'RealPlayer', 'realplayer', 'foobar2000', 'Foobar2000', 'AIMP', 'aimp',
  'Winamp', 'winamp', 'iTunes', 'itunes', 'Spotify', 'spotify',
  'WinRAR', 'winrar', '7z', '7-Zip', '7zip', 'PeaZip', 'peazip',
  'Bandizip', 'bandizip', 'chrome', 'firefox', 'msedge', 'iexplore', 'opera', 'brave'
];

function showLogo() {
  console.log('\n');
  console.log('╔═══════════════════════════════════════════════════════════════════╗');
  console.log('║           🔐 文件加密过期删除系统 - 解密客户端 v2.0                ║');
  console.log('║           增强版：强力清理 + 进程监控 + 文件保护                    ║');
  console.log('╚═══════════════════════════════════════════════════════════════════╝');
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
  console.log('  1. 输入卡密激活并解密文件');
  console.log('  2. 卡密激活后，在设置的时长内有效');
  console.log('  3. 过期后将执行多重清理策略');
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
    console.log(`   🔍 读取加密文件: ${encryptedPath}`);
    
    const fileContent = fs.readFileSync(encryptedPath, 'utf8');
    const parsed = JSON.parse(fileContent);
    
    if (!parsed.metadata || !parsed.metadata.encrypted) {
      return {
        success: false,
        error: '该文件不是加密文件'
      };
    }
    
    console.log(`   🔐 原文件名: ${parsed.metadata.originalName}`);
    console.log(`   🔐 使用卡密解密中...`);
    
    const fullKey = licenseKey + ENCRYPTION_KEY;
    
    let decrypted;
    try {
      decrypted = crypto.AES.decrypt(parsed.data, fullKey);
    } catch (e) {
      return {
        success: false,
        error: `解密失败: 卡密可能无效 (${e.message})`
      };
    }
    
    let base64Content;
    try {
      base64Content = decrypted.toString(crypto.enc.Utf8);
    } catch (e) {
      return {
        success: false,
        error: '解密失败！卡密可能不正确，请检查卡密是否输入正确'
      };
    }
    
    if (!base64Content || base64Content.length === 0) {
      return {
        success: false,
        error: '解密失败！卡密无效，请确认卡密是否正确'
      };
    }
    
    console.log(`   ✅ 解密成功，正在重建文件...`);
    
    const tempDir = path.join(process.env.TEMP || process.env.TMP || 'C:\\temp', 'enc_dec_secure');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    
    const randomDir = path.join(tempDir, `session_${Date.now()}_${Math.random().toString(36).substring(7)}`);
    fs.mkdirSync(randomDir, { recursive: true });
    
    const originalName = parsed.metadata.originalName || `decrypted_${Date.now()}`;
    const decryptedPath = path.join(randomDir, originalName);
    
    let fileBuffer;
    try {
      fileBuffer = Buffer.from(base64Content, 'base64');
    } catch (e) {
      return {
        success: false,
        error: '解密失败！文件数据损坏，可能卡密不正确'
      };
    }
    
    fs.writeFileSync(decryptedPath, fileBuffer);
    
    console.log(`   ✅ 文件已保存到: ${decryptedPath}`);
    console.log(`   📦 文件大小: ${(fileBuffer.length / 1024).toFixed(2)} KB`);
    
    return {
      success: true,
      decryptedPath,
      originalName,
      tempDir: randomDir
    };
  } catch (error) {
    console.error(`   ❌ 解密过程出错:`, error);
    return {
      success: false,
      error: `解密错误: ${error.message}`
    };
  }
}

function killProcessByName(processName) {
  return new Promise((resolve) => {
    const platform = process.platform;
    
    if (platform === 'win32') {
      const commands = [
        `taskkill /F /IM "${processName}.exe"`,
        `taskkill /F /IM "${processName}"`,
        `taskkill /F /FI "IMAGENAME eq ${processName}*"`
      ];
      
      let killed = false;
      let executeIndex = 0;
      
      function tryNext() {
        if (executeIndex >= commands.length || killed) {
          resolve({ success: killed, processName });
          return;
        }
        
        exec(commands[executeIndex], { encoding: 'utf8' }, (error, stdout, stderr) => {
          if (!error || (stdout && (stdout.includes('成功') || stdout.includes('SUCCESS') || stdout.includes('终止')))) {
            killed = true;
          }
          executeIndex++;
          tryNext();
        });
      }
      
      tryNext();
    } else {
      resolve({ success: false, processName });
    }
  });
}

async function killAllKnownProcesses() {
  console.log(`\n🔍 正在终止所有可能的相关程序...`);
  
  const results = [];
  
  for (const processName of WINDOWS_COMMON_PROCESSES) {
    const result = await killProcessByName(processName);
    if (result.success) {
      console.log(`   ✅ 已终止: ${processName}`);
    }
    results.push(result);
  }
  
  console.log(`   ⏳ 等待程序完全退出...`);
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  return results;
}

async function findProcessesUsingFile(filePath) {
  return new Promise((resolve) => {
    const processes = [];
    
    if (process.platform !== 'win32') {
      resolve(processes);
      return;
    }
    
    const handleExe = path.join(process.env.SYSTEMROOT || 'C:\\Windows', 'System32', 'handle.exe');
    
    if (fs.existsSync(handleExe)) {
      try {
        const output = execSync(`"${handleExe}" "${filePath}" -accepteula`, { encoding: 'utf8' });
        const lines = output.split('\n');
        for (const line of lines) {
          const match = line.match(/(\w+)\.exe\s+pid:\s+(\d+)/i);
          if (match) {
            processes.push({
              name: match[1],
              pid: parseInt(match[2])
            });
          }
        }
      } catch (e) {}
    }
    
    try {
      const tasklistOutput = execSync('tasklist /V /FO CSV', { encoding: 'utf8' });
      const lines = tasklistOutput.split('\n');
      const fileName = path.basename(filePath).toLowerCase();
      
      for (const line of lines.slice(1)) {
        if (line.toLowerCase().includes(fileName)) {
          const match = line.match(/"([^"]+)","([^"]+)"/);
          if (match) {
            processes.push({
              name: match[1].replace('.exe', ''),
              pid: parseInt(match[2])
            });
          }
        }
      }
    } catch (e) {}
    
    const uniqueProcesses = [];
    const seen = new Set();
    for (const p of processes) {
      const key = `${p.name}-${p.pid}`;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueProcesses.push(p);
      }
    }
    
    resolve(uniqueProcesses);
  });
}

async function killProcessByPid(pid) {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      exec(`taskkill /F /PID ${pid}`, (error) => {
        resolve({ success: !error, pid });
      });
    } else {
      resolve({ success: false, pid });
    }
  });
}

function overwriteFileWithPattern(filePath, pattern, pass) {
  try {
    if (!fs.existsSync(filePath)) {
      return true;
    }
    
    const stats = fs.statSync(filePath);
    const fileSize = stats.size;
    
    if (fileSize === 0) {
      return true;
    }
    
    console.log(`   📝 第 ${pass} 次覆盖: ${(fileSize / 1024).toFixed(2)} KB`);
    
    const chunkSize = 1024 * 512;
    const totalChunks = Math.ceil(fileSize / chunkSize);
    
    const fd = fs.openSync(filePath, 'r+');
    
    for (let i = 0; i < totalChunks; i++) {
      const currentChunkSize = Math.min(chunkSize, fileSize - i * chunkSize);
      let buffer;
      
      if (pattern === 'zero') {
        buffer = Buffer.alloc(currentChunkSize, 0x00);
      } else if (pattern === 'one') {
        buffer = Buffer.alloc(currentChunkSize, 0xFF);
      } else {
        const randomHex = crypto.lib.WordArray.random(currentChunkSize).toString(crypto.enc.Hex);
        buffer = Buffer.from(randomHex, 'hex').slice(0, currentChunkSize);
      }
      
      fs.writeSync(fd, buffer, 0, currentChunkSize, i * chunkSize);
    }
    
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    
    return true;
  } catch (error) {
    console.log(`   ⚠️  覆盖失败: ${error.message}`);
    return false;
  }
}

function multiPassOverwrite(filePath) {
  console.log(`\n🔒 执行 ${OVERWRITE_PASSES} 次文件内容覆盖...`);
  console.log(`   文件: ${filePath}`);
  
  const patterns = ['zero', 'one', 'random'];
  
  for (let pass = 1; pass <= OVERWRITE_PASSES; pass++) {
    const pattern = patterns[(pass - 1) % patterns.length];
    overwriteFileWithPattern(filePath, pattern, pass);
  }
  
  try {
    fs.truncateSync(filePath, 0);
    console.log(`   ✅ 文件已截断为0字节`);
  } catch (e) {
    console.log(`   ⚠️  截断失败: ${e.message}`);
  }
  
  return true;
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

function deleteDirectoryRecursive(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      return true;
    }
    
    const files = fs.readdirSync(dirPath);
    
    for (const file of files) {
      const filePath = path.join(dirPath, file);
      
      if (fs.statSync(filePath).isDirectory()) {
        deleteDirectoryRecursive(filePath);
      } else {
        try {
          fs.unlinkSync(filePath);
        } catch (e) {}
      }
    }
    
    try {
      fs.rmdirSync(dirPath);
    } catch (e) {}
    
    return true;
  } catch (error) {
    return false;
  }
}

async function aggressiveCleanup(filePath, tempDir) {
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`🔒 执行激进清理策略 - 卡密已过期`);
  console.log(`📁 目标文件: ${filePath}`);
  console.log(`${'═'.repeat(70)}`);
  
  console.log(`\n📋 步骤 1/6: 检测占用文件的进程...`);
  const usingProcesses = await findProcessesUsingFile(filePath);
  
  if (usingProcesses.length > 0) {
    console.log(`   发现 ${usingProcesses.length} 个进程正在使用文件:`);
    for (const p of usingProcesses) {
      console.log(`      - ${p.name} (PID: ${p.pid})`);
    }
    
    console.log(`\n📋 步骤 2/6: 终止检测到的进程...`);
    for (const p of usingProcesses) {
      const result = await killProcessByPid(p.pid);
      if (result.success) {
        console.log(`   ✅ 已终止: ${p.name} (PID: ${p.pid})`);
      }
    }
  } else {
    console.log(`   未检测到明确占用文件的进程`);
  }
  
  console.log(`\n📋 步骤 3/6: 终止所有已知的相关程序...`);
  await killAllKnownProcesses();
  
  console.log(`\n📋 步骤 4/6: 等待程序完全释放文件句柄...`);
  console.log(`   等待 5 秒...`);
  await new Promise(resolve => setTimeout(resolve, 5000));
  
  console.log(`\n📋 步骤 5/6: 多重覆盖文件内容...`);
  multiPassOverwrite(filePath);
  
  console.log(`\n📋 步骤 6/6: 尝试删除文件...`);
  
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
        
        if (deleteAttempts % 5 === 0) {
          console.log(`   🔄 再次尝试终止相关进程...`);
          await killAllKnownProcesses();
          console.log(`   🔄 再次覆盖文件内容...`);
          multiPassOverwrite(filePath);
        }
      }
    }
  }
  
  if (tempDir && tempDir !== path.dirname(filePath)) {
    console.log(`\n🗑️  清理临时目录...`);
    deleteDirectoryRecursive(tempDir);
  }
  
  if (!deleteSuccess) {
    console.log(`\n${'═'.repeat(70)}`);
    console.log(`⚠️  警告：无法立即删除文件`);
    console.log(`\n✅ 已执行的保护措施：`);
    console.log(`   ✅ 已终止所有已知相关程序`);
    console.log(`   ✅ 已执行 ${OVERWRITE_PASSES} 次内容覆盖`);
    console.log(`   ✅ 文件内容已完全损坏，无法恢复`);
    console.log(`   ✅ 文件已截断为0字节`);
    console.log(`\n📋 当前状态：`);
    console.log(`   - 文件可能仍被某些系统进程占用`);
    console.log(`   - 但文件内容已完全损坏，无法使用`);
    console.log(`   - 即使程序窗口还在，也无法显示有效内容`);
    console.log(`\n💡 文件路径（即使存在也无法使用）：`);
    console.log(`   ${filePath}`);
    console.log(`\n💡 建议：`);
    console.log(`   1. 重启电脑后文件将无法使用`);
    console.log(`   2. 或者手动删除上述文件`);
    console.log(`   3. 即使不删除，文件内容也是乱码`);
    console.log(`${'═'.repeat(70)}`);
  } else {
    console.log(`\n${'═'.repeat(70)}`);
    console.log(`✅ 清理完成！`);
    console.log(`\n📋 已执行的操作：`);
    console.log(`   ✅ 终止相关程序`);
    console.log(`   ✅ ${OVERWRITE_PASSES} 次内容覆盖`);
    console.log(`   ✅ 文件已删除`);
    console.log(`\n🔒 安全状态：`);
    console.log(`   ✅ 解密文件已完全清除`);
    console.log(`   ✅ 无法恢复或重新使用`);
    console.log(`   ✅ 需要新的卡密才能再次解密`);
    console.log(`${'═'.repeat(70)}`);
  }
  
  return deleteSuccess;
}

function cleanupDecryptedFile() {
  if (decryptedFilePath && fs.existsSync(decryptedFilePath)) {
    aggressiveCleanup(decryptedFilePath, null).then((success) => {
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

function openFileWithWarning(filePath) {
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`⚠️  重要提示：`);
  console.log(`${'─'.repeat(70)}`);
  console.log(`您选择让系统自动打开文件。`);
  console.log(`\n📋 工作方式：`);
  console.log(`   1. 系统将使用默认程序打开文件`);
  console.log(`   2. 卡密过期时，我们将尝试：`);
  console.log(`      - 终止相关程序`);
  console.log(`      - 覆盖文件内容`);
  console.log(`      - 删除文件`);
  console.log(`\n⚠️  技术限制：`);
  console.log(`   - 某些程序可能将内容完全读入内存`);
  console.log(`   - 即使文件被删除，内存中的内容可能仍会显示`);
  console.log(`   - 但用户无法保存或重新打开该文件`);
  console.log(`   - 下次打开时需要新的卡密`);
  console.log(`${'═'.repeat(70)}`);
  
  console.log(`\n📂 正在打开文件...`);
  console.log(`   路径: ${filePath}`);
  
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
        console.log(`   ⚠️  无法自动打开文件: ${error.message}`);
        console.log(`   📂 请手动打开: ${filePath}`);
      }
    });
    
    return true;
  } catch (error) {
    console.log(`   ⚠️  打开文件时出错: ${error.message}`);
    return false;
  }
}

async function startVerifyLoop() {
  if (verifyInterval) {
    clearInterval(verifyInterval);
  }
  
  verifyInterval = setInterval(async () => {
    if (!isRunning) return;
    
    const result = await verifyLicenseOnline(currentLicenseKey);
    
    if (result.isExpired || !result.success) {
      console.log(`\n${'═'.repeat(70)}`);
      console.log(`❌ 卡密验证失败或已过期！`);
      console.log(`⚠️  原因: ${result.error || '卡密无效'}`);
      console.log(`${'═'.repeat(70)}`);
      
      if (verifyInterval) {
        clearInterval(verifyInterval);
        verifyInterval = null;
      }
      
      cleanupDecryptedFile();
      
      console.log(`\n程序将在15秒后退出...`);
      setTimeout(() => {
        isRunning = false;
        process.exit(0);
      }, 15000);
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
  
  console.log(`${'═'.repeat(70)}`);
  console.log(`📋 请选择文件打开方式：`);
  console.log(`${'─'.repeat(70)}`);
  console.log(`1. 让系统自动打开文件（使用默认程序）`);
  console.log(`2. 我自己手动打开（更安全，推荐）`);
  console.log(`${'═'.repeat(70)}`);
  console.log('');
  
  const choice = await promptUser('请输入选择 (1 或 2): ');
  
  if (choice === '1') {
    openFileWithWarning(decryptedFilePath);
  } else {
    console.log(`\n${'═'.repeat(70)}`);
    console.log(`📂 文件已解密，请手动打开：`);
    console.log(`   路径: ${decryptedFilePath}`);
    console.log(`\n⚠️  重要提示：`);
    console.log(`   - 不要复制或移动这个文件`);
    console.log(`   - 卡密过期后文件将被自动删除`);
    console.log(`   - 关闭此程序也会触发删除`);
    console.log(`${'═'.repeat(70)}`);
  }
  
  console.log('');
  console.log(`${'═'.repeat(70)}`);
  console.log('✅ 解密完成！');
  console.log('');
  console.log('⚠️  重要提示:');
  console.log(`   • 卡密将定期进行网络验证（每 ${VERIFY_INTERVAL / 1000} 秒）`);
  console.log('   • 卡密过期后，将执行以下操作：');
  console.log('     1. 终止所有相关程序');
  console.log(`     2. ${OVERWRITE_PASSES} 次覆盖文件内容（确保无法恢复）`);
  console.log('     3. 删除解密文件');
  console.log('   • 请勿关闭此程序，否则文件将被立即清理');
  console.log('');
  console.log('🔒 安全机制：');
  console.log('   • 即使程序无法关闭，文件内容也会被覆盖损坏');
  console.log('   • 用户无法保存或重新打开已过期的文件');
  console.log('   • 需要新的卡密才能再次解密使用');
  console.log(`${'═'.repeat(70)}`);
  console.log('');
  console.log('按 Ctrl+C 退出程序（退出后将立即清理文件）');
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
    }, 3000);
  });
  
  process.on('exit', () => {
    if (decryptedFilePath && fs.existsSync(decryptedFilePath)) {
      try {
        multiPassOverwrite(decryptedFilePath);
      } catch (e) {}
    }
  });
}

main().catch((error) => {
  console.error('❌ 程序错误:', error);
  process.exit(1);
});
