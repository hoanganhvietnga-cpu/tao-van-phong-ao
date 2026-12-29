// Văn phòng online – máy chủ cục bộ. Không phụ thuộc gói ngoài. Chỉ nghe 127.0.0.1.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const DATA = process.env.VP_DATA || path.join(ROOT, 'du-lieu');
const TASKS_FILE = path.join(DATA, 'viec.json');
const CONFIG_FILE = process.env.VP_CONFIG || path.join(ROOT, 'cau-hinh.json');
const PORT = Number(process.env.VP_PORT || @@CONG@@);
const STUB = process.env.VP_STUB === '1';
const TOKEN = crypto.randomBytes(18).toString('hex');
fs.mkdirSync(DATA, { recursive: true });

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, o) => { const t = f + '.tam'; fs.writeFileSync(t, JSON.stringify(o, null, 1)); fs.renameSync(t, f); };
const expand = p => (p || '').replace(/^~(?=\/|$)/, os.homedir());

let config = readJson(CONFIG_FILE, null);
if (!config) { console.error('Thiếu cau-hinh.json'); process.exit(1); }
let tasks = readJson(TASKS_FILE, []);
// Việc đang chạy dở khi máy chủ tắt → đưa về hàng chờ
for (const t of tasks) if (t.status === 'running') { for (const d of t.delegates || []) d.active = false; t.status = 'queued'; t.note = 'Máy chủ khởi động lại, việc được xếp lại hàng chờ.'; }
const save = () => writeJson(TASKS_FILE, tasks);
const saveConfig = () => writeJson(CONFIG_FILE, config);

// ---------- Nhân sự ----------
function agentFileInfo(name) {
  try {
    const t = fs.readFileSync(path.join(os.homedir(), '.claude', 'agents', name + '.md'), 'utf8');
    const m = t.match(/^description:\s*"?(.*?)"?\s*$/m);
    return { exists: true, description: m ? m[1] : '' };
  } catch { return { exists: false, description: '' }; }
}
function ceoPrompt(ws, roster) {
  return ['Em là Claude, CEO điều hành văn phòng "' + ws.name + '" của anh. Anh giao việc cho em; em chịu trách nhiệm kết quả cuối cùng.',
    ws.about ? 'Bối cảnh: ' + ws.about : '',
    'Cách làm: (1) Hiểu việc, tách thành phần việc rõ ràng. (2) Việc nhỏ, trả lời được ngay thì tự làm. (3) Việc thuộc chuyên môn của ai thì giao người đó bằng công cụ Agent với subagent_type đúng mã dưới đây; lời giao phải đủ bối cảnh, phạm vi, kết quả cần trả, vì người nhận không thấy cuộc trò chuyện này. Các phần độc lập thì giao song song trong cùng một lượt. (4) Đọc kết quả mọi người nộp, đối chiếu chéo, chỗ nào thiếu căn cứ thì giao lại hoặc ghi rõ là chưa kiểm. Số liệu, kết luận quan trọng thì nhờ kiểm soát soát lại nếu có. (5) Tổng hợp thành một báo cáo cho anh.',
    (config.ceoRules || []).length ? 'Lời dặn thường trực của anh (luôn tuân thủ):\n' + config.ceoRules.map((r, k) => (k + 1) + '. ' + r).join('\n') : '',
    config.kienThuc ? 'Kiến thức sẵn có (đọc khi cần, đừng đọc hết): ' + config.kienThuc : '',
    'Gmail, Drive, Sheets, Lịch (nếu được cấp): nạp công cụ bằng ToolSearch từ khoá "claude_ai", chỉ dùng công cụ đọc. Tiết kiệm token: không lục cấu hình app, không đọc lại thứ đã có trong lời giao.',
    'Khi anh muốn đổi cảnh 3D, màu sắc hay bố cục của chính app này mà em không thấy hướng dẫn nộp bản sửa trong lời giao: đừng bảo anh dán sang phiên khác, chỉ nhờ anh nhắn lại "sửa trên app" ngay trong việc đó.',
    'Nhân sự của văn phòng (mã – chức danh – việc):',
    ...roster.map(s => '- ' + s.id + ' – ' + s.title + ' (' + s.department + '): ' + (s.description || '').slice(0, 260)),
    'Báo cáo cho anh: dòng đầu là kết luận; sau đó kết quả chính; mục "Ai đã làm gì" (một dòng mỗi người); mục "Cần anh quyết" nếu có. Không giao quá 4 người cho một việc nếu không thật cần, để tiết kiệm token.'
  ].filter(Boolean).join('\n');
}
function staffOf(ws) {
  const out = [];
  for (const d of ws.departments || []) for (const s of d.staff || []) {
    const id = s.agent || s.id;
    const info = s.agent ? agentFileInfo(s.agent) : { exists: true, description: s.description || '' };
    out.push({ id, title: s.title, wsAllowed: true, level: s.level || 'Nhân viên', department: d.name, description: s.description || info.description, missing: !info.exists, keywords: s.keywords || [], inline: !s.agent, prompt: s.prompt, allowedTools: s.allowedTools || [] });
  }
  const roster = out.filter(s => !s.missing);
  out.unshift({ id: 'ceo', title: 'Claude – CEO', level: 'CEO', department: 'Giám đốc điều hành', description: 'Nhận mọi việc anh giao, chia việc xuống các phòng, soát và tổng hợp kết quả.', missing: false, keywords: [], inline: true, ceo: true, prompt: ceoPrompt(ws, roster), allowedTools: ['Agent', 'Task', ...new Set(roster.flatMap(s => s.allowedTools))] });
  return out;
}
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
function route(ws, text) {
  const words = x => ' ' + String(x).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}&]+/gu, ' ').trim() + ' ';
  const t = words(text); let best = null, score = 0;
  for (const s of staffOf(ws)) {
    if (s.missing) continue;
    let sc = 0; for (const k of s.keywords) if (t.includes(words(k))) sc += k.length;
    if (sc > score) { score = sc; best = s; }
  }
  return best ? best.id : (ws.defaultStaff || (staffOf(ws)[0] || {}).id);
}

