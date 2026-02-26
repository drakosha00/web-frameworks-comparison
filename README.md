# Web Game Frameworks – Practical Comparison

A browser-based media recording application built three times using **Phaser.js**, **Three.js**, and **Babylon.js**, for comparative evaluation of development effort and runtime performance.

## Project Structure

```
backend/          – Node.js/Express HTTPS server (port 3000)
phaser-app/       – Phaser.js implementation
threejs-app/      – Three.js implementation
babylon-app/      – Babylon.js implementation
shared/           – Shared media utilities
certs/            – SSL certificates (key.pem, cert.pem)
serve-https.js    – HTTPS static file server for frontends
```

## Requirements

- [Node.js](https://nodejs.org) v18+
- SSL certificates in `certs/` folder (not included in the repo — generate them locally, see below)

## Generate SSL Certificates

The `certs/` folder is excluded from the repository. You need to generate your own self-signed certificates before running the project.

Run this command from the project root (requires [OpenSSL](https://slproweb.com/products/Win32OpenSSL.html) on Windows):

```bash
mkdir certs
openssl req -x509 -newkey rsa:2048 -keyout certs/key.pem -out certs/cert.pem -days 365 -nodes -subj "/CN=localhost"
```

## Setup & Run

### 1. Install backend dependencies
```bash
cd backend
npm install
```

### 2. Start the backend
```bash
node server.js
```
Backend runs on `https://<YOUR_IP>:3000`

### 3. Serve frontends over HTTPS
Because the backend uses HTTPS, frontends must also be served over HTTPS (not opened as `file://`).
Use `serve-https.js` from the project root:

```bash
node serve-https.js 5001 phaser-app
node serve-https.js 5002 threejs-app
node serve-https.js 5003 babylon-app
```

Then open in browser:
- `https://<YOUR_IP>:5001` — Phaser.js
- `https://<YOUR_IP>:5002` — Three.js
- `https://<YOUR_IP>:5003` — Babylon.js

> On first visit the browser will warn about a self-signed certificate. Click **Advanced → Proceed** to continue.

## Change IP Address

Each frontend app connects to the backend via `BACKEND_URL` defined in `media-utils.js`.

If your machine's IP address changes, update **line 15** in each file:

| File | Line 15 |
|------|---------|
| `phaser-app/media-utils.js` | `const BACKEND_URL = "https://YOUR_IP:3000";` |
| `threejs-app/media-utils.js` | `const BACKEND_URL = "https://YOUR_IP:3000";` |
| `babylon-app/media-utils.js` | `const BACKEND_URL = "https://YOUR_IP:3000";` |
| `shared/media-utils.js` | `const BACKEND_URL = "https://YOUR_IP:3000";` |

**Example:**
```js
const BACKEND_URL = "https://192.168.1.100:3000";
```

To find your current IP address:
- Windows: run `ipconfig` in terminal → look for **IPv4 Address**

## Clone & First-Time Setup

```bash
git clone https://github.com/drakosha00/web-frameworks-comparison.git
cd web-frameworks-comparison

# Generate SSL certificates
mkdir certs
openssl req -x509 -newkey rsa:2048 -keyout certs/key.pem -out certs/cert.pem -days 365 -nodes -subj "/CN=localhost"

# Install backend dependencies
cd backend
npm install
```

## Notes

- The backend uses HTTPS — self-signed certificates may trigger a browser warning. Accept it manually on first visit.
- Uploaded videos are saved in `backend/uploads/`
- Max upload size: 50 MB
