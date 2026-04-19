const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const cryptoUtils = require('./utils/crypto');
const licenseUtils = require('./utils/license');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const UPLOAD_DIR = path.join(__dirname, 'uploads');
const ENCRYPTED_DIR = path.join(__dirname, 'encrypted');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
if (!fs.existsSync(ENCRYPTED_DIR)) {
  fs.mkdirSync(ENCRYPTED_DIR, { recursive: true });
}

licenseUtils.initDataStore();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueName = uuidv4() + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({ storage });

app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.post('/api/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: '请选择要上传的文件'
      });
    }
    
    const durationMinutes = parseInt(req.body.durationMinutes) || 60;
    const fileId = uuidv4();
    const originalName = req.file.originalname;
    const uploadedPath = req.file.path;
    
    const licenseKey = licenseUtils.createLicense(fileId, durationMinutes);
    
    const encryptedFileName = `${fileId}.encrypted`;
    const encryptedPath = path.join(ENCRYPTED_DIR, encryptedFileName);
    
    const encryptSuccess = cryptoUtils.encryptFile(uploadedPath, encryptedPath, licenseKey);
    
    if (!encryptSuccess) {
      fs.unlinkSync(uploadedPath);
      return res.status(500).json({
        success: false,
        error: '文件加密失败'
      });
    }
    
    fs.unlinkSync(uploadedPath);
    
    res.json({
      success: true,
      data: {
        fileId,
        originalName,
        licenseKey,
        durationMinutes,
        downloadUrl: `/api/download/${fileId}`
      }
    });
  } catch (error) {
    console.error('上传文件时出错:', error);
    res.status(500).json({
      success: false,
      error: '服务器内部错误'
    });
  }
});

app.get('/api/download/:fileId', (req, res) => {
  try {
    const fileId = req.params.fileId;
    const encryptedFileName = `${fileId}.encrypted`;
    const encryptedPath = path.join(ENCRYPTED_DIR, encryptedFileName);
    
    if (!fs.existsSync(encryptedPath)) {
      return res.status(404).json({
        success: false,
        error: '文件不存在'
      });
    }
    
    const license = licenseUtils.getFileLicenses(fileId)[0];
    const originalName = license ? `${path.basename(license.licenseKey)}.enc` : `${fileId}.enc`;
    
    res.download(encryptedPath, originalName, (err) => {
      if (err) {
        console.error('下载文件时出错:', err);
        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            error: '下载文件失败'
          });
        }
      }
    });
  } catch (error) {
    console.error('下载文件时出错:', error);
    res.status(500).json({
      success: false,
      error: '服务器内部错误'
    });
  }
});

app.post('/api/license/activate', (req, res) => {
  try {
    const { licenseKey } = req.body;
    
    if (!licenseKey) {
      return res.status(400).json({
        success: false,
        error: '请提供卡密'
      });
    }
    
    const result = licenseUtils.activateLicense(licenseKey);
    res.json(result);
  } catch (error) {
    console.error('激活卡密时出错:', error);
    res.status(500).json({
      success: false,
      error: '服务器内部错误'
    });
  }
});

app.post('/api/license/verify', (req, res) => {
  try {
    const { licenseKey } = req.body;
    
    if (!licenseKey) {
      return res.status(400).json({
        success: false,
        error: '请提供卡密',
        isExpired: true
      });
    }
    
    const result = licenseUtils.verifyLicense(licenseKey);
    res.json(result);
  } catch (error) {
    console.error('验证卡密时出错:', error);
    res.status(500).json({
      success: false,
      error: '服务器内部错误',
      isExpired: true
    });
  }
});

app.post('/api/license/create', (req, res) => {
  try {
    const { fileId, durationMinutes } = req.body;
    
    if (!fileId) {
      return res.status(400).json({
        success: false,
        error: '请提供文件ID'
      });
    }
    
    const licenseKey = licenseUtils.createLicense(fileId, durationMinutes || 60);
    
    res.json({
      success: true,
      licenseKey
    });
  } catch (error) {
    console.error('创建卡密时出错:', error);
    res.status(500).json({
      success: false,
      error: '服务器内部错误'
    });
  }
});

app.get('/api/file/:fileId', (req, res) => {
  try {
    const fileId = req.params.fileId;
    const licenses = licenseUtils.getFileLicenses(fileId);
    
    if (licenses.length === 0) {
      return res.status(404).json({
        success: false,
        error: '文件不存在'
      });
    }
    
    res.json({
      success: true,
      data: {
        fileId,
        licenses
      }
    });
  } catch (error) {
    console.error('获取文件信息时出错:', error);
    res.status(500).json({
      success: false,
      error: '服务器内部错误'
    });
  }
});

app.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
  console.log(`请访问 http://localhost:${PORT} 开始使用`);
});
