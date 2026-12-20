/* ===== pelatih.js: bilah pelatih, penilaian langkah, hint, obrolan pelatih, bilah aksi bawah =====
   Dimuat setelah online.js. Penilaian memakai mesin alpha-beta yang sama dengan bot (tanpa AI eksternal). */

const PCSS = document.createElement('style');
PCSS.textContent =
  '#ev{display:none!important}' +
  'aside>div:nth-child(n+3){display:none!important}' +
  '#game{padding-bottom:84px}' +
  '#coach{display:flex;align-items:center;gap:8px;padding:4px 2px 6px}' +
  '.cav{width:54px;height:54px;border-radius:10px;background:#7a1f1f;display:flex;align-items:center;justify-content:center;font-size:30px;flex:none}' +
  '.cbub{flex:1;background:#fff;color:#222;border-radius:12px;padding:8px 10px;font-size:14px;line-height:1.35;min-height:40px}' +
  '#cchat{flex:none;padding:8px 10px}' +
  '#evh{height:10px;background:#444;border-radius:4px;position:relative;overflow:hidden;margin:2px 0 2px}' +
  '#evh i{position:absolute;left:0;top:0;bottom:0;width:50%;background:#f3f3f3;transition:width .4s}' +
  '#evt{display:flex;justify-content:space-between;font-size:12px;color:var(--mu);margin-bottom:4px}' +
  '.bdg{position:absolute;right:-3px;top:-3px;width:20px;height:20px;border-radius:50%;color:#fff;font:700 12px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;z-index:5;border:2px solid #fff}' +
  '.bdg.g{background:#81b64c}.bdg.b{background:#e0453a}' +
  '.gbar{position:fixed;left:0;right:0;bottom:0;background:var(--pn);border-top:1px solid var(--bd);display:flex;justify-content:space-around;padding:6px 4px calc(6px + env(safe-area-inset-bottom,0px));z-index:40}' +
  '.gbar button{background:none;border:0;font-size:12px;color:var(--fg);display:flex;flex-direction:column;align-items:center;gap:2px;flex:1;padding:4px}' +
  '.gbar .i{font-size:20px}' +
  '.chatlog{flex:1;overflow:auto;display:flex;flex-direction:column;gap:6px;min-height:200px;padding:4px 0}' +
  '.cm{padding:7px 10px;border-radius:10px;max-width:85%;font-size:14px;line-height:1.35}' +
  '.cm.c{background:var(--bg);align-self:flex-start}.cm.u{background:var(--gr);color:#fff;align-self:flex-end}';
document.head.appendChild(PCSS);

/* Mesin dengan ekspor tambahan untuk analisis */
const HX = new Function(document.getElementById('eng').textContent + ';return{legal,apply,srch,ev,fromFen,ai}')();

/* ---------- Analisis ---------- */
const CH = { n: -1, badge: null, last: null };

// Semua langkah legal untuk posisi fen, nilai dari sudut pandang pemain yang jalan (terurut terbaik dulu)
function rootMoves(fen) {
  const s = HX.fromFen(fen);
  return HX.legal(s)
    .map(m => ({ m, v: -HX.srch(HX.apply(s, m), 1, -1e9, 1e9) }))
    .sort((a, b) => b.v - a.v);
}
const sanOf = (fen, m) => new Chess(fen).move({ from: idx2sq(m.f), to: idx2sq(m.t), promotion: 'q' }).san;

function bubble(t) { $('#cbub').textContent = t }
function logMsg(t, user) {
  const d = mk('div', 'cm ' + (user ? 'u' : 'c'), t);
  const L = document.getElementById('clog');
  if (L) { L.appendChild(d); L.scrollTop = L.scrollHeight }
}