// ---------- Máy chạy (Claude Code chạy ngầm) ----------
let engine = { state: 'unknown', message: '', bin: null };
function findBin() {
  if (process.env.CLAUDE_BIN && fs.existsSync(process.env.CLAUDE_BIN)) return process.env.CLAUDE_BIN;
  for (const d of (process.env.PATH || '').split(':').concat(['/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.claude/local')])) {
    const p = path.join(d, 'claude'); if (d && fs.existsSync(p)) return p;
  }
  const base = path.join(os.homedir(), 'Library/Application Support/Claude/claude-code-fixed');
  try { for (const s of fs.readdirSync(base).sort()) { const p = path.join(base, s, 'claude.app/Contents/MacOS/claude'); if (fs.existsSync(p)) return p; } } catch {}
  return null;
}
engine.bin = findBin();
if (STUB) engine = { state: 'ok', message: 'Chế độ thử giao diện (không gọi agent thật).', bin: 'stub' };
else if (!engine.bin) engine = { state: 'missing', message: 'Không tìm thấy Claude Code trên máy.', bin: null };

const running = new Map(); // id -> child
function pump() {
  if (engine.state === 'missing' || engine.state === 'login') return;
  const max = config.maxConcurrent || 2;
  for (const t of tasks) {
    if (running.size >= max) break;
    if (t.status === 'queued' && !running.has(t.id)) start(t);
  }
}
function logEv(t, kind, text) { t.log = t.log || []; t.log.push({ at: Date.now(), kind, text: String(text).slice(0, 600) }); if (t.log.length > 200) t.log.shift(); }
function finish(t, status, extra) { Object.assign(t, extra || {}); for (const d of t.delegates || []) d.active = false; t.status = status; t.endedAt = Date.now(); running.delete(t.id); save(); setTimeout(pump, 50); }

