import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const keyPath = process.env.SSL_KEY;
const certPath = process.env.SSL_CERT;

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.y4m': 'video/x-yuv4mpeg'
};

function send(res, status, contentType, body) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Permissions-Policy': 'camera=(self)',
    'Referrer-Policy': 'no-referrer'
  });
  res.end(body);
}

async function handleRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    send(res, 400, 'text/plain; charset=utf-8', 'Bad Request');
    return;
  }

  if (pathname.endsWith('/')) pathname += 'index.html';

  const filePath = path.resolve(root, `.${pathname}`);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    send(res, 403, 'text/plain; charset=utf-8', 'Forbidden');
    return;
  }

  try {
    let info = await stat(filePath);
    let target = filePath;

    if (info.isDirectory()) {
      target = path.join(filePath, 'index.html');
      info = await stat(target);
    }

    if (!info.isFile()) {
      send(res, 404, 'text/plain; charset=utf-8', 'Not Found');
      return;
    }

    const body = req.method === 'HEAD' ? undefined : await readFile(target);
    const extension = path.extname(target).toLowerCase();

    send(
      res,
      200,
      mimeTypes[extension] || 'application/octet-stream',
      body
    );
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
      send(res, 404, 'text/plain; charset=utf-8', 'Not Found');
      return;
    }
    send(res, 500, 'text/plain; charset=utf-8', 'Internal Server Error');
  }
}

let server;
let protocol;

if (keyPath && certPath) {
  const [key, cert] = await Promise.all([
    readFile(path.resolve(process.cwd(), keyPath)),
    readFile(path.resolve(process.cwd(), certPath))
  ]);
  server = https.createServer({ key, cert }, handleRequest);
  protocol = 'https';
} else {
  server = http.createServer(handleRequest);
  protocol = 'http';
}

server.listen(port, host, () => {
  const shownHost = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
  console.log(`LIGHT AQUARIUM 已启动：${protocol}://${shownHost}:${port}`);

  if (protocol === 'http') {
    console.log('localhost 可直接调用摄像头；手机或其他设备需要 HTTPS。');
    console.log('设置 SSL_KEY 与 SSL_CERT 后重新启动，即可改用 HTTPS。');
  }
});