// Dipanggil setiap kali papan digambar ulang: menilai langkah baru sekali saja
function analyze() {
  const n = g.history().length, prevN = CH.n;
  CH.n = n;
  if (n !== prevN + 1 || puz || !latest() || n < 1) return;
  const hv = g.history({ verbose: true }), lm = hv[n - 1], pre = fens[n - 1];
  const roots = rootMoves(pre);
  if (!roots.length) return;
  const best = roots[0];
  const pl = roots.find(r => idx2sq(r.m.f) == lm.from && idx2sq(r.m.t) == lm.to);
  if (!pl) return;
  const loss = best.v - pl.v;
  const bestSan = sanOf(pre, best.m);
  const isBest = pl === best || loss <= 5;
  let t, good = null;
  if (g.in_checkmate()) { t = 'Skakmat! Permainan selesai.'; good = true }
  else if (/[kq]/.test(lm.flags)) { t = 'Rokade yang bagus, rajamu sudah aman.'; good = true }
  else if (loss <= 15) { t = isBest ? 'Langkah terbaik!' : 'Langkah yang sangat bagus.'; good = true }
  else if (loss <= 60) { t = 'Bagus, posisimu tetap baik.'; good = true }
  else if (loss <= 150) { t = 'Kurang tepat, masih bisa diperbaiki.'; good = null }
  else { t = 'Blunder! Langkah ini merugikan posisimu.'; good = false }
  if (!isBest && loss > 60) t += ' Yang lebih baik: ' + bestSan + '.';
  const mover = lm.color == 'w' ? 'Putih' : 'Hitam';
  CH.last = { san: lm.san, text: t, mover, loss, bestSan };
  CH.badge = good === true ? { sq: lm.to, k: 'g' } : good === false ? { sq: lm.to, k: 'b' } : null;
  bubble(t);
  logMsg(mover + ' ' + lm.san + ': ' + t, false);
}

function updEval() {
  const v = HX.ev(HX.fromFen(fens[view])) / 100;
  const pct = 100 / (1 + Math.exp(-v * 100 / 400));
  const bar = document.querySelector('#evh i');
  if (bar) bar.style.width = pct + '%';
  const t = document.getElementById('evl');
  if (t) t.textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
}

/* ---------- Render: tambah analisis, lencana ✓/✕, dan bilah evaluasi ---------- */
const _rn2 = render;
render = function (a) {
  analyze();
  _rn2(a);
  if (CH.badge && latest()) {
    const e = bd.querySelector('[data-sq=' + CH.badge.sq + ']');
    if (e) e.appendChild(mk('span', 'bdg ' + CH.badge.k, CH.badge.k == 'g' ? '✓' : '✕'));
  }
  updEval();
};

/* ---------- Hint ---------- */
function bestText() {
  if (!latest()) return 'Kembali ke posisi terakhir dulu ya.';
  if (over) return 'Permainan sudah selesai.';
  if (OLG && g.turn() != OL.color) return 'Sekarang giliran lawan, tunggu dulu ya.';
  const r = rootMoves(g.fen())[0];
  if (!r) return 'Tidak ada langkah yang bisa dimainkan.';
  const san = sanOf(g.fen(), r.m);
  OL.hint = { from: idx2sq(r.m.f), to: idx2sq(r.m.t) };
  render();
  return 'Coba ' + san + '. Kotak asal dan tujuannya sudah saya sorot.';
}
hint = function () { bubble(bestText()) };

/* ---------- Menyerah ---------- */
function resign() {
  if (over || !latest()) return;
  if (!confirm('Yakin ingin menyerah?')) return;
  if (OLG) return osend({ t: 'resign' });
  const loser = mode == 'bot' ? me : g.turn(), win = loser == 'w' ? 'b' : 'w';
  finish((loser == 'w' ? 'Putih' : 'Hitam') + ' menyerah', win);
}

/* ---------- Bilah aksi bawah (gaya Chess.com) ---------- */
const gb = mk('div', 'gbar');
gb.id = 'gbar';
const barBtn = (ic, label, fn) => { const b = mk('button', null); b.append(mk('span', 'i', ic), mk('span', null, label)); b.onclick = fn; return b };
gb.append(
  barBtn('☰', 'Pilihan', () => show('#m-pil')),
  barBtn('🏳️', 'Menyerah', () => resign()),
  barBtn('💡', 'Petunjuk', () => hint()),
  barBtn('↶', 'Urung', () => $('#bun').click())
);
document.getElementById('game').appendChild(gb);

const mp = mk('div', 'md'); mp.id = 'm-pil';
const mpb = mk('div', 'box'); mpb.appendChild(mk('h3', null, 'Pilihan'));
for (const [t, f] of [['↺ Reset', () => resetGame()], ['🔄 Putar papan', () => $('#bfl').click()],
  ['🔍 FEN / PGN', () => $('#bio').click()], ['⚙ Pengaturan', () => $('#bset').click()]]) {
  const b = mk('button', null, t); b.onclick = () => { hide('#m-pil'); f() }; mpb.appendChild(b);
}
const mpx = mk('button', null, 'Tutup'); mpx.onclick = () => hide('#m-pil');
mpb.appendChild(mpx); mp.appendChild(mpb); document.body.appendChild(mp);