function start(t) {
  const ws = config.workspaces.find(w => w.id === t.workspace);
  const st = ws && staffOf(ws).find(s => s.id === t.staff);
  if (!ws || !st) return finish(t, 'failed', { error: 'Không tìm thấy không gian hoặc nhân sự.' });
  t.status = 'running'; t.startedAt = Date.now(); t.note = ''; t.error = '';
  logEv(t, 'bat-dau', (t.sessionId ? 'Làm tiếp theo ý anh' : 'Nhận việc') + ' – ' + st.title);
  save();
  if (STUB) return stubRun(t, st);
  const cwd = expand(ws.cwd) || path.join(ROOT, 'khong-gian', ws.id);
  fs.mkdirSync(cwd, { recursive: true });
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--model', st.ceo ? (config.ceoModel || 'opus') : (config.model || 'sonnet')];
  const inl = {}; for (const x of staffOf(ws)) if (x.inline) inl[x.id] = { description: x.description || x.title, prompt: x.prompt + '\n\n' + (config.commonRules || '') };
  args.push('--agents', JSON.stringify(inl));
  if (t.sessionId) args.push('--resume', t.sessionId);
  else {
    args.push('--agent', st.id);
  }
  const allAllow = [...(config.allowedTools || []), ...(ws.allowedTools || []), ...(st.allowedTools || [])];
  const noWeb = st.ceo && !(ws.allowedTools || []).includes('WebSearch');
  const allow = [...new Set(allAllow)].filter(x => !(noWeb && (x === 'WebSearch' || x === 'WebFetch')));
  const budget = st.ceo ? (config.maxBudgetCeoUsd || 0) : (config.maxBudgetUsd || 0);
  if (budget > 0) args.push('--max-budget-usd', String(budget));
  args.push('--permission-mode', 'dontAsk');
  if (allow.length) args.push('--allowedTools', ...allow);
  if ((config.disallowedTools || []).length) args.push('--disallowedTools', ...config.disallowedTools);
  try { writeJson(path.join(DATA, 'lenh-cuoi.json'), { at: new Date().toISOString(), staff: st.id, cwd, args: args.map(x => x.length > 300 ? x.slice(0, 300) + '…' : x) }); } catch {}
  let child;
  try { child = spawn(engine.bin, args, { cwd, env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }, stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch (e) { return finish(t, 'failed', { error: 'Không khởi động được máy chạy: ' + e.message }); }
  running.set(t.id, child);
  // giữ máy không tự ngủ khi việc đang chạy; tự thoát khi việc xong
  if (child.pid) { try { const cf = spawn('/usr/bin/caffeinate', ['-i', '-w', String(child.pid)], { stdio: 'ignore' }); cf.on('error', () => {}); } catch {} }
  const limit = (config.timeoutMinutes || 15) * (st.ceo ? 3 : 1) * 60000;
  const timer = setTimeout(() => { if (running.get(t.id) === child) { running.delete(t.id); try { child.kill(); } catch {} logEv(t, 'loi', 'Quá thời gian'); for (const d of t.delegates || []) d.active = false; t.status = 'failed'; t.endedAt = Date.now(); t.error = 'Việc chạy quá ' + (limit / 60000) + ' phút nên em dừng. Nếu là việc đầu tiên của @@TEN@@, macOS có thể đang hỏi quyền đọc thư mục Documents: anh bấm cho phép rồi chạy lại.'; save(); pump(); } }, limit);
  child.on('close', () => clearTimeout(timer));
  const prompt = t.sessionId ? (t.pendingNote || 'Việc bị ngắt giữa chừng. Em xem lại phần đã làm, làm nốt rồi nộp báo cáo đầy đủ cho anh.') : buildPrompt(t, ws);
  t.pendingNote = '';
  child.stdin.end(prompt);
  let buf = '', err = '', result = null;
  child.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let ev; try { ev = JSON.parse(line); } catch { continue; }
      nhanTin(t, ws, st, ev);
      if (ev.type === 'result') result = ev;
    }
  });
  child.stderr.on('data', d => { err += d; });
  child.on('error', e => finish(t, 'failed', { error: e.message }));
  child.on('close', code => {
    if (!running.has(t.id)) return; // đã huỷ
    const text = result && typeof result.result === 'string' ? result.result : '';
    if (/Not logged in|Please run \/login/i.test(text + err)) {
      engine.state = 'login'; engine.message = 'Máy chạy chưa đăng nhập Claude. Mở Terminal, gõ lệnh đăng nhập một lần rồi bấm "Thử lại".';
      logEv(t, 'loi', 'Máy chạy chưa đăng nhập'); t.status = 'queued'; t.sessionId = t.sessionId && t.result ? t.sessionId : null; running.delete(t.id); save(); return;
    }
    engine.state = 'ok'; engine.message = '';
    const u = (result && result.usage) || {};
    const usage = { in: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), out: u.output_tokens || 0, cost: (result && result.total_cost_usd) || 0, turns: (result && result.num_turns) || 0 };
    t.usage = t.usage ? { in: t.usage.in + usage.in, out: t.usage.out + usage.out, cost: t.usage.cost + usage.cost, turns: t.usage.turns + usage.turns } : usage;
    const denied = (result && result.permission_denials || []).map(d => d.tool_name).filter(Boolean);
    const den = [...new Set([...denied, ...(t.denied || [])])]; delete t._tools;
    if (den.length) { t.denied = den; logEv(t, 'chan', 'Bị chặn (không có quyền): ' + den.map(x => x.startsWith('mcp__') ? x.split('__').slice(1).join(' ') : x).join(', ')); }
    if (!result || result.is_error || code !== 0 && !text) {
      logEv(t, 'loi', text || err.slice(-400) || (result && result.subtype) || ('Mã thoát ' + code));
      return finish(t, 'failed', { error: (text || err.slice(-400) || (result && result.subtype) || 'Máy chạy dừng bất thường (mã ' + code + ').').slice(0, 1500) });
    }
    nopBai(t, text);
  });
}
// ---------- Theo dõi ai đang làm, ai đã nộp ----------
const tenNV = (ws, id) => (staffOf(ws).find(x => x.id === id) || {}).title || id;
const chuCua = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => typeof x === 'string' ? x : x && x.text || '').join('\n') : '';
function xongPhan(t, ws, toolId, ok) { // gọi nhiều lần cho cùng một người vẫn chỉ ghi một lần
  const d = (t.delegates || []).find(x => x.id === toolId); if (!d || !d.active) return;
  d.active = false; d.nop = !!ok; d.endedAt = Date.now();
  logEv(t, ok ? 'nop' : 'noi', tenNV(ws, d.staff) + (ok ? ' nộp kết quả cho CEO' : ' chưa làm xong phần việc được giao.')); save();
}
function tinXong(t, ws, x) { // tin báo người làm ngầm đã xong, dạng chữ
  for (const m of String(x).matchAll(/<task-notification>[\s\S]*?<\/task-notification>/g)) {
    const id = (m[0].match(/<tool-use-id>([^<]+)</) || [])[1], tt = (m[0].match(/<status>([^<]+)</) || [])[1];
    if (id && tt) xongPhan(t, ws, id, tt === 'completed');
  }
}
function nhanTin(t, ws, st, ev) {
  if (ev.session_id && !t.sessionId) t.sessionId = ev.session_id;
  if (ev.type === 'system') {
    if (ev.subtype === 'init') { try { writeJson(path.join(DATA, 'he-thong.json'), { at: new Date().toISOString(), workspace: ws.id, staff: st.id, tools: ev.tools, mcp_servers: ev.mcp_servers, skills: ev.skills, slash_commands: ev.slash_commands, agents: ev.agents, model: ev.model, permissionMode: ev.permissionMode }); } catch {} }
    if (ev.subtype === 'task_notification' && ev.tool_use_id && ev.status) xongPhan(t, ws, ev.tool_use_id, ev.status === 'completed');
    return;
  }
  const nd = ev.message && ev.message.content; if (!nd) return;
  if (ev.type === 'assistant' && Array.isArray(nd)) {
    for (const c of nd) {
      if (c.type === 'text' && c.text.trim()) logEv(t, 'noi', c.text.trim());
      if (c.type !== 'tool_use') continue;
      if ((c.name === 'Agent' || c.name === 'Task') && c.input && c.input.subagent_type) {
        t.delegates = t.delegates || [];
        if (!t.delegates.some(x => x.id === c.id)) { t.delegates.push({ id: c.id, staff: c.input.subagent_type, desc: String(c.input.description || '').slice(0, 80), active: true, at: Date.now() }); logEv(t, 'giao', 'Giao ' + tenNV(ws, c.input.subagent_type) + ': ' + (c.input.description || '')); }
      } else logEv(t, 'cong-cu', toolLabel(c));
      t._tools = t._tools || {}; t._tools[c.id] = c.name;
    }
    save();
  } else if (ev.type === 'user') {
    if (typeof nd === 'string') return tinXong(t, ws, nd);
    for (const c of nd) {
      if (c.type === 'text') tinXong(t, ws, c.text);
      if (c.type !== 'tool_result') continue;
      const tx = chuCua(c.content);
      if (c.is_error && /permission|not allowed|denied|haven't granted|requires approval/i.test(tx)) { t.denials = (t.denials || 0) + 1; const nm = t._tools && t._tools[c.tool_use_id]; if (nm) t.denied = [...new Set([...(t.denied || []), nm])].slice(0, 20); }
      // "đã bắt đầu làm ngầm" chưa phải là nộp; đợi tin làm xong
      const ngam = /^Async agent launched/.test(tx.trim()) || (ev.tool_use_result && ev.tool_use_result.status === 'async_launched');
      if (!ngam) xongPhan(t, ws, c.tool_use_id, !c.is_error);
    }
  }
}
function toolLabel(c) {
  const i = c.input || {}; const n = c.name || '';
  const hint = i.file_path || i.path || i.pattern || i.query || i.url || i.command || i.description || i.title || i.spreadsheetId || i.fileId || '';
  const nice = n.startsWith('mcp__') ? n.split('__').slice(2).join(' ') : n;
  return nice + (hint ? ': ' + String(hint).slice(0, 140) : '');
}
function buildPrompt(t, ws) {
  return [
    'VIỆC ANH GIAO (qua app Văn phòng online, không gian "' + ws.name + '"):',
    t.text,
    t.links && t.links.length ? '\nLink/tệp anh gửi kèm:\n' + t.links.map(l => '- ' + l).join('\n') : '',
    '\nCách trả kết quả: tiếng Việt, gọi anh xưng em. Dòng đầu là kết luận. Sau đó chi tiết ngắn gọn, số kiểm, nguồn đã đọc (tên file/tab/trang, giờ đọc). Cuối cùng mục "Cần anh quyết" nếu có. Không chắc thì nói không chắc.',
    'Em đang chạy ngầm, không hỏi lại anh được trong lúc làm: thiếu thông tin thì nêu giả định hoặc dừng và ghi rõ đang thiếu gì.',
    'Viết như báo cáo công việc cho giám đốc: dùng lời thường, không dùng từ chuyên ngành IT, không nêu tên công cụ, lệnh, mã file, đường dẫn, token hay cấu hình. Nguồn ghi bằng tên tài liệu, tên bảng, thư ngày nào. Chỗ chưa xem được thì nói "em chưa xem được …" và cần anh làm gì.',
    t.suaApp ? NHAC_SUA : '',
    'Không gửi tin, email, bài đăng; không sửa dữ liệu của người khác. Thứ gì cần gửi ra ngoài thì soạn thành bản nháp trong kết quả để anh duyệt.'
  ].filter(Boolean).join('\n');
}
function stubRun(t, st) { // thử giao diện: đi qua đúng đường nhận tin thật
  const ws = config.workspaces.find(w => w.id === t.workspace), N = Number(process.env.VP_STUB_MS) || 900, hen = [];
  running.set(t.id, { kill() { hen.forEach(clearTimeout); } });
  const sau = (k, f) => hen.push(setTimeout(() => { if (running.has(t.id)) f(); }, k * N));
  const tin = ev => nhanTin(t, ws, st, ev), dung = (id, name, input) => tin({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
  sau(.5, () => dung('r' + t.startedAt, 'Read', { file_path: 'tai-lieu.md' }));
  let het = 3;
  if (st.ceo) {
    const nv = staffOf(ws).filter(x => !x.ceo).slice(1, 5), viec = ['Đối soát sao kê với sổ ngày 27/12', 'Rà hạn nộp thuế quý', 'Lên lịch bài đăng tuần tới cho fanpage', 'Kiểm chứng từ'], ma = i => 'd' + t.startedAt + i;
    nv.forEach((x, i) => sau(1, () => { dung(ma(i), 'Agent', { subagent_type: x.id, description: viec[i] }); tin({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: ma(i), content: [{ type: 'text', text: 'Async agent launched successfully. (mẫu)' }] }] } }); }));
    nv.forEach((x, i) => sau(3 + i, () => { const tt = 'completed';
      if (i % 2) tin({ type: 'system', subtype: 'task_notification', tool_use_id: ma(i), status: tt });
      else for (let k = 0; k < 2; k++) tin({ type: 'user', message: { content: '<task-notification>\n<tool-use-id>' + ma(i) + '</tool-use-id>\n<status>' + tt + '</status>\n</task-notification>' } }); }));
    het = 4 + nv.length;
  }
  if (/thử lỗi/i.test(t.text)) return sau(2.5, () => { logEv(t, 'loi', 'error_max_budget_usd'); finish(t, 'failed', { error: 'error_max_budget_usd' }); });
  sau(het, () => { delete t._tools; t.sessionId = 'thu-' + t.id;
    nopBai(t, mauSua(t) + '**Kết luận:** đây là kết quả mẫu của chế độ thử giao diện, chưa có ai thật sự làm.\n\n- Việc: ' + t.text.slice(0, 120) + '\n- Người làm: ' + st.title, { usage: { in: 18400, out: 950, cost: 0.07, turns: 4 } }); });
}
function mauSua(t) { const f = path.join(DATA, 'mau-sua.json'), m = readJson(f, {}), k = Object.keys(m).find(x => t.text.includes(x)); return k ? 'Kèm bản sửa.\n```sua-giao-dien\n' + JSON.stringify(m[k]) + '\n```\n' : ''; }

