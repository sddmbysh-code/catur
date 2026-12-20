/* ===== online.js: Reset, Hint, mabar online (kode undangan, teman, reconnect), efek visual =====
   Dimuat setelah script utama Catur_Pro.html dan memakai variabel globalnya. */

const OLCSS = document.createElement('style');
OLCSS.textContent = '.sq.hl::before{content:"";position:absolute;inset:0;background:rgba(60,140,255,.45)}' +
  '.pt{position:absolute;width:6px;height:6px;border-radius:50%;background:#ffd34d;pointer-events:none;z-index:4}' +
  '.olp{padding:4px 0 8px}.ol-r{display:flex;gap:8px;margin:6px 0}' +
  '.ol-r input{flex:1;min-width:0;background:var(--pn);color:var(--fg);border:1px solid var(--bd);border-radius:8px;padding:9px}' +
  '.ol-r button{white-space:nowrap}' +
  '.ol-code{font:800 26px ui-monospace,monospace;letter-spacing:4px;text-align:center;padding:8px;background:var(--pn);border:1px dashed var(--gr);border-radius:8px;margin:6px 0}';
document.head.appendChild(OLCSS);

const HENG = new Function(document.getElementById('eng').textContent + ';return{ai,fromFen}')();

const OL = {
  ws: null, on: false,
  pid: localStorage.getItem('catur-pid') || '',
  name: localStorage.getItem('catur-nm') || '',
  code: null, color: null, st: null, inv: null, friends: [], reqs: [], hint: null, lastN: 0
};
if (!/^[A-Z0-9]{6}$/.test(OL.pid)) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  OL.pid = '';
  for (let i = 0; i < 6; i++) OL.pid += A[Math.random() * A.length | 0];
  localStorage.setItem('catur-pid', OL.pid);
}
OL.name = OL.name || ('Pemain ' + OL.pid.slice(0, 3));

let OLG = false;                 // sedang dalam partai online?
let LASTO = { mode: 'bot', lvl: 1, col: 'w', tc: null };

/* ---------- Koneksi ---------- */
const osend = o => {
  if (OL.ws && OL.ws.readyState === 1) OL.ws.send(JSON.stringify(o));
  else toast('Belum terhubung ke server');
};
function olConnect() {
  if (location.protocol == 'file:') { olUI(); return }
  const ws = new WebSocket((location.protocol == 'https:' ? 'wss://' : 'ws://') + location.host);
  OL.ws = ws;
  ws.onopen = () => { OL.on = true; olUI(); osend({ t: 'hello', pid: OL.pid, name: OL.name, code: OL.code }) };
  ws.onmessage = e => olMsg(JSON.parse(e.data));
  ws.onclose = () => { OL.on = false; olUI(); setTimeout(olConnect, 2000) };
}

function olMsg(m) {
  if (m.t == 'err' || m.t == 'info') return toast(m.msg);
  if (m.t == 'friends') { OL.friends = m.list; OL.reqs = m.reqs; return olUI() }
  if (m.t == 'invite') { OL.inv = m; toast('Undangan dari ' + m.from); return olUI() }
  if (m.t == 'left') { OL.code = null; OL.st = null; OL.lastN = 0; return olUI() }
  if (m.t == 'state') {
    const was = OL.st;
    if (m.code != OL.code) OL.lastN = 0;
    OL.code = m.code; OL.color = m.color; OL.st = m;
    if (m.waiting) { if (!was || !was.waiting) toast('Room ' + m.code + ' dibuat, bagikan kodenya'); return olUI() }
    if (was && was.waiting) toast('Lawan bergabung!');
    return olBoard(m, was);
  }
}

/* Tampilkan posisi dari server. Server adalah sumber kebenaran. */
function olBoard(m, was) {
  const n = new Chess();
  if (m.pgn) n.load_pgn(m.pgn);
  const t = new Chess(), fs = [t.fen()];
  for (const san of n.history()) { t.move(san); fs.push(t.fen()) }
  const hv = n.history({ verbose: true }), lm = hv[hv.length - 1], nl = hv.length, oldN = OL.lastN || 0;
  OL.lastN = nl;
  g = n; fens = fs; view = fs.length - 1; sel = pre = null; busy = false; puz = false;
  mode = 'pvp'; tc = null; lvl = 0; me = m.color; flip = m.color == 'b'; OLG = true; OL.hint = null;
  over = m.over ? m.over.text : null;
  if (m.over && localStorage.getItem('catur-rec') !== m.code + m.pgn) {
    localStorage.setItem('catur-rec', m.code + m.pgn);
    record(m.over.win == 'draw' ? null : m.over.win);
    touch(); snd.end();
  }
  const opp = lm && lm.color != m.color;
  if (opp && nl > oldN) { if (lm.captured) { snd.cap(); fx(lm.to) } else snd.move() }
  if (!inLobby || !was || was.waiting) toGame();
  else render(!!opp);
  olUI();
}

