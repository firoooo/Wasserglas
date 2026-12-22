"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const MODES = { classic: 12, fast: 24, hidden: 12 }; // Prozent Wasser pro Sekunde
const FREE = ["blue", "mint"], PREM_SK = ["gold", "rose", "violet"];
const CODES = (process.env.PREMIUM_CODES || "").split(",").map(x => x.trim()).filter(Boolean);
const MIN = 5;        // Mindestmenge pro Zug in Prozent
const MAXP = 12;      // maximale Spielerzahl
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

function pub(r) {
  const hid = r.mode === "hidden" && r.status === "play";
  return {
    code: r.code, status: r.status, host: r.host, mode: r.mode,
    players: r.players.map(p => ({ id: p.id, name: p.name, connected: p.connected, losses: p.losses, skin: p.skin })),
    order: r.order, turn: r.turn, level: hid ? 0 : r.level, pouring: r.pouring,
    t0: r.t0, l0: hid ? 0 : r.l0, loser: r.loser, hint: r.hint, rate: r.rate
  };
}
function bcast(r) {
  const s = pub(r), now = Date.now();
  for (const p of r.players) send(p.ws, { t: "state", room: s, now, you: p.id });
}
function lvl(r) { return r.pouring ? Math.min(100, r.l0 + r.rate * (Date.now() - r.t0) / 1000) : r.level; }
function connected(r) { return r.players.filter(p => p.connected); }

function nextTurn(r) {
  const n = r.order.length;
  for (let i = 1; i <= n; i++) {
    const idx = (r.turn + i) % n;
    const p = r.players.find(x => x.id === r.order[idx]);
    if (p && p.connected) return idx;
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
  const l = lvl(r);
  r.pouring = false;
  if (l >= 100) {
    r.level = 100; r.status = "over"; r.loser = r.order[r.turn];
    const p = r.players.find(x => x.id === r.loser);
    if (p) p.losses++;
  } else if (l - r.l0 < MIN) {
    r.level = r.l0; r.hint = "Gieß mindestens ein bisschen!";
  } else {
    r.level = l; r.hint = ""; r.turn = nextTurn(r);
  }
}
function resetRound(r) {
  clearTimeout(r.timer);
  r.order = connected(r).map(p => p.id);
  r.status = "play"; r.turn = 0; r.level = 0; r.pouring = false; r.loser = null; r.hint = "";
}
// räumt den Raum nach Verbindungsänderungen auf
function check(r) {
  if (r.status === "lobby") r.players = r.players.filter(p => p.connected);
  if (r.status === "play" && connected(r).length < 2) {
    clearTimeout(r.timer);
    r.status = "lobby"; r.pouring = false; r.level = 0; r.loser = null;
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
        room = { code: newCode(), status: "lobby", mode: "classic", rate: 12, host: m.pid, players: [], order: [], turn: 0, level: 0, pouring: false, t0: 0, l0: 0, loser: null, hint: "" };
        rooms.set(room.code, room);
      } else {
        room = rooms.get(String(m.code || ""));
        if (!room) return send(ws, { t: "err", msg: "Diese Lobby gibt es nicht (mehr).", gone: true });
      }
      let p = room.players.find(x => x.id === m.pid);
      if (!p) {
        if (room.status !== "lobby") return send(ws, { t: "err", msg: "Das Spiel läuft schon.", gone: true });
        if (room.players.length >= MAXP) return send(ws, { t: "err", msg: "Die Lobby ist voll." });
        p = { id: m.pid, name, losses: 0, connected: false, ws: null, skin: "blue", premium: false };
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

    if (m.t === "start" && r.host === p.id && r.status === "lobby" && connected(r).length >= 2) {
      resetRound(r); bcast(r);
    } else if (m.t === "down" && r.status === "play" && !r.pouring && r.order[r.turn] === p.id) {
      startPour(r); bcast(r);
    } else if (m.t === "up" && r.pouring && r.order[r.turn] === p.id) {
      endPour(r); bcast(r);
    } else if (m.t === "again" && r.host === p.id && r.status === "over") {
      resetRound(r); check(r); bcast(r);
    } else if (m.t === "mode" && r.host === p.id && r.status === "lobby" && MODES[m.mode]) {
      r.mode = m.mode; r.rate = MODES[m.mode]; bcast(r);
    } else if (m.t === "skin") {
      const k = String(m.skin);
      if (FREE.includes(k) || (p.premium && PREM_SK.includes(k))) { p.skin = k; bcast(r); }
    } else if (m.t === "unlock") {
      const c = String(m.code || "").trim().slice(0, 40);
      if (c && CODES.includes(c)) { p.premium = true; send(ws, { t: "unlocked" }); }
      else send(ws, { t: "err", msg: "Ungültiger Premium-Code." });
    } else if (m.t === "leave") {
      p.connected = false; p.ws = null; ws.code = null;
      if (r.pouring && r.order[r.turn] === p.id) endPour(r);
      if (r.status === "play" && r.order[r.turn] === p.id && !r.pouring) r.turn = nextTurn(r);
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
    p.connected = false; p.ws = null;
    if (r.pouring && r.order[r.turn] === p.id) endPour(r);
    if (r.status === "play" && r.order[r.turn] === p.id && !r.pouring) r.turn = nextTurn(r);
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
