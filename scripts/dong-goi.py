#!/usr/bin/env python3
"""Lấy bản app đang chạy -> làm sạch -> ghi vào mau/. Chỉ đọc app gốc, không chạm dữ liệu.
Dùng: python3 dong-goi.py <thư mục app> --ten "<tên công ty trong app>" --ngan <tên ngắn> [--cam <chữ cấm sót> ...]"""
import argparse, os, re, sys, unicodedata
ap = argparse.ArgumentParser(); ap.add_argument('goc'); ap.add_argument('--ten', required=True); ap.add_argument('--ngan', required=True)
ap.add_argument('--ma', default='cty', help='mã không gian công ty trong app gốc'); ap.add_argument('--mau', default='0c5230'); ap.add_argument('--cam', nargs='*', default=[])
a = ap.parse_args(); G = os.path.expanduser(a.goc); M = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mau')
nfc = lambda s: unicodedata.normalize('NFC', s)
TEP = ['server.js', 'cau-noi.js', 'giao-dien.html', 'di-dong.html', 'canh-3d.html', 'kieu-dang.css', 'tram-vps/tram.js', 'tram-vps/cong.html', 'tram-vps/manifest.json', 'nguon-app/main.swift']
def mot(t, mau, thay, f):  # mỗi chỗ sửa riêng phải khớp đúng 1 lần, sai thì dừng
    t, n = re.subn(mau, lambda m: thay, t)
    if n != 1: sys.exit(f'{f}: mẫu {mau[:50]!r} khớp {n} lần, cần đúng 1. App gốc đã đổi, xem lại dong-goi.py.')
    return t
hong = []
for f in TEP:
    t = nfc(open(os.path.join(G, f), encoding='utf8').read())
    if f == 'server.js':
        t = mot(t, r"(?m)^    'Kiến thức sẵn có \(.*$", "    config.kienThuc ? 'Kiến thức sẵn có (đọc khi cần, đừng đọc hết): ' + config.kienThuc : '',\n    'Gmail, Drive, Sheets, Lịch (nếu được cấp): nạp công cụ bằng ToolSearch từ khoá \"claude_ai\", chỉ dùng công cụ đọc. Tiết kiệm token: không lục cấu hình app, không đọc lại thứ đã có trong lời giao.',", f)
    if f == 'tram-vps/tram.js': t = mot(t, r'ví dụ GOC=https://[^\s\']+', 'ví dụ GOC=https://vanphong.example.com', f)
    if f == 'nguon-app/main.swift': t = mot(t, r'let nha = .*', 'let nha = "@@THU_MUC@@"', f).replace('Văn phòng online.app', 'Khởi động văn phòng.app').replace('127.0.0.1:4747', '127.0.0.1:@@CONG@@')
    if f == 'server.js': t = t.replace('|| 4747)', '|| @@CONG@@)')
    t = t.replace("'%s'" % a.ma, "'cong-ty'").replace(a.ten, '@@TEN@@').replace('#' + a.mau, '#@@MAU@@').replace('"%s"' % a.mau, '"@@MAU@@"')
    t = t.replace('#16804f,#0c5f3a', '#@@MAU@@,#@@MAU@@')  # nền biểu tượng không gian
    t = re.sub(r'\b%s\b' % re.escape(a.ngan), '@@NGAN@@', t)
    for c in ['/Users/', a.ten, a.mau, 'BEGIN ', '4747'] + a.cam:
        if c.lower() in t.lower(): hong.append(f'{f}: còn sót {c!r}')
    if re.search(r'\b%s\b' % re.escape(a.ngan), t): hong.append(f'{f}: còn sót tên ngắn')
    p = os.path.join(M, f); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w', encoding='utf8').write(t)
print('\n'.join(hong) or f'Sạch, đã ghi {len(TEP)} tệp vào mau/'); sys.exit(bool(hong))