/* ---------- Bilah pelatih di atas papan ---------- */
const coach = mk('div'); coach.id = 'coach';
coach.append(mk('div', 'cav', '🧑‍🏫'), mk('div', 'cbub'), mk('button', null, '💬'));
coach.lastChild.id = 'cchat';
$('#bc').insertBefore(coach, $('#bc').firstChild);
const evh = mk('div'); evh.id = 'evh'; evh.appendChild(document.createElement('i'));
const evt = mk('div'); evt.id = 'evt';
evt.append(mk('span', null, 'Putih'), mk('span', null, '0.00'), mk('span', null, 'Hitam'));
evt.children[1].id = 'evl';
$('#bc').insertBefore(evh, $('#stat'));
$('#bc').insertBefore(evt, $('#stat'));

/* ---------- Obrolan pelatih ---------- */
function coachReply(q) {
  q = q.toLowerCase();
  if (/tadi|terakhir|kenapa/.test(q))
    return CH.last ? CH.last.text + ' (' + CH.last.mover + ' ' + CH.last.san + ')' : 'Belum ada langkah yang bisa saya nilai.';
  if (/rokade|castl/.test(q)) {
    const can = HX.legal(HX.fromFen(g.fen())).some(m => m.cs);
    return can ? 'Rokade bisa dilakukan sekarang.' : 'Rokade belum bisa sekarang. Raja atau benteng sudah bergerak, atau jalurnya terhalang atau diserang.';
  }
  if (/status|posisi|nilai|materi/.test(q)) {
    const v = HX.ev(HX.fromFen(g.fen())) / 100;
    return 'Nilai posisi ' + (v >= 0 ? '+' : '') + v.toFixed(2) + ': ' +
      (Math.abs(v) < 0.3 ? 'hampir seimbang.' : v > 0 ? 'Putih sedikit lebih unggul.' : 'Hitam sedikit lebih unggul.');
  }
  if (/hint|petunjuk|saran|bagus|langkah|jalan|apa/.test(q)) return bestText();
  if (/halo|hai|\bhi\b/.test(q))
    return 'Halo! Coba tanya "langkah bagus?", "kenapa tadi?", "status posisi", atau "rokade?".';
  return 'Saya bisa membantu soal langkah terbaik (ketik "hint"), penilaian langkah terakhir ("kenapa tadi?"), status posisi, dan rokade.';
}

const mc = mk('div', 'md'); mc.id = 'm-coach';
const mcb = mk('div', 'box'); mcb.style.height = 'min(80vh,560px)';
const clog = mk('div', 'chatlog'); clog.id = 'clog';
const chips = mk('div'); chips.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
const ask = q => { logMsg(q, true); logMsg(coachReply(q), false) };
for (const q of ['Langkah bagus?', 'Kenapa tadi?', 'Status posisi', 'Rokade?']) {
  const c = mk('button', null, q); c.style.cssText = 'font-size:12px;padding:6px 8px'; c.onclick = () => ask(q); chips.appendChild(c);
}
const crow = mk('div'); crow.style.cssText = 'display:flex;gap:6px';
const cinp = mk('input'); cinp.id = 'cinp'; cinp.placeholder = 'Tanya pelatih…';
cinp.style.cssText = 'flex:1;min-width:0;background:var(--bg);color:var(--fg);border:1px solid var(--bd);border-radius:8px;padding:9px';
const csend = mk('button', 'g', 'Kirim');
const sendQ = () => { const v = cinp.value.trim(); if (!v) return; ask(v); cinp.value = '' };
csend.onclick = sendQ;
cinp.addEventListener('keydown', e => { if (e.key == 'Enter') sendQ() });
crow.append(cinp, csend);
const cclose = mk('button', null, 'Tutup'); cclose.onclick = () => hide('#m-coach');
mcb.append(mk('h3', null, '🧑‍🏫 Pelatih'), clog, chips, crow, cclose);
mc.appendChild(mcb); document.body.appendChild(mc);

$('#cchat').onclick = () => {
  if (!clog.childElementCount) logMsg('Halo! Saya pelatihmu. Tanyakan apa saja tentang permainan ini.', false);
  show('#m-coach');
};

/* ---------- Awal ---------- */
CH.n = g.history().length;
bubble('Ayo bermain! Saya akan menilai setiap langkahmu dan membantu bila kamu butuh.');
updEval();
