// server.js
// Cara pakai: npm i ws chess.js@0.10.3  lalu  node server.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { WebSocketServer } = require('ws');
const ChessLib = require('chess.js');
const Chess = ChessLib.Chess || ChessLib;

const PORT = process.env.PORT || 3000;
const GRACE = 60000;                       // 60 detik untuk reconnect sebelum kalah
const FILES = ['Catur_Pro.html', 'online.js', 'pelatih.js'];
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rid = n => { let s = ''; for (let i = 0; i < n; i++) s += ALPHA[Math.random() * ALPHA.length | 0]; return s };


// Cari file di folder proyek (termasuk subfolder, huruf besar-kecil diabaikan) agar aman setelah upload zip
const fileIndex = new Map();
(function scan(dir, depth) {
  if (depth > 3) return;
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    if (name.name === 'node_modules' || name.name.startsWith('.')) continue;
    const full = path.join(dir, name.name);
    if (name.isDirectory()) scan(full, depth + 1);
    else if (!fileIndex.has(name.name.toLowerCase())) fileIndex.set(name.name.toLowerCase(), full);
  }
})(__dirname, 0);
const findFile = n => fileIndex.get(n.toLowerCase());

const users = new Map();    // pid -> {pid, name, ws, room}
const rooms = new Map();    // kode -> {code, g, p:{w,b}, over, timer:{}}
const friends = new Map();  // pid -> Set(pid)
const reqs = new Map();     // pid -> Set(pid pengirim permintaan)

const live = pid => { const u = users.get(pid); return !!(u && u.ws && u.ws.readyState === 1) };
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)) };
const sendTo = (pid, o) => { const u = users.get(pid); if (u) send(u.ws, o) };
const nameOf = pid => (users.get(pid) || {}).name || '?';
const addF = (a, b) => { if (!friends.has(a)) friends.set(a, new Set()); friends.get(a).add(b) };

function stateFor(r, c) {
  return {
    t: 'state', code: r.code, color: c, pgn: r.g.pgn(), turn: r.g.turn(), over: r.over,
    waiting: !r.p.b,
    off: { w: !!r.p.w && !live(r.p.w), b: !!r.p.b && !live(r.p.b) }
  };
}
function push(r) { for (const c of ['w', 'b']) if (r.p[c]) sendTo(r.p[c], stateFor(r, c)) }

function endOf(g) {
  const t = g.turn();
  if (g.in_checkmate()) return { win: t === 'w' ? 'b' : 'w', text: 'Skakmat! ' + (t === 'w' ? 'Hitam' : 'Putih') + ' menang' };
  if (g.in_stalemate()) return { win: 'draw', text: 'Remis — stalemate' };
  if (g.in_threefold_repetition()) return { win: 'draw', text: 'Remis — pengulangan 3 kali' };
  if (g.insufficient_material()) return { win: 'draw', text: 'Remis — materi tidak cukup' };
  if (g.in_draw()) return { win: 'draw', text: 'Remis — aturan 50 langkah' };
  return null;
}

function notifyFriends(pid) {
  const list = [...(friends.get(pid) || [])].map(f => ({ pid: f, name: nameOf(f), online: live(f) }));
  const rq = [...(reqs.get(pid) || [])].map(f => ({ pid: f, name: nameOf(f) }));
  sendTo(pid, { t: 'friends', list, reqs: rq });
}
function presence(pid) {
  notifyFriends(pid);
  for (const f of friends.get(pid) || []) notifyFriends(f);
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200); return res.end('ok') }
  const f = req.url === '/' ? 'Catur_Pro.html' : decodeURIComponent(req.url.slice(1).split('?')[0]);
  if (!FILES.includes(f)) { res.writeHead(404); return res.end('Tidak ditemukan') }
  const full = findFile(f);
  if (!full) { console.error('File tidak ditemukan: ' + f); res.writeHead(500); return res.end('File ' + f + ' tidak ada di server. Pastikan sudah di-upload ke repo.') }
  fs.readFile(full, (e, d) => {
    if (e) { console.error('Gagal membaca ' + f + ': ' + e.message); res.writeHead(500); return res.end('Gagal membaca file: ' + f) }
    res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' });
    res.end(d);
  });
});

const wss = new WebSocketServer({ server });

