const express = require('express');
const app = express();
app.use(express.json());

let state = {
  slouching: false,
  distanceCm: 45,
  slouchCount: 0,
  totalReadings: 0,
  goodReadings: 0,
  logs: []
};

app.post('/api/telemetry', (req, res) => {
  const { slouching, distanceCm } = req.body;
  if (slouching && !state.slouching) state.slouchCount++;
  state.slouching = Boolean(slouching);
  state.distanceCm = Number(distanceCm) || 0;

  state.totalReadings++;
  if (!state.slouching) state.goodReadings++;

  state.logs.unshift({
    time: new Date().toLocaleTimeString(),
    status: state.slouching ? 'SLOUCHING (Flag Raised)' : 'GOOD POSTURE',
    distanceCm: state.distanceCm.toFixed(1)
  });
  state.logs = state.logs.slice(0, 15);
  res.json({ ok: true });
});

app.post('/api/reset', (req, res) => {
  state.slouchCount = 0;
  state.totalReadings = 0;
  state.goodReadings = 0;
  state.logs = [];
  res.json({ ok: true });
});

app.get('/api/state', (req, res) => res.json(state));

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html><head><title>SlouchBot Telemetry</title>
  <style>
    body{font-family:system-ui;max-width:650px;margin:40px auto;background:#0f172a;color:#f8fafc;padding:20px}
    .card{background:#1e293b;padding:20px;border-radius:12px;margin-bottom:20px}
    .bad{color:#f87171;font-weight:bold}.good{color:#4ade80;font-weight:bold}.warn{color:#facc15;font-weight:bold}
    button{background:#3b82f6;color:white;border:none;padding:10px 16px;border-radius:8px;font-weight:600;cursor:pointer;margin-top:10px}
    button:hover{background:#2563eb}
  </style></head>
  <body><h1>SlouchBot Live Telemetry</h1>
  <div class="card">
    <h2 id="status">Loading...</h2>
    <p id="postureRating"></p>
    <p id="stats"></p>
    <button onclick="resetStats()">Reset Count & Logs</button>
  </div>
  <div class="card"><h3>Recent Events</h3><ul id="logs"></ul></div>
  <script>
    async function resetStats() {
      await fetch('/api/reset', { method: 'POST' });
    }

    setInterval(async () => {
      const r = await fetch('/api/state');
      const d = await r.json();

      document.getElementById('status').innerHTML = d.slouching
        ? '<span class="bad">SLOUCHING - FLAG UP</span>'
        : '<span class="good">UPRIGHT - FLAG DOWN</span>';

      const pct = d.totalReadings > 0 ? Math.round((d.goodReadings / d.totalReadings) * 100) : 100;
      let rating = '<span class="good">Overall Posture: GOOD (' + pct + '% upright)</span>';
      if (pct < 60) rating = '<span class="bad">Overall Posture: BAD (' + pct + '% upright)</span>';
      else if (pct < 85) rating = '<span class="warn">Overall Posture: FAIR (' + pct + '% upright)</span>';

      document.getElementById('postureRating').innerHTML = rating;
      document.getElementById('stats').innerText =
        'Distance: ' + d.distanceCm.toFixed(1) + ' cm | Total Slouches: ' + d.slouchCount;
      document.getElementById('logs').innerHTML = d.logs
        .map(l => '<li>[' + l.time + '] ' + l.status + ' (' + l.distanceCm + ' cm)</li>')
        .join('');
    }, 1000);
  </script></body></html>`);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Listening on', PORT));
