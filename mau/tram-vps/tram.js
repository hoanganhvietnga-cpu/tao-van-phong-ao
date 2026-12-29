// Trạm chuyển tiếp Văn phòng @@NGAN@@. Không thư viện ngoài, không lưu dữ liệu việc, không giữ bí mật.
// iPhone <-> trạm (VPS) <-> máy Mac tự gọi ra. Chỉ máy Mac có khoá riêng mới trả lời được.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = Number(process.env.PORT || 4790), GOC = process.env.GOC || '';      // GOC = https://ten-mien (bắt buộc)
if (!/^https?:\/\/[^/]+$/.test(GOC)) { console.error('Thiếu GOC, ví dụ GOC=https://vanphong.example.com'); process.exit(1); }
const HTTPS = GOC.startsWith('https:'), CK = HTTPS ? '__Host-vp' : 'vp';
const KHOA = crypto.createPublicKey(fs.readFileSync(path.join(__dirname, 'khoa-cong.pem')));
const TINH = {};
for (const [u, f, t] of [['/manifest.json', 'manifest.json', 'application/manifest+json'], ['/icon-180.png', 'icon-180.png', 'image/png'], ['/icon-512.png', 'icon-512.png', 'image/png']]) TINH[u] = [fs.readFileSync(path.join(__dirname, f)), t];
const CONG = fs.readFileSync(path.join(__dirname, 'cong.html'), 'utf8');
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const TOI_DA = 64 * 1024, LON = 6 * 1024 * 1024;

const hang = [], cho = new Map(), dangLay = []; let thayMac = 0;       // chỉ nằm trong bộ nhớ
const macSong = () => dangLay.length > 0 || Date.now() - thayMac < 8000;
const nonce = new Map(), dem = new Map();
setInterval(() => { const n = Date.now(); for (const [k, t] of nonce) if (n - t > 300000) nonce.delete(k); for (const [k, v] of dem) if (n > v.het) dem.delete(k); }, 30000).unref();
function qua(k, max, giay) { const n = Date.now(); let v = dem.get(k); if (!v || n > v.het) dem.set(k, v = { n: 0, het: n + giay * 1000 }); return ++v.n > max; }
const ip = req => String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');

