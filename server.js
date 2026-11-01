// ============================================
//  간단한 로컬 정적 서버 (Node.js)
//  실행: node server.js   →  http://localhost:5173 자동 열림
//  (이 폴더를 localhost로 제공하여 file:// 보다 빠르고 안정적으로 동작)
// ============================================

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || process.argv[2] || 5173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.map':  'application/json',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
};

function openBrowser(u) {
  if (process.env.NO_OPEN) return; // 자동 열기 비활성화 (테스트/헤드리스용)
  const cmd = process.platform === 'win32' ? `start "" "${u}"`
            : process.platform === 'darwin' ? `open "${u}"`
            : `xdg-open "${u}"`;
  exec(cmd, () => {});
}

const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, `http://${req.headers.host}`);
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    const full = path.join(ROOT, p);
    // 경로 이탈 방지
    if (!full.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.stat(full, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found: ' + p);
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(full).pipe(res);
    });
  } catch (e) {
    res.writeHead(500); res.end('error');
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`포트 ${PORT}이 이미 사용 중입니다 — 서버가 이미 실행 중일 수 있습니다.`);
    console.log(`브라우저를 엽니다: http://localhost:${PORT}`);
    openBrowser(`http://localhost:${PORT}`);
    process.exit(0);
  } else {
    console.error(e);
    process.exit(1);
  }
});

server.listen(PORT, () => {
  console.log('============================================');
  console.log(`  Macro_with_frontend 서버 실행됨`);
  console.log(`  http://localhost:${PORT}`);
  console.log(`  종료하려면 이 창을 닫거나 Ctrl+C 를 누르세요.`);
  console.log('============================================');
  openBrowser(`http://localhost:${PORT}`);
});
