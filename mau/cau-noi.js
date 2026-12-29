// Nối Văn phòng @@NGAN@@ với trạm trên VPS để dùng trên iPhone. Máy Mac tự gọi ra, không mở cổng nào.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), http = require('http'), https = require('https');
const DAY = new http.Agent({ keepAlive: true, maxSockets: 12, timeout: 45000 }), DAY_S = new https.Agent({ keepAlive: true, maxSockets: 12, timeout: 45000 });
module.exports = ({ DATA, PORT, nhatKy }) => {
  const G = path.join(DATA, 'dien-thoai'); fs.mkdirSync(G, { recursive: true, mode: 0o700 });
  const F = n => path.join(G, n), doc = (n, d) => { try { return JSON.parse(fs.readFileSync(F(n), 'utf8')); } catch { return d; } };
  const ghi = (n, o) => { fs.writeFileSync(F(n) + '.tam', JSON.stringify(o, null, 1), { mode: 0o600 }); fs.renameSync(F(n) + '.tam', F(n)); };
  if (!fs.existsSync(F('khoa-rieng.pem'))) { const k = crypto.generateKeyPairSync('ed25519'); fs.writeFileSync(F('khoa-rieng.pem'), k.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 }); fs.writeFileSync(F('khoa-cong.pem'), k.publicKey.export({ type: 'spki', format: 'pem' })); }
  const KHOA = crypto.createPrivateKey(fs.readFileSync(F('khoa-rieng.pem')));
  const tram = () => { const u = (doc('tram.json', {}).url || '').replace(/\/$/, ''); return /^https:\/\/[^/]+$|^http:\/\/127\.0\.0\.1:\d+$/.test(u) ? u : ''; };
  const bam = x => crypto.createHash('sha256').update(x).digest('hex');
  let ma = null, noi = false, loi = '';
  const CHU = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const taoMa = () => { let s = ''; while (s.length < 8) s += CHU[crypto.randomInt(CHU.length)]; ma = { s, het: Date.now() + 600000, sai: 0 }; return { ma: s.slice(0, 4) + '-' + s.slice(4), het: ma.het }; };
  const tenMay = ua => /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Điện thoại Android' : 'Trình duyệt khác';
  const thietBi = () => doc('thiet-bi.json', []);
  function ghep(v) {
    if (!ma || Date.now() > ma.het) return {};
    const a = Buffer.from(bam(String(v.ma || ''))), b = Buffer.from(bam(ma.s));
    if (!crypto.timingSafeEqual(a, b)) { if (++ma.sai >= 5) { ma = null; nhatKy('điện thoại: nhập sai mã 5 lần, đã huỷ mã'); } return {}; }
    ma = null; const banh = crypto.randomBytes(32).toString('hex'), l = thietBi(); l.push({ id: crypto.randomBytes(5).toString('hex'), ten: tenMay(String(v.may || '')), bam: bam(banh), at: Date.now(), dung: Date.now() }); ghi('thiet-bi.json', l); nhatKy('điện thoại: đã ghép một máy mới'); return { banh };
  }
  // chỉ những đường này được mở cho điện thoại; lời dặn CEO, đăng nhập máy chạy, ghép máy: chỉ làm trên Mac
  const DUOC = { GET: [/^\/canh-3d$/, /^\/api\/state$/, /^\/api\/backlog$/, /^\/api\/tasks\/[a-z0-9]+$/], POST: [/^\/api\/tasks$/, /^\/api\/tasks\/[a-z0-9]+\/(duyet|sua|huy|chaylai|luu)$/, /^\/api\/backlog\/[\w-]+\/giao$/, /^\/api\/giao-dien\/(giu|hoan-tac)$/] };
  const nhoDung = {};
  async function goi(v) {
    const l = thietBi(), h = bam(String(v.banh || '')), t = l.find(x => x.bam === h); if (!t) return { ma: 401 };
    if (Date.now() - (nhoDung[t.id] || 0) > 300000) { nhoDung[t.id] = t.dung = Date.now(); ghi('thiet-bi.json', l); }
    const u = new URL(String(v.duong || '/'), 'http://127.0.0.1'), c = v.cach === 'POST' ? 'POST' : 'GET', p = c === 'GET' && u.pathname === '/' ? '/di-dong' : u.pathname;
    if (p !== '/di-dong' && !DUOC[c].some(r => r.test(p))) return { ma: 404, noi: '{"error":"Việc này chỉ làm được trên máy Mac."}' };
    if (c === 'POST') nhatKy('điện thoại ' + t.id + ': ' + p);
    const r = await fetch(`http://127.0.0.1:${PORT}${p}${p === '/api/state' ? u.search : ''}`, { method: c, headers: c === 'POST' ? { 'Content-Type': 'application/json', 'X-VP-Token': String(v.ma || '') } : {}, body: c === 'POST' ? String(v.than || '{}') : undefined, signal: AbortSignal.timeout(15000) });
    return { ma: r.status, noi: await r.text(), loai: r.headers.get('content-type'), csp: r.headers.get('content-security-policy') || undefined };
  }
  async function gui(url, p, o, giay) {
    const b = JSON.stringify(o), t = Date.now(), n = crypto.randomBytes(16).toString('hex');
    const k = crypto.sign(null, Buffer.from(p + '\n' + t + '\n' + n + '\n' + bam(b)), KHOA).toString('base64');
    // dùng HTTP/1.1, mỗi yêu cầu một đường: fetch của Node gộp chung một đường HTTP/2 làm câu trả lời kẹt sau lượt chờ 25 giây
    return new Promise((ok, hong) => {
      const q = (url.startsWith('https:') ? https : http).request(url + p, { method: 'POST', agent: url.startsWith('https:') ? DAY_S : DAY, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b), 'x-t': String(t), 'x-n': n, 'x-k': k } }, r => {
        const m = []; r.on('data', c => m.push(c)); r.on('error', hong);
        r.on('end', () => { clearTimeout(h); if (r.statusCode !== 200) return hong(new Error('trạm trả lời ' + r.statusCode)); try { ok(JSON.parse(Buffer.concat(m))); } catch (e) { hong(e); } });
      });
      const h = setTimeout(() => q.destroy(new Error('quá giờ')), giay * 1000);
      q.on('error', e => { clearTimeout(h); hong(e); }); q.end(b);
    });
  }
  const ngu = ms => new Promise(r => setTimeout(r, ms));
  async function lam(url, v) { let d; try { d = v.loai === 'ghep' ? ghep(v) : await goi(v); } catch (e) { d = { ma: 502, noi: '{"error":"Máy Mac bận, anh thử lại."}' }; } try { await gui(url, '/cau/tra', { id: v.id, ...d }, 15); } catch (e) { nhatKy('điện thoại: không gửi được trả lời (' + e.message + ')'); } }
  async function vong(i) { let cham = 1000; for (;;) { const url = tram(); if (!url) { noi = false; await ngu(5000); continue; } try { const d = await gui(url, '/cau/lay', {}, 40); if (!noi) nhatKy('điện thoại: đã nối trạm'); noi = true; loi = ''; cham = 1000; for (const v of d.viec || []) lam(url, v); } catch (e) { if (noi) nhatKy('điện thoại: mất nối trạm (' + e.message + ')'); noi = false; loi = e.message; await ngu(cham + i * 200); cham = Math.min(cham * 2, 20000); } } }
  for (let i = 0; i < 3; i++) vong(i);
  return { trangThai: () => ({ url: tram(), noi, loi, may: thietBi().map(({ id, ten, at, dung }) => ({ id, ten, at, dung })) }), taoMa, huy: id => { ghi('thiet-bi.json', thietBi().filter(x => x.id !== id)); nhatKy('điện thoại: huỷ ghép ' + id); } };
};