function gui(res, ma, noi, loai, them) {
  const h = { 'Content-Type': loai || 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', ...(HTTPS ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}), ...(them || {}) };
  if (res.writableEnded || res.destroyed) return; res.writeHead(ma, h); res.end(typeof noi === 'string' || Buffer.isBuffer(noi) ? noi : JSON.stringify(noi));
}
function than(req, max) { return new Promise((ok, loi) => { const p = []; let n = 0; req.on('data', c => { n += c.length; if (n > max) { loi(new Error('lon')); req.destroy(); } else p.push(c); }); req.on('end', () => ok(Buffer.concat(p))); req.on('error', loi); }); }
function dungMac(req, u, b) {
  const t = Number(req.headers['x-t']), n = String(req.headers['x-n'] || ''), k = String(req.headers['x-k'] || '');
  if (!t || Math.abs(Date.now() - t) > 120000 || !/^[a-f0-9]{32}$/.test(n) || nonce.has(n)) return false;
  const tin = Buffer.from(u + '\n' + t + '\n' + n + '\n' + crypto.createHash('sha256').update(b).digest('hex'));
  let ok = false; try { ok = crypto.verify(null, tin, KHOA, Buffer.from(k, 'base64')); } catch {} if (ok) nonce.set(n, Date.now()); return ok;
}
function phat() { while (hang.length && dangLay.length) { const l = dangLay.shift(); clearTimeout(l.h); gui(l.res, 200, { viec: hang.splice(0, 6) }); } }
function hoiMac(v) { return new Promise(ok => { const id = crypto.randomBytes(12).toString('hex'); const h = setTimeout(() => { cho.delete(id); const i = hang.findIndex(x => x.id === id); if (i >= 0) hang.splice(i, 1); ok(null); }, 20000); cho.set(id, x => { clearTimeout(h); cho.delete(id); ok(x); }); hang.push({ id, ...v }); phat(); }); }
const banh = req => { const m = String(req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(CK + '=')); const v = m ? m.slice(CK.length + 1) : ''; return /^[a-f0-9]{64}$/.test(v) ? v : ''; };
const datBanh = (v, tuoi) => `${CK}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${tuoi}${HTTPS ? '; Secure' : ''}`;
const cong = (tt) => CONG.replace('__TT__', tt);

const mc = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, GOC), p = u.pathname, i = ip(req);
    if (req.method === 'GET' && TINH[p]) return gui(res, 200, TINH[p][0], TINH[p][1], { 'Cache-Control': 'public, max-age=3600' });
    if (req.method === 'GET' && p === '/robots.txt') return gui(res, 200, 'User-agent: *\nDisallow: /\n', 'text/plain');
    if (req.method === 'GET' && p === '/song') return gui(res, 200, { tram: 'ok', mac: macSong() });
    if (req.method === 'POST' && (p === '/cau/lay' || p === '/cau/tra')) {
      if (qua('cau' + i, 3000, 60)) return gui(res, 429, {});
      const b = await than(req, p === '/cau/tra' ? LON : 1024);
      if (!dungMac(req, p, b)) return gui(res, 403, { error: 'khong hop le', gio: Date.now() });
      thayMac = Date.now();
      if (p === '/cau/tra') { const d = JSON.parse(b), f = cho.get(d.id); if (f) f(d); return gui(res, 200, { ok: 1 }); }
      const l = { res }; l.h = setTimeout(() => { const j = dangLay.indexOf(l); if (j >= 0) dangLay.splice(j, 1); gui(res, 200, { viec: [] }); }, 25000);
      res.on('close', () => { const j = dangLay.indexOf(l); if (j >= 0) { dangLay.splice(j, 1); clearTimeout(l.h); } });
      dangLay.push(l); return phat();
    }
    if (p.startsWith('/cau/')) return gui(res, 404, {});
    if (!['GET', 'POST'].includes(req.method)) return gui(res, 405, {});
    if (req.method === 'POST' && req.headers.origin !== GOC) return gui(res, 403, { error: 'Sai nguồn.' });
    if (p === '/ghep' && req.method === 'POST') {
      if (qua('g' + i, 8, 600) || qua('g*', 40, 600)) return gui(res, 429, { error: 'Thử nhiều lần quá. Anh đợi 10 phút.' });
      const ma = String(JSON.parse(await than(req, 1024)).ma || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (!macSong()) return gui(res, 503, { error: 'Máy Mac chưa bật Văn phòng @@NGAN@@.' });
      const d = await hoiMac({ loai: 'ghep', ma, may: String(req.headers['user-agent'] || '').slice(0, 200) });
      if (!d || !/^[a-f0-9]{64}$/.test(d.banh || '')) return gui(res, d ? 401 : 504, { error: d ? 'Mã không đúng hoặc đã hết hạn.' : 'Máy Mac chưa trả lời.' });
      return gui(res, 200, { ok: 1 }, null, { 'Set-Cookie': datBanh(d.banh, 34560000) });
    }
    const v = banh(req), trang = req.method === 'GET' && p === '/';
    if (!v) return trang ? gui(res, 200, cong('ghep'), 'text/html; charset=utf-8', { 'Content-Security-Policy': CSP }) : gui(res, 401, { error: 'Chưa ghép máy.' });
    if (dem.get('x' + i) && dem.get('x' + i).n > 30 && Date.now() < dem.get('x' + i).het) return gui(res, 429, { error: 'Thử nhiều lần quá.' });
    if (qua('r' + i, 600, 60) || hang.length > 60) return gui(res, 429, { error: 'Bận, anh thử lại.' });
    const b = req.method === 'POST' ? await than(req, TOI_DA) : null;
    const d = macSong() ? await hoiMac({ loai: 'goi', cach: req.method, duong: p + u.search, ma: String(req.headers['x-vp-token'] || '').slice(0, 80), than: b ? b.toString('utf8') : '', banh: v }) : null;
    if (!d) return trang ? gui(res, 200, cong('tat'), 'text/html; charset=utf-8', { 'Content-Security-Policy': CSP }) : gui(res, 503, { error: 'Máy Mac đang tắt hoặc ngủ.', tat: 1 });
    if (d.ma === 401) { qua('x' + i, 30, 600); return trang ? gui(res, 200, cong('ghep'), 'text/html; charset=utf-8', { 'Content-Security-Policy': CSP, 'Set-Cookie': datBanh('', 0) }) : gui(res, 401, { error: 'Máy này đã bị huỷ ghép.' }); }
    gui(res, Number(d.ma) || 502, String(d.noi || ''), String(d.loai || 'application/json; charset=utf-8'), { 'Content-Security-Policy': String(d.csp || "default-src 'none'"), ...(trang ? { 'Set-Cookie': datBanh(v, 34560000) } : {}) });
  } catch (e) { gui(res, e.message === 'lon' ? 413 : 400, { error: 'Yêu cầu không hợp lệ.' }); }
});
mc.requestTimeout = 60000; mc.headersTimeout = 15000; mc.keepAliveTimeout = 30000;
mc.listen(PORT, process.env.NGHE || '127.0.0.1', () => console.log('Tram Van phong @@NGAN@@: cong ' + PORT + ' cho ' + GOC));
