#!/usr/bin/env node
// Thử văn phòng vừa dựng: chạy bản thử (không gọi Claude thật, không tốn lượt dùng), dữ liệu tạm, cổng tạm.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import net from 'node:net'; import vm from 'node:vm'; import { spawn } from 'node:child_process';
const D = path.resolve(process.argv[2] || '.'); let loi = 0; const ok = (c, m) => { console.log((c ? 'ĐẠT  ' : 'HỎNG ') + m); if (!c) loi++; };
const con = []; (function di(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (['du-lieu', 'khong-gian'].includes(e.name) || e.name.endsWith('.app')) continue; if (e.isDirectory()) di(p); else if (!/\.png$/.test(p) && /@@[A-Z_]+@@/.test(fs.readFileSync(p, 'utf8'))) con.push(p); } })(D);
ok(!con.length, 'không còn ô trống chưa điền ' + con.join(', '));
const PORT = await new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const TAM = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-thu-')); fs.copyFileSync(path.join(D, 'cau-hinh.json'), path.join(TAM, 'c.json'));
const c = spawn(process.execPath, ['server.js'], { cwd: D, env: { ...process.env, VP_STUB: '1', VP_STUB_MS: '60', VP_PORT: String(PORT), VP_DATA: path.join(TAM, 'd'), VP_CONFIG: path.join(TAM, 'c.json') } }); let ra = ''; c.stdout.on('data', x => ra += x); c.stderr.on('data', x => ra += x);
const U = 'http://127.0.0.1:' + PORT, ngu = ms => new Promise(r => setTimeout(r, ms)), lay = p => fetch(U + p);
try {
  for (let i = 0; i < 40; i++) { try { await lay('/api/state'); break; } catch { await ngu(150); } }
  const s = await (await lay('/api/state')).json(), w = s.workspaces[0];
  ok(s.engine.stub && w.id === 'cong-ty', 'máy chủ chạy, không gian: ' + s.workspaces.map(x => x.name).join(', '));
  ok(w.staff.every(x => !x.missing), 'đủ hồ sơ nhân viên: ' + (w.staff.length - 1) + ' người, ' + (w.departments.length - 1) + ' phòng');
  let tk = ''; for (const p of ['/', '/di-dong', '/canh-3d', '/khoi-phuc']) {
    const r = await lay(p), h = await r.text(); if (p === '/') tk = (h.match(/TOKEN='([a-f0-9]+)'/) || [])[1];
    let e = ''; for (const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g)) try { new vm.Script(m[1]); } catch (x) { e = x.message; }
    ok(r.status === 200 && !e && !!r.headers.get('content-security-policy') && !/@@|__CHUNG__|__TOKEN__/.test(h), 'trang ' + p + ' ' + e);
  }
  const gui = (p, b, h = { 'X-VP-Token': tk }) => fetch(U + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
  ok((await gui('/api/tasks', {}, {})).status === 403, 'người lạ không giao được việc');
  const t = await (await gui('/api/tasks', { workspace: 'cong-ty', text: 'Việc thử: rà hạn nộp thuế quý', staff: 'ceo' })).json(); let x = t;
  for (let i = 0; i < 80 && x.status !== 'review'; i++) { await ngu(100); x = await (await lay('/api/tasks/' + t.id)).json(); }
  ok(x.status === 'review' && (x.delegates || []).length > 0 && x.delegates.every(d => d.nop), 'giao việc, CEO chia ' + (x.delegates || []).length + ' người, nộp kết quả');
  const r = await (await gui('/api/tasks/' + t.id + '/duyet', {})).json(); x = await (await lay('/api/tasks/' + t.id)).json(); ok(!r.error && x.status === 'done', 'duyệt xong (' + x.status + ')');
} catch (e) { ok(false, e.message + '\n' + ra); } finally { c.kill(); await ngu(200); fs.rmSync(TAM, { recursive: true, force: true }); }
console.log(loi ? 'CÒN ' + loi + ' LỖI' : 'TẤT CẢ ĐẠT'); process.exit(loi ? 1 : 0);
