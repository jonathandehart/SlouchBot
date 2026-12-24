const express = require('express');
const app = express();
app.use(express.json());

let state = { slouching: false, distanceCm: 45, slouchCount: 0, logs: [] };

app.post('/api/telemetry', (req, res) => {
  const { slouching, distanceCm } = req.body;
  if (slouching && !state.slouching) state.slouchCount++;
  state.slouching = Boolean(slouching);
  state.distanceCm = Number(distanceCm) || 0;
  state.logs.unshift({
    time: new Date().toLocaleTimeString(),
    status: state.slouching ? 'SLOUCHING (Flag Raised)' : 'GOOD POSTURE',
    distanceCm: state.distanceCm.toFixed(1)
  });
  state.logs = state.logs.slice(0, 15);
  res.json({ ok: true });
});

app.get('/api/state', (req, res) => res.json(state));

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html><head><title>SlouchBot Telemetry</title>
  <style>body{font-family:system-ui;max-width:650px;margin:40px auto;background:#0f172a;color:#f8fafc;padding:20px}
  .card{background:#1e293b;padding:20px;border-radius:12px;margin-bottom:20px}
  .bad{color:#f87171;font-weight:bold}.good{color:#4ade80;font-weight:bold}</style></head>
  <body><h1>SlouchBot Live Telemetry</h1>
  <div class="card"><h2 id="status">Loading...</h2><p id="stats"></p></div>
  <div class="card"><h3>Recent Events</h3><ul id="logs"></ul></div>
  <script>setInterval(async()=>{const r=await fetch('/api/state');const d=await r.json();
  document.getElementById('status').innerHTML=d.slouching?'<span class="bad">SLOUCHING - FLAG UP</span>':'<span class="good">UPRIGHT - FLAG DOWN</span>';
  document.getElementById('stats').innerText='Distance: '+d.distanceCm.toFixed(1)+' cm | Total Slouches: '+d.slouchCount;
  document.getElementById('logs').innerHTML=d.logs.map(l=>'<li>['+l.time+'] '+l.status+' ('+l.distanceCm+' cm)</li>').join('');
  },1000);</script></body></html>`);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Listening on', PORT));
