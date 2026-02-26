const https = require("https");
const fs = require("fs");
const path = require("path");

const port = parseInt(process.argv[2]) || 5000;
const folder = process.argv[3] || "phaser-app";

const sslOptions = {
  key: fs.readFileSync(path.join(__dirname, "certs/key.pem")),
  cert: fs.readFileSync(path.join(__dirname, "certs/cert.pem")),
};

const mimeTypes = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
};

const server = https.createServer(sslOptions, (req, res) => {
  // Parse URL and remove query string
  let urlPath = req.url.split("?")[0];

  // Handle root and trailing slashes
  if (urlPath === "/" || urlPath === "") {
    urlPath = "/index.html";
  }

  // Decode URI components (handle special characters)
  try {
    urlPath = decodeURIComponent(urlPath);
  } catch (e) {
    // If decode fails, use original
  }

  let filePath = path.join(__dirname, folder, urlPath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = mimeTypes[ext] || "application/octet-stream";

  console.log(`[${folder}] Request: ${req.url} -> ${filePath}`);

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === "ENOENT") {
        console.log(`[${folder}] 404: ${filePath}`);
        res.writeHead(404);
        res.end("Not Found: " + urlPath);
      } else {
        console.log(`[${folder}] 500: ${err.message}`);
        res.writeHead(500);
        res.end("Server Error");
      }
    } else {
      res.writeHead(200, { "Content-Type": contentType });
      res.end(content);
    }
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`HTTPS server for ${folder} running on https://0.0.0.0:${port}`);
});