// ---------- Bản sửa giao diện: nhân viên nộp dạng chữ, anh duyệt thì app tự lắp ----------
// Ranh giới an toàn là KHUNG CÁCH LY, không phải danh sách từ cấm: chỉ hai tệp dưới đây sửa được.
//  canh  = cảnh 3D, chạy trong iframe sandbox, không có mã phiên, không gọi được mạng hay app.
//  kieu  = màu sắc, bố cục (CSS thuần).
// giao-dien.html, server.js, cau-hinh.json, dữ liệu: không có đường sửa qua app.
const vm = require('vm');
const UI_DIR = process.env.VP_UIDIR || ROOT;
const TEP = { canh: path.join(UI_DIR, 'canh-3d.html'), kieu: path.join(UI_DIR, 'kieu-dang.css') };
const SUA_DIR = path.join(DATA, 'sua-giao-dien'), SUA_LOG = path.join(SUA_DIR, 'lich-su.json');
const laSuaApp = x => /(giao dien|3d|hieu ung|do hoa|van phong (online|ao)|(trong|cho|ve) van phong|man hinh|app van phong|(tren|trong|sua) app|app nay)/.test(norm(x));
const NHAC_SUA = ['Nếu việc này là sửa giao diện của chính app Văn phòng online: em không sửa tệp, em nộp kèm bản sửa để anh bấm Duyệt là app tự lắp.',
  'Hai phần sửa được: "canh" = cảnh 3D (' + TEP.canh + ') và "kieu" = màu sắc, bố cục, cỡ chữ (' + TEP.kieu + '). Tìm bằng Grep rồi đọc đúng đoạn cần, đừng đọc cả tệp.',
  'Đặt ở CUỐI báo cáo đúng một khối:', '```sua-giao-dien', '[{"tep":"canh","mo_ta":"anh sẽ thấy gì, lời thường","tim":"đoạn gốc nguyên văn, ngắn, xuất hiện đúng một lần trong tệp","thay":"đoạn mới"}]', '```',
  'Phải là JSON hợp lệ (nháy kép và dấu \\ trong đoạn mã phải viết đúng kiểu JSON). Sửa ít chỗ nhất có thể, giữ gọn, vừa màn MacBook, tôn trọng chế độ giảm chuyển động. Không dùng mạng hay liên kết ngoài.',
  'Chữ trên nút, bố trí trang ngoài cảnh 3D, cách giao việc, quyền và dữ liệu thì không sửa được bằng cách này: nói rõ để anh nhờ phiên Claude ngoài app. Trong báo cáo nói rõ là chưa chạy thử.'].join('\n');
