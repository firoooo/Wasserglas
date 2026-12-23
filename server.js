const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const indexPath = path.join(__dirname, "index.html");

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("ok");
  }
  fs.readFile(indexPath, (err, data) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("index.html fehlt");
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
const rooms = new Map();

function broadcast(room, payload) {
  const msg = JSON.stringify(payload);
  for (const p of room.players) {
    if (p.ws && p.ws.readyState === 1) p.ws.send(msg);
  }
}

function publicState(room) {
  return {
    type: "state",
    code: room.code,
    mode: room.mode,
    rounds: room.rounds,
    round: room.round,
    turn: room.turn,
    dir: room.dir,
    status: room.status,
    pressure: room.pressure,
    foam: room.foam,
    loserId: room.loserId,
    players: room.players.map(p => ({
      id: p.id, name: p.name, seed: p.seed, losses: p.losses, tacticsLeft: p.tacticsLeft
    }))
  };
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

wss.on("connection", ws => {
  let current = null;
  let playerId = null;

  ws.on("message", raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }

    if (m.type === "create") {
      const code = String(Math.floor(1000 + Math.random() * 9000));
      playerId = "p_" + Math.random().toString(36).slice(2, 8);
      const room = {
        code, mode: "valve", rounds: 5, round: 0, turn: 0, dir: 1,
        status: "lobby", pressure: 0, foam: 0, loserId: null,
        players: [{ id: playerId, name: (m.name || "Spieler").slice(0, 14), seed: m.seed || "A1", losses: 0, tacticsLeft: 1, ws }]
      };
      rooms.set(code, room);
      current = room;
      send(ws, { type: "joined", code, playerId });
      broadcast(room, publicState(room));
    }

    if (m.type === "join") {
      const code = String(m.code || "").trim();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: "error", text: "Raum nicht gefunden." });
      if (room.players.length >= 6) return send(ws, { type: "error", text: "Raum ist voll." });
      playerId = "p_" + Math.random().toString(36).slice(2, 8);
      room.players.push({ id: playerId, name: (m.name || "Gast").slice(0, 14), seed: m.seed || "B2", losses: 0, tacticsLeft: 1, ws });
      current = room;
      send(ws, { type: "joined", code, playerId });
      broadcast(room, publicState(room));
    }

    if (!current || !playerId) return;
    const isHost = current.players[0]?.id === playerId;

    if (m.type === "config" && isHost && current.status === "lobby") {
      if ([3, 5, 8].includes(m.rounds)) current.rounds = m.rounds;
      if (["valve", "surge", "blind"].includes(m.mode)) current.mode = m.mode;
      broadcast(current, publicState(current));
    }

    if (m.type === "start" && isHost && current.players.length >= 2) {
      current.round = 1; current.turn = 0; current.dir = 1; current.status = "play";
      current.pressure = 0; current.foam = 0; current.loserId = null;
      current.players.forEach(p => { p.losses = 0; p.tacticsLeft = 1; });
      broadcast(current, publicState(current));
    }

    if (m.type === "pulse" && current.status === "play") {
      const active = current.players[current.turn];
      if (!active || active.id !== playerId) return;
      const power = Math.max(4, Math.min(26, Number(m.power) || 10));
      const foamAdd = Math.max(0, (power - 12) * 0.9);
      current.pressure = Math.min(100, current.pressure + power);
      current.foam = Math.min(35, current.foam + foamAdd);

      if (current.pressure + current.foam * 0.45 >= 100) {
        current.status = "over";
        current.loserId = active.id;
        active.losses++;
      } else {
        const n = current.players.length;
        current.turn = (current.turn + current.dir + n) % n;
      }
      broadcast(current, publicState(current));
    }

    if (m.type === "vent" && current.status === "play") {
      const active = current.players[current.turn];
      if (!active || active.id !== playerId || active.tacticsLeft <= 0) return;
      active.tacticsLeft--;
      current.foam = Math.max(0, current.foam - 22);
      current.pressure = Math.max(0, current.pressure - 6);
      if (m.reverse) current.dir *= -1;
      broadcast(current, publicState(current));
    }

    if (m.type === "nextRound" && isHost && current.status === "over") {
      if (current.round >= current.rounds) {
        current.status = "final";
      } else {
        current.round++;
        current.turn = (current.round - 1) % current.players.length;
        current.dir = 1;
        current.pressure = 0;
        current.foam = 0;
        current.loserId = null;
        current.status = "play";
      }
      broadcast(current, publicState(current));
    }
  });

  ws.on("close", () => {
    if (!current || !playerId) return;
    current.players = current.players.filter(p => p.id !== playerId);
    if (current.players.length === 0) {
      rooms.delete(current.code);
    } else {
      if (current.turn >= current.players.length) current.turn = 0;
      broadcast(current, publicState(current));
    }
  });
});

server.listen(PORT, () => console.log("MENISKUS läuft auf Port", PORT));