wss.on('connection', ws => {
  let me = null;
  const err = msg => send(ws, { t: 'err', msg });
  ws.on('error', () => {});

  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw) } catch (e) { return }

    if (m.t === 'hello') {
      if (typeof m.pid !== 'string' || !/^[A-Z0-9]{6}$/.test(m.pid)) return err('ID tidak valid');
      me = m.pid;
      const u = users.get(me) || { pid: me, name: '', ws: null, room: null };
      if (u.ws && u.ws !== ws) u.ws.close();
      u.ws = ws;
      u.name = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 16) || 'Pemain ' + me.slice(0, 3);
      users.set(me, u);
      const r = typeof m.code === 'string' && rooms.get(m.code);
      if (r && (r.p.w === me || r.p.b === me)) {
        u.room = r.code;
        clearTimeout(r.timer[r.p.w === me ? 'w' : 'b']);
        push(r);
      }
      presence(me);
      return;
    }

    const u = me && users.get(me);
    if (!u) return err('Belum terhubung');
    const room = u.room && rooms.get(u.room);

    if (m.t === 'create') {
      if (room && room.p.b && !room.over) return err('Kamu masih dalam permainan');
      if (room && !room.p.b && room.p.w === me) rooms.delete(room.code);
      let code; do code = rid(5); while (rooms.has(code));
      const r = { code, g: new Chess(), p: { w: me, b: null }, over: null, timer: {} };
      rooms.set(code, r); u.room = code; push(r);

    } else if (m.t === 'join') {
      const r = rooms.get(String(m.code || '').toUpperCase());
      if (!r) return err('Kode undangan tidak ditemukan');
      if (r.p.w !== me && r.p.b !== me) {
        if (r.p.b) return err('Room sudah penuh');
        r.p.b = me;
      }
      u.room = r.code; push(r);

    } else if (m.t === 'move') {
      if (!room || !room.p.b || room.over) return err('Tidak ada permainan aktif');
      const c = room.p.w === me ? 'w' : 'b';
      if (room.g.turn() !== c) return err('Belum giliranmu');
      const r = room.g.move({ from: String(m.from), to: String(m.to), promotion: m.promotion || 'q' });
      if (!r) { err('Langkah tidak legal'); return send(ws, stateFor(room, c)) }
      room.over = endOf(room.g);
      push(room);

    } else if (m.t === 'resign') {
      if (!room || !room.p.b || room.over) return;
      const c = room.p.w === me ? 'w' : 'b';
      room.over = { win: c === 'w' ? 'b' : 'w', text: (c === 'w' ? 'Putih' : 'Hitam') + ' menyerah' };
      push(room);

    } else if (m.t === 'leave') {
      if (room && room.p.b && !room.over) return err('Selesaikan permainan atau menyerah dulu');
      if (room && !room.p.b) rooms.delete(room.code);
      u.room = null;
      send(ws, { t: 'left' });

    } else if (m.t === 'fadd') {
      const t = String(m.pid || '').toUpperCase();
      if (t === me || !users.has(t)) return err('ID tidak ditemukan');
      if (friends.get(me) && friends.get(me).has(t)) return err('Sudah berteman');
      if (!reqs.has(t)) reqs.set(t, new Set());
      reqs.get(t).add(me);
      notifyFriends(t);
      send(ws, { t: 'info', msg: 'Permintaan pertemanan terkirim' });

    } else if (m.t === 'facc') {
      if (!reqs.get(me) || !reqs.get(me).has(m.pid)) return;
      reqs.get(me).delete(m.pid);
      addF(me, m.pid); addF(m.pid, me);
      notifyFriends(me); notifyFriends(m.pid);

    } else if (m.t === 'invite') {
      if (!room || room.over) return err('Buat atau gabung room dulu');
      if (!friends.get(me) || !friends.get(me).has(m.pid)) return err('Hanya teman yang bisa diundang');
      if (!live(m.pid)) return err('Teman sedang offline');
      sendTo(m.pid, { t: 'invite', from: u.name, code: room.code });
    }
  });

  ws.on('close', () => {
    const u = me && users.get(me);
    if (!u || u.ws !== ws) return;
    u.ws = null;
    const r = u.room && rooms.get(u.room);
    if (r) {
      const c = r.p.w === me ? 'w' : 'b';
      if (!r.p.b) {
        rooms.delete(r.code);
      } else if (!r.over) {
        push(r);
        r.timer[c] = setTimeout(() => {
          if (!live(me) && !r.over && rooms.get(r.code) === r) {
            r.over = { win: c === 'w' ? 'b' : 'w', text: nameOf(me) + ' terputus terlalu lama' };
            push(r);
          }
        }, GRACE);
      }
      setTimeout(() => { if (rooms.get(r.code) === r && !live(r.p.w) && !live(r.p.b)) rooms.delete(r.code) }, 10 * 60000);
    }
    presence(me);
  });
});

console.log('Folder kerja: ' + __dirname + ' | file terdeteksi: ' + [...fileIndex.values()].join(', '));
server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('Catur Pro server berjalan di port ' + PORT);
  console.log('Buka di perangkat ini : http://localhost:' + PORT);
  for (const ip of ips) console.log('Buka dari HP/laptop LAN: http://' + ip + ':' + PORT);
});
