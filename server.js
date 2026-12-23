"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const MIN = 5;        // Mindestmenge pro Zug in Prozent
const MAXP = 6;       // maximale Spielerzahl
const MODES = { classic: 12, fast: 24, hidden: 12 }; // Prozent Wasser pro Sekunde
const ROUNDS = [3, 5, 10];
const SKIN_RE = /^[a-z0-9]{1,12}$/;
const INDEX = path.join(__dirname, "index.html");
const rooms = new Map();

const server = http.createServer((req, res) => {
  if (req.url === "/health") { res.end("ok"); return; }
  fs.readFile(INDEX, (e, d) => {
    if (e) { res.writeHead(500); res.end("Fehler"); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
    res.end(d);
  });
});
const wss = new WebSocketServer({ server, maxPayload: 2048 });

function newCode() {
  let c;
  do { c = String(1000 + Math.floor(Math.random() * 9000)); } while (rooms.has(c));
  return c;
}
function clean(s) { return String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 14); }
function okPid(s) { return typeof s === "string" && /^[a-z0-9]{8,40}$/i.test(s); }
function send(ws, o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
function emptySt() { return { pours: 0, water: 0, max: 0, ms: 0 }; }

function pub(r) {
  const hid = r.mode === "hidden" && r.status === "play";
  return {
    code: r.code, status: r.status, host: r.host, mode: r.mode,
    rounds: r.rounds, round: r.round, layers: hid ? [] : r.layers, history: r.history, duel: r.duel, challenge: r.challenge,
    players: r.players.map(p => ({
      id: p.id, name: p.name, connected: p.connected, losses: p.losses, skin: p.skin, avatar: p.avatar, title: p.title, prof: p.prof,
      st: { pours: p.st.pours, water: Math.round(p.st.water), max: Math.round(p.st.max), ms: Math.round(p.st.ms) }
    })),
    order: r.order, turn: r.turn, level: hid ? 0 : r.level, pouring: r.pouring,
    t0: r.t0, l0: hid ? 0 : r.l0, loser: r.loser, hint: r.hint, rate: r.rate
  };
}
function bcast(r) {
  const s = pub(r), now = Date.now();
  for (const p of r.players) send(p.ws, { t: "state", room: s, now, you: p.id });
}
function lvl(r) { return r.pouring ? Math.min(100, r.l0 + r.rate * (Date.now() - r.t0) / 1000) : r.level; }
function conn(r, id) { const p = r.players.find(x => x.id === id); return !!(p && p.connected); }
function connected(r) { return r.players.filter(p => p.connected); }
function participants(r) {
  const ids = r.duel ? r.duel : r.players.map(p => p.id);
  return ids.filter(id => conn(r, id));
}

function nextTurn(r) {
  const n = r.order.length;
  for (let i = 1; i <= n; i++) {
    const idx = (r.turn + i) % n;
    if (conn(r, r.order[idx])) return idx;
  }
  return r.turn;
}
function startPour(r) {
  r.pouring = true; r.t0 = Date.now(); r.l0 = r.level; r.hint = "";
  clearTimeout(r.timer);
  r.timer = setTimeout(() => { endPour(r); bcast(r); }, Math.ceil((100 - r.l0) / r.rate * 1000) + 5);
}
function endPour(r) {
  if (!r.pouring) return;
  clearTimeout(r.timer);
  const l = lvl(r), p = r.players.find(x => x.id === r.order[r.turn]);
  const ms = Math.min(Date.now() - r.t0, 20000);
  r.pouring = false;
  if (l >= 100) {
    r.level = 100; r.loser = r.order[r.turn];
    r.layers.push({ to: 100, sk: p ? p.skin : "quelle" });
    if (p) { p.losses++; p.st.pours++; p.st.water += 100 - r.l0; p.st.max = Math.max(p.st.max, 100 - r.l0); p.st.ms += ms; }
    r.history.push({ round: r.round, loser: r.loser });
    r.status = r.round >= r.rounds ? "final" : "over";
  } else if (l - r.l0 < MIN) {
    r.level = r.l0; r.hint = "Gieß mindestens ein bisschen!";
  } else {
    if (p) { p.st.pours++; p.st.water += l - r.l0; p.st.max = Math.max(p.st.max, l - r.l0); p.st.ms += ms; }
    r.layers.push({ to: Math.round(l * 10) / 10, sk: p ? p.skin : "quelle" });
    r.level = l; r.hint = ""; r.turn = nextTurn(r);
  }
}
function nextRound(r) {
  clearTimeout(r.timer);
  r.round++; r.order = participants(r);
  r.status = "play"; r.layers = []; r.turn = (r.round - 1) % Math.max(1, r.order.length);
  r.level = 0; r.pouring = false; r.loser = null; r.hint = "";
}
function startGame(r) {
  r.players.forEach(p => { p.losses = 0; p.st = emptySt(); });
  r.history = []; r.round = 0; r.challenge = null;
  nextRound(r);
}
function toLobby(r) {
  clearTimeout(r.timer);
  r.status = "lobby"; r.duel = null; r.challenge = null; r.round = 0; r.history = [];
  r.order = []; r.layers = []; r.turn = 0; r.level = 0; r.pouring = false; r.loser = null; r.hint = "";
}
// räumt den Raum nach Verbindungsänderungen auf
function check(r) {
  if (r.status === "lobby") r.players = r.players.filter(p => p.connected);
  if (r.challenge && (!conn(r, r.challenge.from) || !conn(r, r.challenge.to))) r.challenge = null;
  if (r.status === "play" && participants(r).length < 2) {
    toLobby(r);
    r.players = r.players.filter(p => p.connected);
    r.hint = "Zu wenige Spieler, zurück in der Lobby.";
  }
  const h = r.players.find(p => p.id === r.host && p.connected) || connected(r)[0];
  if (h) r.host = h.id;
  clearTimeout(r.del);
  if (connected(r).length === 0) {
    if (r.players.length === 0) { rooms.delete(r.code); return false; }
    r.del = setTimeout(() => rooms.delete(r.code), 5 * 60 * 1000);
  }
  return true;
}
function drop(r, p) {
  p.connected = false; p.ws = null;
  if (r.pouring && r.order[r.turn] === p.id) endPour(r);
  if (r.status === "play" && r.order[r.turn] === p.id && !r.pouring) r.turn = nextTurn(r);
}

wss.on("connection", ws => {
  ws.alive = true; ws.pid = null; ws.code = null; ws.cnt = 0;
  ws.on("pong", () => { ws.alive = true; });
  const rl = setInterval(() => { ws.cnt = 0; }, 1000);

  ws.on("message", raw => {
    if (++ws.cnt > 40) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== "string") return;
    const r = ws.code ? rooms.get(ws.code) : null;

    if (m.t === "create" || m.t === "join") {
      if (!okPid(m.pid)) return send(ws, { t: "err", msg: "Ungültige Kennung." });
      const name = clean(m.name);
      if (!name) return send(ws, { t: "err", msg: "Bitte Namen eingeben." });
      let room;
      if (m.t === "create") {
        room = { code: newCode(), status: "lobby", mode: "classic", rate: 12, rounds: 5, round: 0, layers: [], history: [], duel: null, challenge: null, host: m.pid, players: [], order: [], turn: 0, level: 0, pouring: false, t0: 0, l0: 0, loser: null, hint: "" };
        rooms.set(room.code, room);
      } else {
        room = rooms.get(String(m.code || ""));
        if (!room) return send(ws, { t: "err", msg: "Diese Lobby gibt es nicht (mehr).", gone: true });
      }
      let p = room.players.find(x => x.id === m.pid);
      if (!p) {
        if (room.status !== "lobby") return send(ws, { t: "err", msg: "Das Spiel läuft schon.", gone: true });
        if (room.players.length >= MAXP) return send(ws, { t: "err", msg: "Die Lobby ist voll (max. 6 Spieler)." });
        p = { id: m.pid, name, losses: 0, connected: false, ws: null, skin: "quelle", avatar: "tropfi", title: "", prof: null, st: emptySt() };
        room.players.push(p);
      }
      if (p.ws && p.ws !== ws) { p.ws.code = null; try { p.ws.close(); } catch {} }
      p.ws = ws; p.connected = true; p.name = name;
      ws.pid = m.pid; ws.code = room.code;
      check(room); bcast(room);
      return;
    }
    if (!r) return;
    const p = r.players.find(x => x.id === ws.pid);
    if (!p) return;
    const host = r.host === p.id;

    if (m.t === "start" && host && r.status === "lobby" && connected(r).length >= 2) {
      startGame(r); bcast(r);
    } else if (m.t === "down" && r.status === "play" && !r.pouring && r.order[r.turn] === p.id) {
      startPour(r); bcast(r);
    } else if (m.t === "up" && r.pouring && r.order[r.turn] === p.id) {
      endPour(r); bcast(r);
    } else if (m.t === "again" && host && r.status === "over") {
      nextRound(r); check(r); bcast(r);
    } else if (m.t === "again" && host && r.status === "final") {
      toLobby(r); check(r); bcast(r);
    } else if (m.t === "mode" && host && r.status === "lobby" && MODES[m.mode]) {
      r.mode = m.mode; r.rate = MODES[m.mode]; bcast(r);
    } else if (m.t === "rounds" && host && r.status === "lobby" && ROUNDS.includes(m.n)) {
      r.rounds = m.n; bcast(r);
    } else if (m.t === "challenge" && r.status === "lobby" && !r.challenge && m.to !== p.id && conn(r, m.to)) {
      r.challenge = { from: p.id, to: m.to }; r.hint = ""; bcast(r);
    } else if (m.t === "answer" && r.status === "lobby" && r.challenge && (p.id === r.challenge.to || p.id === r.challenge.from)) {
      const c = r.challenge; r.challenge = null; r.hint = "";
      if (m.accept && p.id === c.to) { r.duel = [c.from, c.to]; startGame(r); }
      else if (!m.accept && p.id === c.to) r.hint = p.name + " lehnt das Duell ab.";
      bcast(r);
    } else if (m.t === "skin") {
      const k = String(m.skin);
      if (SKIN_RE.test(k)) { p.skin = k; bcast(r); }
    } else if (m.t === "prof") {
      const n = v => Math.max(0, Math.min(1e6, Number(v) | 0)), x = m.s || {};
      p.avatar = /^[a-z0-9]{1,12}$/.test(String(m.avatar)) ? String(m.avatar) : "tropfi";
      p.title = clean(m.title).slice(0, 20);
      p.prof = { lv: n(m.lv), g: n(x.g), w: n(x.w), r: n(x.r), l: n(x.l), wa: n(x.wa), mx: n(x.mx), d: n(x.d), dw: n(x.dw) };
      bcast(r);
    } else if (m.t === "freq" || m.t === "fans") {
      const tg = r.players.find(x => x.id === m.to);
      if (tg && tg.connected && tg.id !== p.id) {
        send(tg.ws, m.t === "freq" ? { t: "freq", from: p.id, name: p.name, avatar: p.avatar } : { t: "fans", from: p.id, accept: !!m.accept, name: p.name, avatar: p.avatar });
      }
    } else if (m.t === "leave") {
      ws.code = null;
      drop(r, p);
      r.players = r.players.filter(x => x.id !== p.id || r.status !== "lobby");
      if (check(r)) bcast(r);
    }
  });

  ws.on("close", () => {
    clearInterval(rl);
    const r = ws.code ? rooms.get(ws.code) : null;
    if (!r) return;
    const p = r.players.find(x => x.id === ws.pid);
    if (!p || p.ws !== ws) return;
    drop(r, p);
    if (check(r)) bcast(r);
  });
});

setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.alive) return ws.terminate();
    ws.alive = false; try { ws.ping(); } catch {}
  });
}, 25000);

server.listen(PORT, () => console.log("Wasserglas läuft auf Port " + PORT));
