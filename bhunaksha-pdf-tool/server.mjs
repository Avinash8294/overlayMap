import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4545;
const OUTPUT_DIR = path.join(__dirname, 'output');
const JSPDF_PATH = path.resolve(__dirname, '../node_modules/jspdf/dist/jspdf.umd.min.js');
const HTML_PATH = path.join(__dirname, 'index.html');

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);

  try {
    // 1. Main UI
    if (req.method === 'GET' && reqUrl.pathname === '/') {
      const html = fs.readFileSync(HTML_PATH, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    // 2. Serve local jsPDF UMD bundle
    if (req.method === 'GET' && reqUrl.pathname === '/vendor/jspdf.umd.min.js') {
      const js = fs.readFileSync(JSPDF_PATH);
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(js);
      return;
    }

    // 3. CORS-free WMS proxy strictly for bhunaksha.bihar.gov.in
    if (req.method === 'GET' && reqUrl.pathname === '/api/proxy') {
      const target = reqUrl.searchParams.get('url');
      if (!target) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Missing url param');
        return;
      }
      const parsed = new URL(target);
      if (parsed.hostname !== 'bhunaksha.bihar.gov.in') {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Only bhunaksha.bihar.gov.in URLs are allowed');
        return;
      }

      const upstream = await fetch(target, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!upstream.ok) {
        res.writeHead(upstream.status, { 'Content-Type': 'text/plain' });
        res.end(`Upstream returned HTTP ${upstream.status}`);
        return;
      }
      const arrayBuf = await upstream.arrayBuffer();
      const ct = upstream.headers.get('content-type') || 'image/png';
      res.writeHead(200, {
        'Content-Type': ct,
        'Cache-Control': 'no-store',
      });
      res.end(Buffer.from(arrayBuf));
      return;
    }

    // 4. Save generated PDF to output/ folder
    if (req.method === 'POST' && reqUrl.pathname === '/api/save-pdf') {
      const rawName = reqUrl.searchParams.get('name') || `bhunaksha_${Date.now()}.pdf`;
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const fileName = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const buf = Buffer.concat(chunks);
      fs.writeFileSync(path.join(OUTPUT_DIR, fileName), buf);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, fileName, size: buf.length }));
      return;
    }

    // 5. List saved PDFs
    if (req.method === 'GET' && reqUrl.pathname === '/api/outputs') {
      const files = fs
        .readdirSync(OUTPUT_DIR)
        .filter((f) => f.toLowerCase().endsWith('.pdf'))
        .map((f) => {
          const st = fs.statSync(path.join(OUTPUT_DIR, f));
          return { name: f, size: st.size, mtime: st.mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(files));
      return;
    }

    // 6. Serve a saved PDF
    if (req.method === 'GET' && reqUrl.pathname.startsWith('/output/')) {
      const fileName = path.basename(reqUrl.pathname);
      const filePath = path.join(OUTPUT_DIR, fileName);
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(String(err?.message || err));
  }
});

server.listen(PORT, () => {
  console.log(`Bhunaksha Readable PDF Tool running at http://localhost:${PORT}`);
  console.log(`Saved PDFs folder: ${OUTPUT_DIR}`);
});