/* ---------- Panel lobby ---------- */
function olUI() {
  const q = id => document.getElementById(id);
  if (!q('ol-id')) return;
  q('ol-id').textContent = OL.pid;
  q('ol-st').textContent = OL.on ? '🟢 terhubung' : (location.protocol == 'file:' ? '⚠️ buka lewat server.js' : '🔴 terputus, mencoba lagi…');
  const R = q('ol-room'); R.innerHTML = '';
  if (OL.code && OL.st) {
    if (OL.st.waiting) {
      R.append(mk('div', 'mu', 'Menunggu lawan. Bagikan kode ini:'), mk('div', 'ol-code', OL.code));
      const b = mk('button', null, 'Batalkan room'); b.onclick = () => osend({ t: 'leave' });
      R.appendChild(b);
    } else {
      const off = OL.st.off[OL.color == 'w' ? 'b' : 'w'];
      R.appendChild(mk('div', 'mu', 'Room ' + OL.code + ' · kamu ' + (OL.color == 'w' ? 'Putih' : 'Hitam') + (off ? ' · lawan terputus, menunggu…' : '')));
      const b = mk('button', 'g', OL.st.over ? 'Lihat hasil' : 'Lanjutkan permainan');
      b.onclick = () => olBoard(OL.st, null);
      R.appendChild(b);
    }
  }
  const F = q('ol-fr'); F.innerHTML = '';
  if (!OL.friends.length) F.appendChild(mk('div', 'empty', 'Belum ada teman. Tambahkan dengan ID mereka.'));
  for (const f of OL.friends) {
    const row = mk('div', 'hr'), o = mk('div', 'o', f.name);
    o.appendChild(mk('small', null, f.pid + ' · ' + (f.online ? '🟢 online' : '⚪ offline')));
    const b = mk('button', null, 'Undang');
    b.onclick = () => osend({ t: 'invite', pid: f.pid });
    row.append(o, b); F.appendChild(row);
  }
  const RQ = q('ol-req'); RQ.innerHTML = '';
  for (const r of OL.reqs) {
    const row = mk('div', 'hr'), o = mk('div', 'o', r.name + ' ingin berteman');
    const b = mk('button', 'g', 'Terima'); b.onclick = () => osend({ t: 'facc', pid: r.pid });
    row.append(o, b); RQ.appendChild(row);
  }
  const I = q('ol-inv'); I.innerHTML = '';
  if (OL.inv) {
    const row = mk('div', 'hr'), o = mk('div', 'o', 'Undangan dari ' + OL.inv.from);
    o.appendChild(mk('small', null, 'Kode ' + OL.inv.code));
    const b = mk('button', 'g', 'Gabung');
    b.onclick = () => { osend({ t: 'join', code: OL.inv.code }); OL.inv = null; olUI() };
    row.append(o, b); I.appendChild(row);
  }
}

const HP = document.createElement('section');
HP.className = 'olp';
HP.innerHTML = '<h4>Mabar Online</h4>' +
  '<div class="mu">ID kamu: <b id="ol-id"></b> · <span id="ol-st"></span></div>' +
  '<div class="ol-r"><input id="ol-nm" maxlength="16" placeholder="Nama kamu"><button id="ol-sv">Simpan</button></div>' +
  '<div class="ol-r"><button class="g" id="ol-cr" style="flex:1">➕ Buat room</button></div>' +
  '<div class="ol-r"><input id="ol-cd" maxlength="5" placeholder="Kode undangan" style="text-transform:uppercase"><button id="ol-jn">Gabung</button></div>' +
  '<div id="ol-room"></div>' +
  '<h4>Teman</h4>' +
  '<div class="ol-r"><input id="ol-fid" maxlength="6" placeholder="ID teman" style="text-transform:uppercase"><button id="ol-fa">Tambah</button></div>' +
  '<div id="ol-req"></div><div id="ol-fr"></div><div id="ol-inv"></div>';
