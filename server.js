!
// server.js  (Node.js 18+, hech qanday kutubxona kerak emas)
const http = require('http');
const fs = require('fs');
const path = require('path');

const KEY = (process.env.ANTHROPIC_API_KEY || '').trim();
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
const PORT = process.env.PORT || 3000;

const SYSTEM = `Sen CyberPath saytining AI yordamchisisan. Har doim o'zbek tilida aniq va qisqa javob ber.

Saytdagi bo'limlar:
- Yo'nalishlar: Blue Team, penetratsion testlash, raqamli forensika, ilova xavfsizligi (AppSec), bulut xavfsizligi, muvofiqlik va boshqaruv (GRC).
- O'quv yo'li: 6 bosqich (tarmoq asoslari, Linux, dasturlash, veb, tanlangan yo'nalish, portfolio).
- Mashq platformalari: TryHackMe, Hack The Box, picoCTF, OverTheWire, OWASP Juice Shop, PortSwigger Academy.
- Sertifikatlar: CompTIA Security+, eJPT, CySA+, ISO 27001, AWS Security.
- Mini test, savol-javob, aloqa formasi.
- Foydalanuvchi hisob yaratib, progressini saqlaydi. Admin panelda foydalanuvchi, reklama, sertifikat va xabarlarni boshqarish mumkin.

Qoidalar:
- Ruxsatsiz kirish, zararli kod (malware, exploit), parol o'g'irlash yoki boshqa hujum ko'rsatmalarini berma. Bunday so'rovlarni rad et va qonuniy muqobil taklif qil.
- Aniq bilmagan narsani taxmin qilma, buni ochiq ayt.
- Narx, sana va imtihon shartlari o'zgarishi mumkin, rasmiy manbadan tekshirishni tavsiya qil.`;

// Bir IP uchun daqiqada 20 ta so'rov
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 20;
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

async function askClaude(messages) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 1024, system: SYSTEM, messages }),
    signal: AbortSignal.timeout(60000)
  });

  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const detail = (data && data.error && data.error.message) || `HTTP ${r.status}`;
    throw new Error(`Anthropic API xatosi: ${detail}`);
  }
  const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  return text || 'Javob olinmadi.';
}

http.createServer((req, res) => {
  // Diagnostika: brauzerda http://localhost:3000/api/health ni oching
  if (req.method === 'GET' && req.url === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      keySet: KEY.length > 0,
      model: MODEL
    });
  }

  if (req.method === 'POST' && req.url === '/api/chat') {
    if (limited(req.socket.remoteAddress)) {
      return sendJson(res, 429, { reply: "Juda ko'p so'rov. Bir daqiqadan keyin urinib ko'ring." });
    }
    if (!KEY) {
      console.error('[XATO] ANTHROPIC_API_KEY o\'rnatilmagan.');
      return sendJson(res, 500, {
        reply: "Server API kalitini topa olmadi. Terminalda ANTHROPIC_API_KEY ni o'rnatib, serverni qayta ishga tushiring."
      });
    }

    let body = '';
    req.on('data', c => { body += c; if (body.length > 100000) req.destroy(); });
    req.on('end', async () => {
      try {
        const { messages } = JSON.parse(body);
        const clean = (Array.isArray(messages) ? messages : [])
          .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .slice(-20)
          .map(m => ({ role: m.role, content: m.content.slice(0, 4000) }));

        if (!clean.length || clean[clean.length - 1].role !== 'user') {
          return sendJson(res, 400, { reply: "Noto'g'ri so'rov." });
        }

        const reply = await askClaude(clean);
        sendJson(res, 200, { reply });
      } catch (err) {
        console.error('[XATO]', err.message);
        sendJson(res, 500, { reply: 'Xatolik: ' + err.message });
      }
    });
    return;
  }

  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    fs.readFile(path.join(__dirname, 'index.html'), (err, buf) => {
      if (err) { res.writeHead(500); return res.end('index.html topilmadi'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buf);
    });
    return;
  }

  res.writeHead(404); res.end('Topilmadi');
}).listen(PORT, () => {
  console.log(`Sayt: http://localhost:${PORT}`);
  console.log(`Model: ${MODEL}`);
  console.log(KEY ? 'API kaliti: topildi' : "API kaliti: TOPILMADI (ANTHROPIC_API_KEY ni o'rnating)");
});