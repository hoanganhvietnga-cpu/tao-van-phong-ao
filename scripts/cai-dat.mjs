#!/usr/bin/env node
// Dựng một văn phòng ảo mới từ mau/. Không thư viện ngoài. Không ghi đè văn phòng đã có.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import net from 'node:net';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { parseArgs } from 'node:util';
const { values: o } = parseArgs({ options: { ten: { type: 'string' }, ngan: { type: 'string' }, 'thu-muc': { type: 'string' }, cong: { type: 'string', default: '4747' }, mau: { type: 'string', default: '0c5230' }, 'du-an': { type: 'string', default: '' }, 'gioi-thieu': { type: 'string', default: '' }, 'khong-app': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } } });
const dung = m => { console.error('DỪNG: ' + m); process.exit(1); };
if (o.help || !o.ten || !o.ngan) { console.log('Dùng: node cai-dat.mjs --ten "Công ty Mẫu" --ngan MAU [--thu-muc ~/Van-phong-ao] [--cong 4747] [--mau 0c5230] [--du-an <thư mục nhân viên được đọc>] [--gioi-thieu "..."] [--khong-app]'); process.exit(o.help ? 0 : 1); }
if (process.platform !== 'darwin') dung('Bộ này chỉ chạy trên máy Mac.');
if (+process.versions.node.split('.')[0] < 20) dung('Cần Node 20 trở lên, máy đang có ' + process.version);
const TEN = o.ten.trim().normalize('NFC'), NGAN = o.ngan.trim().normalize('NFC'), MAU = o.mau.replace('#', '').toLowerCase(), CONG = +o.cong;
if (!/^[\p{L}\p{N} .&-]{2,40}$/u.test(TEN)) dung('Tên công ty chỉ gồm chữ, số, dấu cách, . & - (2 đến 40 ký tự).');
if (!/^[\p{L}\p{N}]{1,5}$/u.test(NGAN)) dung('Tên ngắn chỉ gồm 1 đến 5 chữ hoặc số.');
if (!/^[0-9a-f]{6}$/.test(MAU)) dung('Màu là 6 ký tự hex, ví dụ 0c5230.');
if (!(CONG >= 1024 && CONG <= 65535)) dung('Cổng phải từ 1024 đến 65535.');
const mo = p => path.resolve(p.replace(/^~(?=\/|$)/, os.homedir()));
const D = mo(o['thu-muc'] || '~/Van-phong-ao'), DA = o['du-an'] ? mo(o['du-an']) : '';
if (!/^[\p{L}\p{M}\p{N}\/ ._-]+$/u.test(D)) dung('Đường dẫn thư mục có ký tự lạ.');
if (fs.existsSync(D) && fs.readdirSync(D).length) dung('Thư mục ' + D + ' đã có dữ liệu. Chọn thư mục khác, bộ cài không ghi đè.');
if (DA && !fs.existsSync(DA)) dung('Không thấy thư mục dự án ' + DA);
await new Promise((ok) => { const s = net.createServer(); s.once('error', () => dung('Cổng ' + CONG + ' đang có chương trình khác dùng, chọn --cong khác.')); s.listen(CONG, '127.0.0.1', () => s.close(ok)); });
const MA = NGAN.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^A-Za-z0-9]/g, '') || 'VP', EXEC = 'VanPhong' + MA;
const T = { TEN, NGAN, MAU, CONG: String(CONG), THU_MUC: D, EXEC, MA: MA.toLowerCase(), DU_AN: DA, GIOI_THIEU: o['gioi-thieu'].trim() || TEN };
const thay = (s, json) => s.replace(/@@([A-Z_]+)@@/g, (_, k) => { if (!(k in T)) dung('Mẫu có ô lạ ' + k); return json ? JSON.stringify(T[k]).slice(1, -1) : T[k]; });
const xml = s => s.replace(/&/g, '&amp;'), GOC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mau');
const DOI = { 'gitignore.mau': '.gitignore', 'tat.command': 'Tắt văn phòng.command', 'dang-nhap.command': 'Đăng nhập máy chạy.command' };
(function chep(d, r) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const a = path.join(d, e.name), b = path.join(D, r, DOI[e.name] || e.name);
    if (e.isDirectory()) { chep(a, path.join(r, e.name)); continue; }
    fs.mkdirSync(path.dirname(b), { recursive: true }); let s = thay(fs.readFileSync(a, 'utf8'), /\.json$/.test(e.name)); if (e.name === 'Info.plist') s = xml(s);
    fs.writeFileSync(b, s, { mode: /\.(sh|command)$/.test(e.name) ? 0o755 : 0o644 });
  }
})(GOC, '');
fs.mkdirSync(path.join(D, 'du-lieu'), { mode: 0o700, recursive: true }); fs.mkdirSync(path.join(D, 'khong-gian'), { recursive: true });
console.log('Đã dựng tệp ở ' + D);
if (!o['khong-app']) try {
  const chay = (c, a) => execFileSync(c, a, { stdio: ['ignore', 'pipe', 'pipe'] }), N = path.join(D, 'nguon-app'), A = path.join(D, 'Văn phòng ' + NGAN + '.app'), tam = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-'));
  const bo = path.join(tam, 'b.iconset'); fs.mkdirSync(bo);
  chay('swiftc', ['-O', path.join(N, 'tao-icon.swift'), '-o', path.join(tam, 'tao-icon')]); chay(path.join(tam, 'tao-icon'), [NGAN, MAU, bo, path.join(D, 'tram-vps')]);
  fs.mkdirSync(path.join(A, 'Contents/MacOS'), { recursive: true }); fs.mkdirSync(path.join(A, 'Contents/Resources'), { recursive: true });
  chay('iconutil', ['-c', 'icns', bo, '-o', path.join(A, 'Contents/Resources/bieu-tuong.icns')]);
  chay('swiftc', ['-O', path.join(N, 'main.swift'), '-o', path.join(A, 'Contents/MacOS', EXEC)]); fs.copyFileSync(path.join(N, 'Info.plist'), path.join(A, 'Contents/Info.plist'));
  chay('codesign', ['--force', '-s', '-', A]);
  chay('osacompile', ['-o', path.join(D, 'Khởi động văn phòng.app'), '-e', `do shell script "/bin/zsh " & quoted form of "${D}/mo.sh" & " > /dev/null 2>&1 &"`]);
  fs.rmSync(tam, { recursive: true, force: true }); console.log('Đã đóng app Mac: ' + path.basename(A));
} catch (e) { fs.rmSync(path.join(D, 'Văn phòng ' + NGAN + '.app'), { recursive: true, force: true }); console.log('CHƯA đóng được app Mac (' + String(e.stderr || e.message).slice(0, 300) + '). Vẫn dùng được: mo.sh sẽ mở bằng Chrome. Muốn có app thì chạy xcode-select --install rồi cài lại ở thư mục khác.'); }
console.log('Kiểm tra:  node ' + JSON.stringify(path.join(path.dirname(fileURLToPath(import.meta.url)), 'kiem-tra.mjs')) + ' ' + JSON.stringify(D));