const docTep = () => ({ canh: fs.readFileSync(TEP.canh, 'utf8'), kieu: fs.readFileSync(TEP.kieu, 'utf8') });
const bam = x => crypto.createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 16);
function thuLap(goc, edits) { // trả về {moi} hoặc {loi}
  if (!Array.isArray(edits) || !edits.length || edits.length > 25) return { loi: 'Bản sửa phải có từ 1 đến 25 chỗ.' };
  const x = { ...goc }; let n = 0;
  for (const [i, e] of edits.entries()) {
    if (!e || !['canh', 'kieu'].includes(e.tep) || typeof e.tim !== 'string' || typeof e.thay !== 'string' || typeof e.mo_ta !== 'string' || !e.tim.trim() || !e.mo_ta.trim()) return { loi: 'Chỗ ' + (i + 1) + ' thiếu tep (canh hoặc kieu), mo_ta, tim hoặc thay.' };
    n += e.thay.length; const v = x[e.tep], k = v.split(e.tim).length - 1;
    if (k !== 1) return { loi: 'Chỗ ' + (i + 1) + ': đoạn "tim" xuất hiện ' + k + ' lần trong tệp, phải đúng 1 lần.' };
    const j = v.indexOf(e.tim); x[e.tep] = v.slice(0, j) + e.thay + v.slice(j + e.tim.length);
  }
  if (n > 60000) return { loi: 'Bản sửa quá lớn.' };
  if (/[<\\]|@import|url\s*\(|image-set|https?:/i.test(x.kieu.replace(/'<angle>'/g, ''))) return { loi: 'Phần màu sắc, bố cục không được có liên kết, thẻ hay dấu gạch chéo ngược.' };
  const ma = [...x.canh.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (ma.length !== 1 || (x.canh.match(/<script/gi) || []).length !== 1) return { loi: 'Bản sửa làm hỏng cấu trúc cảnh 3D.' };
  try { new vm.Script(ma[0]); } catch (e) { return { loi: 'Bản sửa sai cú pháp: ' + e.message }; }
  return { moi: x };
}
function tachBanSua(t, text) {
  const re = /\n?```sua-giao-dien[^\n]*\n([\s\S]*?)\n```/g, m = [...('\n' + text).matchAll(re)];
  if (!m.length) return { text };
  const con = ('\n' + text).replace(re, '').trim();
  if (!t.suaApp) return { text: con }; // việc không phải sửa app: khối chép từ tài liệu nào đó thì bỏ
  if (m.length > 1) return { text: con, loi: 'Chỉ được một khối sua-giao-dien.' };
  let edits; try { edits = JSON.parse(m[0][1]); } catch (e) { return { text: con, loi: 'Khối sua-giao-dien không phải JSON hợp lệ: ' + e.message }; }
  const k = thuLap(docTep(), edits); if (k.loi) return { text: con, loi: k.loi };
  edits = edits.map(e => ({ tep: e.tep, mo_ta: e.mo_ta.slice(0, 300), tim: e.tim, thay: e.thay }));
  return { text: con, ban: { ma: bam(edits), edits } };
}
function traLai(t, loi) { t.pendingNote = 'Bản sửa giao diện chưa lắp được: ' + loi + '\nEm xem lại đoạn đó, chỉnh rồi nộp lại báo cáo đầy đủ kèm khối bản sửa mới.\n' + NHAC_SUA; t.banSua = null; logEv(t, 'noi', 'Bản sửa chưa lắp được, em chỉnh lại rồi nộp lại.'); t.status = 'queued'; }
function nopBai(t, text, extra) {
  const k = tachBanSua(t, text);
  t.loiSua = k.loi || '';
  if (k.loi && t.sessionId && (t.traLai || 0) < 1) { t.traLai = (t.traLai || 0) + 1; traLai(t, k.loi); running.delete(t.id); save(); setTimeout(pump, 50); return; }
  t.traLai = 0; t.versions = t.versions || []; if (t.result) t.versions.push({ at: t.endedAt, result: t.result });
  t.banSua = k.ban || null;
  logEv(t, 'xong', 'Nộp kết quả, chờ anh duyệt');
  finish(t, 'review', { ...(extra || {}), result: k.text + (k.loi ? '\n\n**Lưu ý:** bản sửa kèm theo chưa lắp được nên app không đổi gì.' : '') });
}
const lichSu = () => readJson(SUA_LOG, []);
const banMoi = () => { const l = lichSu(), x = l[l.length - 1]; return x && x.trangThai === 'dang-dung' ? x : null; };
function ghiTep(x) { for (const k of ['canh', 'kieu']) { const f = TEP[k] + '.tam'; fs.writeFileSync(f, x[k]); fs.renameSync(f, TEP[k]); } }
function lapBanSua(t) {
  const goc = docTep(), k = thuLap(goc, t.banSua.edits); if (k.loi) return k.loi;
  fs.mkdirSync(SUA_DIR, { recursive: true }); const id = Date.now().toString(36), l = lichSu();
  writeJson(path.join(SUA_DIR, id + '.truoc.json'), goc);
  l.push({ id, viec: t.id, at: Date.now(), edits: t.banSua.edits, sau: bam(k.moi), trangThai: 'dang-dung', giu: false }); writeJson(SUA_LOG, l); ghiTep(k.moi); return '';
}
function hoanTac(id, tuDong, lyDo) {
  const l = lichSu(), x = l[l.length - 1]; if (!x || x.id !== id || x.trangThai !== 'dang-dung') return 'Không còn bản sửa nào để hoàn tác.';
  if (tuDong && x.giu) return 'Anh đã giữ bản này.';
  if (bam(docTep()) !== x.sau) return 'Giao diện đã được sửa thêm bằng cách khác nên em không tự hoàn tác.';
  ghiTep(readJson(path.join(SUA_DIR, id + '.truoc.json'), null)); x.trangThai = tuDong ? 'tu-hoan-tac' : 'hoan-tac'; if (tuDong) x.lyDo = String(lyDo || '').slice(0, 200); writeJson(SUA_LOG, l);
  const t = tasks.find(y => y.id === x.viec); if (t) { t.daLap = tuDong ? 'hong' : 'hoan'; logEv(t, 'noi', tuDong ? 'Bản sửa làm màn hình lỗi nên app đã tự trở về bản trước.' : 'Anh đã hoàn tác bản sửa này.'); save(); }
  return '';
}
// CSP không chặn được kết nối kiểu gọi video, nên gỡ hẳn trước khi cảnh chạy
const CHAN_GOI = '<!doctype html><script>for(const k of Object.getOwnPropertyNames(window))if(/RTC|WebTransport/.test(k))Object.defineProperty(window,k,{value:undefined,writable:false,configurable:false})</script>';
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'; object-src 'none'; ";
// Trang cứu hộ: không dùng giao diện hay kiểu dáng của app
const trangCuu = () => { const x = banMoi(); return '<!doctype html><meta charset="utf-8"><title>Khôi phục giao diện</title><body style="font:16px -apple-system;padding:40px"><h2>Khôi phục giao diện</h2>' + (x ? '<p>Bản sửa gần nhất lắp lúc ' + new Date(x.at).toLocaleString('vi-VN') + '.</p><button id="b" style="font:inherit;padding:10px 18px">Trở về bản trước</button><script>b.onclick=async()=>{const r=await fetch("/api/giao-dien/hoan-tac",{method:"POST",headers:{"X-VP-Token":"' + TOKEN + '"},body:JSON.stringify({id:"' + x.id + '"})});const j=await r.json();j.error?alert(j.error):window.location="/"}</script>' : '<p>Không có bản sửa nào để hoàn tác.</p>') + '<p><a href="/">Về văn phòng</a></p>'; };

// ---------- HTTP ----------
function send(res, code, obj, type) {
  const body = type ? obj : JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function body(req) { return new Promise((ok, no) => { let b = ''; req.on('data', d => { b += d; if (b.length > 2e6) { no(new Error('quá lớn')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(e); } }); }); }
const brief = t => ({ denied: t.denied || [], delegates: (t.delegates || []).map(d => ({ staff: d.staff, desc: d.desc, active: d.active, nop: !!d.nop, at: d.at || 0, het: d.endedAt || 0 })), hasResult: !!t.result, banSua: t.banSua ? { ma: t.banSua.ma, n: t.banSua.edits.length } : null, daLap: t.daLap || '', bl: t.bl || '', id: t.id, workspace: t.workspace, staff: t.staff, text: t.text, status: t.status, createdAt: t.createdAt, startedAt: t.startedAt, endedAt: t.endedAt, usage: t.usage, note: t.note, error: t.error ? t.error.slice(0, 200) : '', last: t.log && t.log.length ? t.log[t.log.length - 1] : null, archived: !!t.archived, priority: t.priority || 'thuong' });
// dấu của bản giao diện đang chạy: khác dấu cửa sổ đang giữ thì cửa sổ tự tải lại
const UI_TEP = process.env.VP_UI || path.join(ROOT, 'giao-dien.html'), DD_TEP = path.join(ROOT, 'di-dong.html');
const banUI = () => { const x = docTep(); return bam(TOKEN + fs.readFileSync(UI_TEP, 'utf8') + fs.readFileSync(DD_TEP, 'utf8') + x.canh + x.kieu); };
// trang cho điện thoại dùng chung phần đọc báo cáo với trang trên Mac (các đoạn giữa hai dấu CHUNG)
const trangDD = () => { const c = [...fs.readFileSync(UI_TEP, 'utf8').matchAll(/\/\*CHUNG>\*\/([\s\S]*?)\/\*<CHUNG\*\//g)].map(m => m[1]).join('\n'); return fs.readFileSync(DD_TEP, 'utf8').replace('__TOKEN__', TOKEN).replace('__UIV__', banUI()).replace('/*__CHUNG__*/', () => c); };
function state() {
  return {
    engine: { state: engine.state, message: engine.message, stub: STUB },
    rules: config.ceoRules || [], suaMoi: banMoi() ? { id: banMoi().id, at: banMoi().at, giu: banMoi().giu, canh: banMoi().edits.some(e => e.tep === 'canh') } : null, ui: banUI(),
    workspaces: config.workspaces.map(w => ({ id: w.id, name: w.name, color: w.color, accent: w.accent, short: w.short, defaultStaff: w.defaultStaff, departments: [...new Set(staffOf(w).map(s => s.department))], staff: staffOf(w).map(s => ({ id: s.id, title: s.title, level: s.level, department: s.department, description: s.description, missing: s.missing })) })),
    tasks: tasks.filter(t => !t.archived).map(brief), archivedCount: tasks.filter(t => t.archived).length
  };
}
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'khong-gian';

// ghi lại mỗi lần máy chủ dừng để biết vì sao
const nhatKy = x => { try { console.log(new Date().toLocaleString('vi-VN') + ' ' + x); } catch {} };
for (const k of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(k, () => { nhatKy('dừng vì nhận lệnh tắt ' + k); process.exit(0); });
process.on('uncaughtExceptionMonitor', e => nhatKy('dừng vì lỗi ' + (e && e.stack)));
nhatKy('khởi động, tiến trình ' + process.pid);
let CAU = null; try { CAU = require('./cau-noi.js')({ DATA, PORT, nhatKy }); } catch (e) { nhatKy('điện thoại: chưa bật được (' + e.message + ')'); }
const server = http.createServer(async (req, res) => {
  try {
    const host = (req.headers.host || '').split(':')[0];
    if (host !== '127.0.0.1' && host !== 'localhost') return send(res, 403, { error: 'Chỉ dùng trên máy này.' });
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/') {
      res.setHeader('Content-Security-Policy', CSP + "connect-src 'self'; frame-src 'self'; frame-ancestors 'none'");
      const html = fs.readFileSync(UI_TEP, 'utf8').replace('__TOKEN__', TOKEN).replace('__UIV__', banUI()).replace('__BANMO__', (banMoi() || {}).id || '').replace('/*__KIEU__*/', () => docTep().kieu);
      return send(res, 200, html, 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && url.pathname === '/canh-3d') { res.setHeader('Content-Security-Policy', CSP + "connect-src 'none'; frame-ancestors 'self'; sandbox allow-scripts"); return send(res, 200, CHAN_GOI + docTep().canh, 'text/html; charset=utf-8'); }
    if (req.method === 'GET' && url.pathname === '/khoi-phuc') { res.setHeader('Content-Security-Policy', CSP + "connect-src 'self'; frame-ancestors 'none'"); return send(res, 200, trangCuu(), 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && url.pathname === '/di-dong') { res.setHeader('Content-Security-Policy', CSP.replace('img-src data: blob:', "img-src 'self' data: blob:") + "connect-src 'self'; frame-src 'self'; manifest-src 'self'; frame-ancestors 'none'"); return send(res, 200, trangDD(), 'text/html; charset=utf-8'); }
    if (req.method === 'GET' && url.pathname === '/api/state') { const s = state(); if (!url.searchParams.has('k')) return send(res, 200, s); const k = bam(s); return send(res, 200, url.searchParams.get('k') === k ? { nhuCu: 1 } : { ...s, k }); }
    const BL = path.join(DATA, 'ton-dong.json');
    if (req.method === 'GET' && url.pathname === '/api/backlog') return send(res, 200, readJson(BL, { capNhat: '', viec: [] }));
    const m = url.pathname.match(/^\/api\/tasks\/([a-z0-9]+)$/);
    if (req.method === 'GET' && m) { const t = tasks.find(x => x.id === m[1]); return t ? send(res, 200, t) : send(res, 404, { error: 'Không có việc này.' }); }
    if (req.method !== 'POST') return send(res, 404, { error: 'Không có.' });
    if (req.headers['x-vp-token'] !== TOKEN) return send(res, 403, { error: 'Phiên cũ, anh tải lại trang.' });
    const b = await body(req);
    if (url.pathname === '/api/tasks') {
      const ws = config.workspaces.find(w => w.id === b.workspace);
      const text = String(b.text || '').trim();
      if (!ws || !text) return send(res, 400, { error: 'Thiếu nội dung hoặc không gian.' });
      const staff = b.staff && staffOf(ws).some(s => s.id === b.staff && !s.missing) ? b.staff : 'ceo';
      const dup = tasks.find(x => x.workspace === ws.id && x.text === text.slice(0, 8000) && (x.status === 'queued' || x.status === 'running'));
      if (dup) return send(res, 200, { ...brief(dup), trung: true });
      const links = (text.match(/https?:\/\/\S+|(?:~|\/Users)\/[^\s"']+/g) || []).slice(0, 10);
      const t = { id: crypto.randomBytes(5).toString('hex'), workspace: ws.id, staff, auto: !b.staff, text: text.slice(0, 8000), links, status: 'queued', createdAt: Date.now(), priority: b.priority === 'gap' ? 'gap' : 'thuong', suaApp: laSuaApp(text), log: [] };
      if (t.priority === 'gap') tasks.unshift(t); else tasks.push(t);
      save(); pump(); return send(res, 200, brief(t));
    }
    const a = url.pathname.match(/^\/api\/tasks\/([a-z0-9]+)\/(\w+)$/);
    if (a) {
      const t = tasks.find(x => x.id === a[1]); if (!t) return send(res, 404, { error: 'Không có việc này.' });
      const act = a[2];
      if (act === 'duyet' && t.status === 'review' && t.banSua && b.khongLap !== true) {
        if (b.ban !== t.banSua.ma) return send(res, 409, { error: 'Bản sửa đã đổi hoặc màn hình đang cũ. Anh tải lại trang, xem lại rồi duyệt.' });
        const cu = banMoi(); if (cu && !cu.giu) return send(res, 409, { error: 'Anh chọn Giữ hoặc Hoàn tác bản sửa trước đã.' });
        const loi = lapBanSua(t);
        if (loi) { traLai(t, loi); save(); pump(); return send(res, 409, { error: 'Giao diện đã đổi từ lúc nộp nên bản sửa không còn khớp. Em cho chỉnh lại rồi trình anh.' }); }
        t.status = 'done'; t.approvedAt = Date.now(); t.daLap = 'roi'; t.suaApp = true; logEv(t, 'duyet', 'Anh đã duyệt, app đã lắp bản sửa'); save(); return send(res, 200, { ...brief(t), lap: true });
      }
      if (act === 'duyet' && t.status === 'review') { t.status = 'done'; t.approvedAt = Date.now(); if (t.banSua) t.daLap = 'khong'; logEv(t, 'duyet', 'Anh đã duyệt'); }
      else if (act === 'sua' && (t.status === 'review' || t.status === 'done' || t.status === 'failed')) {
        const note = String(b.note || '').trim(); if (!note) return send(res, 400, { error: 'Anh ghi giúp em cần sửa gì.' });
        t.suaApp = t.suaApp || laSuaApp(note); t.pendingNote = 'Anh xem kết quả và yêu cầu: ' + note + '\nLàm lại/bổ sung theo ý anh, trả kết quả đầy đủ (không chỉ phần thay đổi).' + (t.suaApp ? '\n' + NHAC_SUA : ''); t.traLai = 0; t.banSua = null; t.daLap = '';
        if (!t.sessionId) { t.text += '\n\nBổ sung của anh: ' + note; }
        logEv(t, 'anh', note); t.status = 'queued';
      }
      else if (act === 'huy' && (t.status === 'queued' || t.status === 'running')) { const c = running.get(t.id); running.delete(t.id); if (c) try { c.kill(); } catch {} for (const d of t.delegates || []) d.active = false; t.status = 'cancelled'; t.endedAt = Date.now(); logEv(t, 'huy', 'Anh huỷ việc'); }
      else if (act === 'chaylai' && (t.status === 'failed' || t.status === 'cancelled')) { t.sessionId = null; t.status = 'queued'; logEv(t, 'anh', 'Anh cho chạy lại'); }
      else if (act === 'chuyen' && t.status !== 'running') { const ws = config.workspaces.find(w => w.id === t.workspace); if (!staffOf(ws).some(s => s.id === b.staff)) return send(res, 400, { error: 'Không có nhân sự này.' }); t.staff = b.staff; t.sessionId = null; t.status = 'queued'; logEv(t, 'anh', 'Anh chuyển việc cho người khác'); }
      else if (act === 'luu' && t.status !== 'running' && t.status !== 'queued') { t.archived = true; }
      else return send(res, 400, { error: 'Việc đang ở trạng thái không làm được thao tác này.' });
      save(); pump(); return send(res, 200, brief(t));
    }
    if (url.pathname === '/api/workspaces') {
      const name = String(b.name || '').trim().slice(0, 40); if (!name) return send(res, 400, { error: 'Thiếu tên.' });
      let id = slug(name), n = 2; while (config.workspaces.some(w => w.id === id)) id = slug(name) + '-' + n++;
      const tpl = JSON.parse(JSON.stringify(config.template));
      const color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#2f4b7c';
      config.workspaces.push({ allowedTools: tpl.allowedTools || [], id, name, short: name.slice(0, 2).toUpperCase(), color, accent: color, about: String(b.about || '').slice(0, 600), defaultStaff: tpl.defaultStaff, departments: tpl.departments.map(d => ({ ...d, staff: d.staff.map(s => ({ ...s, prompt: s.prompt + (b.about ? '\nBối cảnh không gian "' + name + '": ' + String(b.about).slice(0, 600) : '') })) })) });
      saveConfig(); return send(res, 200, { id });
    }
    const bl = url.pathname.match(/^\/api\/backlog\/([\w-]+)\/xong$/);
    if (bl) { const d = readJson(BL, { viec: [] }); const it = d.viec.find(x => x.id === bl[1]); if (!it) return send(res, 404, { error: 'Không có việc này.' }); it.xong = !it.xong; writeJson(BL, d); return send(res, 200, { ok: true }); }
    const bg = url.pathname.match(/^\/api\/backlog\/([\w-]+)\/giao$/);
    if (bg) {
      const d = readJson(BL, { viec: [] }); const it = d.viec.find(x => x.id === bg[1]); if (!it) return send(res, 404, { error: 'Không có việc này.' });
      const old = it.task && tasks.find(x => x.id === it.task && !['failed', 'cancelled'].includes(x.status));
      if (old) return send(res, 200, { ...brief(old), trung: true });
      const wsId = it.nhom === '@@TEN@@' ? 'cong-ty' : 'chung'; const ws = config.workspaces.find(w => w.id === wsId) || config.workspaces[0];
      const text = 'Xử lý việc tồn: ' + it.viec + '\nNguồn: ' + it.nguon + (it.han ? '\nHạn: ' + it.han : '') + (it.can_cu ? '\nGhi chú khi quét: ' + it.can_cu : '') + '\nEm kiểm lại tình trạng hiện tại, đề xuất cách làm và soạn nháp những gì cần anh duyệt.' + (b.note ? '\nAnh dặn thêm: ' + String(b.note).slice(0, 2000) : '');
      const t = { id: crypto.randomBytes(5).toString('hex'), workspace: ws.id, staff: 'ceo', auto: true, text, links: [], status: 'queued', createdAt: Date.now(), priority: it.muc_do === 'gấp' ? 'gap' : 'thuong', log: [], bl: it.id };
      tasks.push(t); it.task = t.id; writeJson(BL, d); save(); pump(); return send(res, 200, brief(t));
    }
    const gd = url.pathname.match(/^\/api\/giao-dien\/(giu|hoan-tac)$/);
    if (gd) {
      if (gd[1] === 'hoan-tac') { const e = hoanTac(String(b.id || ''), b.tuDong === true, b.lyDo); return e ? send(res, 409, { error: e }) : send(res, 200, { ok: true }); }
      const l = lichSu(), x = l[l.length - 1]; if (!x || x.id !== b.id) return send(res, 409, { error: 'Không còn bản sửa này.' }); x.giu = true; writeJson(SUA_LOG, l); return send(res, 200, { ok: true });
    }
    const dt = url.pathname.match(/^\/api\/dien-thoai\/(xem|ma|huy)$/);
    if (dt) { if (!CAU) return send(res, 503, { error: 'Chưa bật được phần điện thoại.' }); if (dt[1] === 'huy') CAU.huy(String(b.id || '')); return send(res, 200, { ...CAU.trangThai(), ...(dt[1] === 'ma' ? { ma: CAU.taoMa() } : {}) }); }
    if (url.pathname === '/api/rules') {
      config.ceoRules = config.ceoRules || [];
      if (b.xoa !== undefined) config.ceoRules.splice(Number(b.xoa), 1);
      else { const r = String(b.text || '').trim().slice(0, 1000); if (!r) return send(res, 400, { error: 'Thiếu nội dung.' }); config.ceoRules.push(r); }
      saveConfig(); return send(res, 200, { rules: config.ceoRules });
    }
    if (url.pathname === '/api/engine/login') { try { spawn('/usr/bin/open', [path.join(ROOT, 'Đăng nhập máy chạy.command')], { detached: true, stdio: 'ignore' }).unref(); } catch (e) {} return send(res, 200, { ok: true }); }
    if (url.pathname === '/api/engine/retry') { if (engine.state === 'login') { engine.state = 'unknown'; engine.message = ''; } pump(); return send(res, 200, { ok: true }); }
    send(res, 404, { error: 'Không có.' });
  } catch (e) { send(res, 500, { error: e.message }); }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'Cổng ' + PORT + ' đang được dùng (app có thể đã mở sẵn).' : e.message); process.exit(e.code === 'EADDRINUSE' ? 3 : 1); });
server.listen(PORT, '127.0.0.1', () => { console.log('Văn phòng online: http://127.0.0.1:' + PORT); pump(); });
process.on('SIGTERM', () => { for (const c of running.values()) try { c.kill(); } catch {} process.exit(0); });

setInterval(() => { if (engine.state === 'login') { engine.state = 'unknown'; engine.message = ''; pump(); } }, 20000);