$('#t-home').insertBefore(HP, $('#t-home .pcard').nextSibling);
$('#ol-nm').value = OL.name;
$('#ol-sv').onclick = () => {
  const v = $('#ol-nm').value.trim(); if (!v) return;
  OL.name = v; localStorage.setItem('catur-nm', v);
  osend({ t: 'hello', pid: OL.pid, name: v, code: OL.code });
};
$('#ol-cr').onclick = () => osend({ t: 'create' });
$('#ol-jn').onclick = () => { const c = $('#ol-cd').value.trim().toUpperCase(); if (c) osend({ t: 'join', code: c }) };
$('#ol-fa').onclick = () => {
  const p = $('#ol-fid').value.trim().toUpperCase(); if (!p) return;
  osend({ t: 'fadd', pid: p }); $('#ol-fid').value = '';
};
$('#f1').onclick = () => $('#ol-fid').focus();
$('#blob').addEventListener('click', () => setTimeout(olUI, 0));

/* ---------- Efek visual: getar layar dan partikel saat makan bidak ---------- */
function fx(sq) {
  bd.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(3px,-2px)' }, { transform: 'translate(0,0)' }], { duration: 200 });
  const e = bd.querySelector('[data-sq=' + sq + ']'); if (!e) return;
  const cx = e.offsetLeft + e.offsetWidth / 2, cy = e.offsetTop + e.offsetHeight / 2;
  for (let i = 0; i < 14; i++) {
    const p = mk('span', 'pt'), a = Math.random() * 6.28, d = 20 + Math.random() * 40;
    bd.appendChild(p);
    p.style.left = cx + 'px'; p.style.top = cy + 'px';
    p.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: 'translate(calc(-50% + ' + Math.cos(a) * d + 'px),calc(-50% + ' + Math.sin(a) * d + 'px)) scale(.2)', opacity: 0 }
    ], { duration: 450, easing: 'ease-out' }).onfinish = () => p.remove();
  }
}

/* ---------- Hint: langkah terbaik menurut mesin bot (kedalaman 2) ---------- */
function hint() {
  if (!latest() || over) return;
  if (OLG && g.turn() != OL.color) return toast('Tunggu giliranmu');
  const m = HENG.ai(HENG.fromFen(g.fen()), 2, 0);
  if (!m) return;
  OL.hint = { from: idx2sq(m.f), to: idx2sq(m.t) };
  render();
  toast('Petunjuk: ' + OL.hint.from + ' → ' + OL.hint.to);
}

/* ---------- Reset ---------- */
function resetGame() {
  if (OLG) return toast('Reset tidak tersedia di mabar online');
  if (puz) return startPuzzle();
  enter(LASTO);
}

/* ---------- Pembungkus fungsi utama (fungsi global dapat diganti) ---------- */
const _en = enter;
enter = function (o) { OLG = false; LASTO = o; _en(o) };

const _sp = startPuzzle;
startPuzzle = function () { OLG = false; _sp() };

const _dm = doMove;
doMove = function (m) {
  if (OLG) {
    if (g.turn() != OL.color) { toast('Bukan giliranmu'); return false }
    if (over) return false;
  }
  OL.hint = null;
  const cap = !!g.get(m.to);
  const L = live; live = false;          // hasil akhir dicatat dari server, bukan dari sini
  const ok = _dm(m);
  live = L;
  if (ok && cap) fx(m.to);
  if (ok && OLG) osend({ t: 'move', from: m.from, to: m.to, promotion: m.promotion });
  return ok;
};

const _rn = render;
render = function (a) {
  _rn(a);
  if (OL.hint) for (const k of [OL.hint.from, OL.hint.to]) {
    const e = bd.querySelector('[data-sq=' + k + ']'); if (e) e.classList.add('hl');
  }
};

const _st = status;
status = function () {
  _st();
  if (OLG && OL.st) {
    const off = OL.st.off[OL.color == 'w' ? 'b' : 'w'];
    $('#stat').textContent = '🌐 ' + $('#stat').textContent + (off ? ' · lawan terputus' : '');
  }
};

/* ---------- Tombol Reset dan Hint di panel permainan ---------- */
const acts2 = document.createElement('div');
acts2.style.cssText = 'display:flex;gap:6px';
const bR = mk('button', null, '↺ Reset'), bH = mk('button', 'g', '💡 Hint');
bR.style.flex = '1'; bH.style.flex = '1';
bR.onclick = resetGame; bH.onclick = hint;
acts2.append(bR, bH);
$('aside').insertBefore(acts2, $('#acts'));

olConnect();
olUI();
