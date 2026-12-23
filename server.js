<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>MENISKUS</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b0f14">
<style>
:root{
  --bg:#0b0f14;--panel:#121821;--line:rgba(238,242,246,.12);
  --fg:#eef2f6;--mut:#8d99a8;--ac:#d97706;--ac-soft:rgba(217,119,6,.16);
  --danger:#e11d48;--ok:#cbd5e1;
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;min-height:100%;background:radial-gradient(circle at 50% -10%,#1a2330 0%,var(--bg) 64%);color:var(--fg);font:15px/1.45 "Inter",system-ui,-apple-system,sans-serif;padding:env(safe-area-inset-top,0) 0 env(safe-area-inset-bottom,0)}
.wrap{max-width:460px;margin:0 auto;padding:16px 14px 40px}
.bar{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.mark{display:flex;align-items:center;gap:10px}
.mark b{letter-spacing:.22em;font-size:15px;font-weight:700}
.mark small{display:block;color:var(--mut);font-size:11px;letter-spacing:.08em;text-transform:uppercase}
.icon-btn{width:38px;height:38px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--fg);display:grid;place-items:center;cursor:pointer}
.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:12px}
label{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:var(--mut);margin-bottom:6px}
input{width:100%;padding:12px 13px;border-radius:10px;border:1px solid var(--line);background:#0b0f14;color:var(--fg);font:inherit;outline:none}
input:focus{border-color:var(--ac)}
button{font:inherit;font-weight:600;border-radius:11px;padding:12px 14px;border:1px solid var(--line);background:rgba(238,242,246,.04);color:var(--fg);cursor:pointer;transition:transform .08s ease,border-color .15s ease}
button:active{transform:scale(.98)}
button:disabled{opacity:.35;cursor:not-allowed}
.primary{background:var(--ac);border-color:var(--ac);color:#0b0f14}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.join-row{display:grid;grid-template-columns:1fr auto;gap:8px;margin-top:10px}
.sigil{width:54px;height:54px;flex:0 0 auto;border-radius:14px;border:1px solid var(--line);background:#0b0f14;display:grid;place-items:center}
.prof-head{display:flex;align-items:center;gap:12px}
.seed-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:8px}
.seed-btn{padding:8px 0;font-size:12px;letter-spacing:.06em}
.seed-btn.on{border-color:var(--ac);background:var(--ac-soft);color:#fde68a}
.room-code{font-size:38px;font-weight:700;letter-spacing:.28em;text-align:center;padding:8px 0 12px;font-variant-numeric:tabular-nums}
.roster{display:flex;flex-direction:column;gap:7px;margin:10px 0 14px}
.member{display:flex;align-items:center;justify-content:space-between;padding:9px 11px;border-radius:12px;border:1px solid var(--line);background:#0b0f14}
.member-l{display:flex;align-items:center;gap:10px}
.tag{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--mut)}
.seg{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:12px}
.seg button.on{border-color:var(--ac);background:var(--ac-soft);color:#fde68a}
.spotlight{display:flex;align-items:center;justify-content:space-between;padding:11px 13px;border-radius:14px;border:1.5px solid var(--line);background:var(--panel);margin-bottom:10px}
.spotlight.active{border-color:var(--ac);box-shadow:0 0 0 1px rgba(217,119,6,.25)}
.spotlight.crit{border-color:var(--danger)}
.timer{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ac)}
canvas#vessel{width:100%;height:280px;display:block;border-radius:16px;border:1px solid var(--line);background:#080c11}
.valve-box{margin-top:10px}
.valve-track{position:relative;height:56px;border-radius:14px;border:1px solid var(--line);background:#0b0f14;overflow:hidden;touch-action:none;user-select:none}
.valve-fill{position:absolute;inset:0 auto 0 0;width:0;background:linear-gradient(90deg,rgba(203,213,225,.22),rgba(217,119,6,.55))}
.valve-label{position:relative;z-index:1;height:100%;display:flex;align-items:center;justify-content:space-between;padding:0 16px;font-weight:600;letter-spacing:.06em}
.tactics{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
.status-line{text-align:center;min-height:22px;margin:10px 0 4px;color:var(--mut);font-size:13px}
.status-line.alert{color:#fda4af;font-weight:600}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:8px 4px;border-bottom:1px solid var(--line);text-align:center}
th:first-child,td:first-child{text-align:left}
.err{color:#fda4af;text-align:center;min-height:20px;font-size:13px;margin-top:8px}
[hidden]{display:none!important}
</style>
</head>
<body>
<div class="wrap">
  <div class="bar">
    <div class="mark">
      <svg class="sigil" style="width:38px;height:38px;border-radius:10px" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="13" fill="none" stroke="#eef2f6" stroke-width="1.5"/>
        <path d="M9 23 Q20 17 31 23" fill="none" stroke="#d97706" stroke-width="2"/>
      </svg>
      <div><b>MENISKUS</b><small>Druck &amp; Raum</small></div>
    </div>
    <div style="display:flex;gap:6px">
      <button class="icon-btn" id="openProf" title="Siegel">◈</button>
      <button class="icon-btn" id="openStats" title="Bilanz">▤</button>
      <button class="icon-btn" id="toggleAudio" title="Ton">♪</button>
    </div>
  </div>

  <section id="vHome">
    <div class="card">
      <div class="prof-head">
        <div class="sigil" id="homeSigil"></div>
        <div style="flex:1">
          <label for="inpName">Rufname</label>
          <input id="inpName" maxlength="14" placeholder="Dein Name">
        </div>
      </div>
      <div class="grid2">
        <button class="primary" id="btnCreate">Raum öffnen</button>
        <button id="btnSolo">Testlauf (Solo)</button>
      </div>
      <div class="join-row">
        <input id="inpCode" maxlength="4" inputmode="numeric" placeholder="4-stelliger Code">
        <button id="btnJoin">Eintreten</button>
      </div>
    </div>
  </section>

  <section id="vProf" hidden>
    <button id="backHomeProf" style="width:100%;margin-bottom:10px">← Zurück</button>
    <div class="card">
      <label for="profName">Rufname</label>
      <input id="profName" maxlength="14">
      <label style="margin-top:12px">Geometrisches Siegel</label>
      <div class="seed-grid" id="seedGrid"></div>
      <button class="primary" id="saveProf" style="width:100%;margin-top:14px">Siegel übernehmen</button>
    </div>
  </section>
