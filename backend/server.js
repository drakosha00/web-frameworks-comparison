const express = require("express");
const multer = require("multer");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const https = require("https");

const app = express();
const PORT = 3000;

const sslOptions = {
  key: fs.readFileSync(path.join(__dirname, "../certs/key.pem")),
  cert: fs.readFileSync(path.join(__dirname, "../certs/cert.pem")),
};

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// CORS – allow all three frontends (served on different ports or file://)
app.use(cors());

// Serve uploaded files so frontends can play them back
app.use("/uploads", express.static(uploadsDir));

// Multer storage: timestamp-based unique file names
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const timestamp = Date.now();
    const base = path.basename(file.originalname, path.extname(file.originalname));
    const ext = path.extname(file.originalname) || ".webm";
    cb(null, `${base}-${timestamp}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB max
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("video/")) {
      cb(null, true);
    } else {
      cb(new Error("Only video files are accepted"));
    }
  },
});

// ── Upload endpoint (POST /upload) ──────────────────────────────────────────
app.post("/upload", (req, res) => {
  upload.single("video")(req, res, (err) => {
    if (err) {
      console.error("Upload error:", err.message);
      return res.status(400).json({ success: false, error: err.message });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, error: "No file received" });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    console.log(`Saved: ${req.file.filename} (${req.file.size} bytes)`);
    return res.json({ success: true, filename: req.file.filename, url: fileUrl });
  });
});

// ── Health check ────────────────────────────────────────────────────────────
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// ── Start ───────────────────────────────────────────────────────────────────
https.createServer(sslOptions, app).listen(PORT, "0.0.0.0", () => {
  console.log(`Backend running on https://0.0.0.0:${PORT}`);
});
