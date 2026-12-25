const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const PORT = process.env.PORT || 3000;
const QUESTIONS_FILE = path.join(__dirname, 'data', 'questions.json');

function loadQuestionBank() {
  try {
    const raw = fs.readFileSync(QUESTIONS_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading questions file:', err);
    return {};
  }
}

let questionBank = loadQuestionBank();

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

app.get('/reviews', (req, res) => {
  res.sendFile('reviews.html', { root: path.join(__dirname, 'public') });
});

app.get('/testimonials', (req, res) => {
  res.sendFile('reviews.html', { root: path.join(__dirname, 'public') });
});

app.get('/register', (req, res) => {
  res.sendFile('register.html', { root: path.join(__dirname, 'public') });
});

app.get('/host', (req, res) => {
  res.sendFile('host.html', { root: path.join(__dirname, 'public') });
});

app.get('/admin', (req, res) => {
  res.sendFile('admin.html', { root: path.join(__dirname, 'public') });
});

app.get('/dashboard', (req, res) => {
  res.sendFile('admin.html', { root: path.join(__dirname, 'public') });
});

const REGISTRATIONS_FILE = path.join(__dirname, 'data', 'registrations.json');

/* The families' list opens only with the password set on the server (ADMIN_KEY in Render's Environment page).
   It is never written in this code, because the code can be read by others. With no password set, the list stays closed. */
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const wrongTries = new Map();
const sameKey = (given) => {
  const mix = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(mix(given), mix(encodeURIComponent(ADMIN_KEY)));
};
function adminOnly(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (ADMIN_KEY.length < 8) return res.status(503).json({ error: 'not_set' });
  const now = Date.now();
  let t = wrongTries.get('all');
  if (!t || now > t.until) t = { count: 0, until: now + 15 * 60 * 1000 };
  if (t.count >= 20) return res.status(429).json({ error: 'wait' });
  if (!sameKey(req.get('x-admin-key') || '')) {
    t.count += 1;
    wrongTries.set('all', t);
    return res.status(401).json({ error: 'wrong' });
  }
  next();
}

async function sendNotificationEmail(reg) {
  try {
    const payload = {
      _subject: `🎉 New Event RSVP: ${reg.parentName} (${reg.kidsCount} Children)`,
      _template: 'table',
      'Event': reg.eventTitle || 'The Miracle of Prophet Isa (Surah Maryam)',
      'Parent Name': reg.parentName,
      'Email': reg.email,
      'Phone': reg.phone || 'Not provided',
      'Children Count': reg.kidsCount,
      'Children Names & Ages': reg.kidsNames || 'Not specified',
      'Notes': reg.notes || 'None',
      'Date & Time': `${reg.date} @ ${reg.time}`,
      'Location': 'Ottawa Uyghur Center',
      'Registered At': new Date().toLocaleString('en-US', { timeZone: 'America/Toronto' })
    };

    const res = await fetch('https://formsubmit.co/ajax/ahmad@kabbara.ca', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    console.log('Email notification sent:', result);
  } catch (err) {
    console.error('Email dispatch error (non-blocking):', err.message);
  }
}

app.post('/api/register', (req, res) => {
  try {
    const { parentName, email, phone, kidsCount, kidsNames, notes, eventTitle } = req.body;
    if (!parentName || !email) {
      return res.status(400).json({ error: 'Name and email are required.' });
    }

    let list = [];
    if (fs.existsSync(REGISTRATIONS_FILE)) {
      try {
        list = JSON.parse(fs.readFileSync(REGISTRATIONS_FILE, 'utf-8') || '[]');
      } catch (e) {
        list = [];
      }
    }

    const newReg = {
      id: Date.now().toString(),
      parentName: parentName.trim(),
      email: email.trim(),
      phone: (phone || '').trim(),
      kidsCount: parseInt(kidsCount, 10) || 1,
      kidsNames: (kidsNames || '').trim(),
      notes: (notes || '').trim(),
      eventTitle: eventTitle || 'The Miracle of Prophet Isa: Cradle, Miracles & Truth',
      date: 'Friday, December 25, 2026',
      time: '6:30 PM',
      registeredAt: new Date().toISOString()
    };

    list.push(newReg);
    fs.writeFileSync(REGISTRATIONS_FILE, JSON.stringify(list, null, 2), 'utf-8');

    // Send email notification in background
    sendNotificationEmail(newReg);

    res.json({ success: true });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Failed to save registration' });
  }
});

app.get('/api/registrations', adminOnly, (req, res) => {
  try {
    if (fs.existsSync(REGISTRATIONS_FILE)) {
      const list = JSON.parse(fs.readFileSync(REGISTRATIONS_FILE, 'utf-8') || '[]');
      return res.json(list);
    }
    res.json([]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to read registrations' });
  }
});

app.delete('/api/registrations/:id', adminOnly, (req, res) => {
  try {
    const id = req.params.id;
    if (fs.existsSync(REGISTRATIONS_FILE)) {
      let list = JSON.parse(fs.readFileSync(REGISTRATIONS_FILE, 'utf-8') || '[]');
      list = list.filter(r => r.id !== id);
      fs.writeFileSync(REGISTRATIONS_FILE, JSON.stringify(list, null, 2), 'utf-8');
      return res.json({ success: true, count: list.length });
    }
    res.json({ success: true, count: 0 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete registration' });
  }
});

app.get('/api/stories', (req, res) => {
  questionBank = loadQuestionBank();
  const list = Object.keys(questionBank).map(key => ({
    key,
    title: questionBank[key].title,
    surah: questionBank[key].surah,
    questionCount: questionBank[key].questions ? questionBank[key].questions.length : 0
  }));
  res.json(list);
});

app.get('/api/qrcode', async (req, res) => {
  const pin = req.query.pin || '';
  const host = req.get('host');
  const protocol = req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const joinUrl = `${protocol}://${host}/?pin=${pin}`;

  try {
    const qrDataUrl = await QRCode.toDataURL(joinUrl, {
      margin: 2,
      width: 320,
      color: { dark: '#1b0a28', light: '#fff1d6' }
    });
    res.json({ qrDataUrl, joinUrl });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

/* ================= THE CARAVAN RACE =================
   A room keeps every child by a private token, so a phone that sleeps, or a big screen that refreshes, comes back to the same place. */
const rooms = new Map();
const LOOK = /^t:[0-4],[0-8],[0-6],[0-3],[0-6],[0-3],[0-2],[0-5]$/;
const AWAY_MS = 25 * 1000; // a sleeping phone stops holding up the finish after this
const HOST_AWAY_MS = 3 * 60 * 1000;

function generatePin() {
  let pin;
  do {
    pin = Math.floor(100000 + Math.random() * 900000).toString();
  } while (rooms.has(pin));
  return pin;
}

const newToken = () => crypto.randomBytes(16).toString('hex');
const pickStory = (key) => {
  questionBank = loadQuestionBank();
  const k = Object.hasOwn(questionBank, key) ? key : (questionBank.issa_miracle ? 'issa_miracle' : Object.keys(questionBank)[0]);
  const story = questionBank[k];
  return story && Array.isArray(story.questions) && story.questions.length ? { key: k, story } : null;
};
/* the four choices are mixed for every game, so the right one is never always in the middle */
const mixed = (q) => {
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
};
const setStory = (room, { key, story }) => Object.assign(room, { storyKey: key, storyTitle: story.title, surah: story.surah, questions: story.questions.map(mixed) });
const cleanName = (room, raw, self) => {
  const base = String(raw || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  const name = Array.from(base).slice(0, 16).join('') || 'Traveller';
  const used = new Set(Array.from(room.players.values()).filter((p) => p !== self).map((p) => p.name.toLowerCase()));
  let out = name;
  for (let i = 2; used.has(out.toLowerCase()); i++) out = `${name} ${i}`;
  return out;
};
const pub = (p) => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, streak: p.streak, correctCount: p.correctCount, progress: p.progress, isFinished: p.finished, finishTime: p.finishTime, away: !!p.awaySince });
const forPhones = (room) => room.questions.map((q) => ({ id: q.id, question: q.question, options: q.options }));
const timeLeft = (room) => Math.max(0, Math.ceil((room.endsAt - Date.now()) / 1000));
const toHost = (room, ev, data) => io.to(room.hostSocketId).emit(ev, data);
const fresh = { score: 0, streak: 0, correctCount: 0, currentQIndex: 0, progress: 0, finished: false, finishTime: null };

/* everything one phone needs to show the right screen */
const phoneState = (room, p) => ({
  success: true,
  token: p.token,
  id: p.id,
  state: room.state,
  storyTitle: room.storyTitle,
  player: { ...pub(p), currentQIndex: p.currentQIndex },
  totalQuestions: room.questions.length,
  questions: room.state === 'RACING' ? forPhones(room) : null,
  timeLeft: room.state === 'RACING' ? timeLeft(room) : null,
  result: room.state === 'PODIUM' ? room.result : null
});
const hostState = (room) => ({
  success: true,
  pin: room.pin,
  token: room.hostToken,
  state: room.state,
  storyKey: room.storyKey,
  storyTitle: room.storyTitle,
  surah: room.surah,
  totalQuestions: room.questions.length,
  players: Array.from(room.players.values(), pub),
  timeLeft: room.state === 'RACING' ? timeLeft(room) : null,
  result: room.state === 'PODIUM' ? room.result : null
});

/* the race ends once every child who is still here has finished */
function endIfAllDone(room) {
  if (room.state !== 'RACING') return;
  const all = Array.from(room.players.values());
  const here = all.filter((p) => !p.finished && !(p.awaySince && Date.now() - p.awaySince > AWAY_MS));
  if (all.some((p) => p.finished) && !here.length) endRace(room);
}

function closeRoom(room) {
  clearInterval(room.raceTimerInterval);
  clearTimeout(room.hostTimer);
  io.to(room.pin).emit('game:host_disconnected');
  rooms.delete(room.pin);
}

function dropPlayer(room, p) {
  clearTimeout(p.leaveTimer);
  room.players.delete(p.id);
  toHost(room, 'host:player_left', { playerId: p.id, playerCount: room.players.size });
}

io.on('connection', (socket) => {
  /* one bad message must never stop the whole game */
  const on = (ev, fn) => socket.on(ev, (data, cb) => {
    if (typeof data === 'function') { cb = data; data = {}; }
    const reply = typeof cb === 'function' ? cb : () => {};
    try {
      fn(data && typeof data === 'object' ? data : {}, reply);
    } catch (err) {
      console.error(`[${ev}]`, err);
      reply({ success: false, error: 'Something went wrong. Please try again.' });
    }
  });
  const hostRoom = (pin) => {
    const room = rooms.get(String(pin || ''));
    return room && room.hostSocketId === socket.id ? room : null;
  };
  const seat = (room, p) => {
    if (p.socketId && p.socketId !== socket.id) {
      const old = io.sockets.sockets.get(p.socketId);
      if (old) { old.data.playerId = null; old.leave(room.pin); }
    }
    clearTimeout(p.leaveTimer);
    p.socketId = socket.id;
    p.awaySince = null;
    socket.join(room.pin);
    socket.data.pin = room.pin;
    socket.data.playerId = p.id;
  };

  // ================= THE BIG SCREEN =================
  on('host:create_game', ({ storyKey }, reply) => {
    const picked = pickStory(storyKey);
    if (!picked) return reply({ success: false, error: 'No questions found for this story.' });
    const pin = generatePin();
    const room = { pin, hostSocketId: socket.id, hostToken: newToken(), state: 'LOBBY', endsAt: 0, raceTimerInterval: null, hostTimer: null, nextId: 1, players: new Map(), result: null };
    setStory(room, picked);
    rooms.set(pin, room);
    socket.join(pin);
    socket.data.hostPin = pin;
    console.log(`[HOST] Created caravan ${pin} | ${room.storyTitle}`);
    reply(hostState(room));
  });

  on('host:resume', ({ pin, token }, reply) => {
    const room = rooms.get(String(pin || ''));
    if (!room || !token || room.hostToken !== token) return reply({ success: false });
    clearTimeout(room.hostTimer);
    room.hostSocketId = socket.id;
    socket.join(room.pin);
    socket.data.hostPin = room.pin;
    reply(hostState(room));
  });

  // another story: same PIN, and nobody has to join again
  on('host:set_story', ({ pin, storyKey }, reply) => {
    const room = hostRoom(pin), picked = pickStory(storyKey);
    if (!room || !picked || room.state === 'RACING') return reply({ success: false });
    setStory(room, picked);
    if (room.state === 'PODIUM') {
      room.state = 'LOBBY';
      room.result = null;
      room.players.forEach((p) => {
        Object.assign(p, fresh);
        if (p.awaySince) dropPlayer(room, p);
      });
      io.to(room.pin).emit('game:lobby', { storyTitle: room.storyTitle });
    }
    reply(hostState(room));
  });

  on('host:remove_player', ({ pin, playerId }) => {
    const room = hostRoom(pin), p = room && room.players.get(playerId);
    if (!p) return;
    io.to(p.socketId).emit('player:removed');
    const s = io.sockets.sockets.get(p.socketId);
    if (s) { s.data.playerId = null; s.leave(room.pin); }
    dropPlayer(room, p);
    endIfAllDone(room);
  });

  on('host:start_game', ({ pin, minutes }) => {
    const room = hostRoom(pin);
    if (!room || room.state !== 'LOBBY') return;
    const mins = Math.max(3, Math.min(15, Math.round(Number(minutes)) || 8));
    room.state = 'RACING';
    room.endsAt = Date.now() + mins * 60 * 1000;
    room.players.forEach((p) => Object.assign(p, fresh));
    toHost(room, 'race:started', { totalQuestions: room.questions.length, duration: mins * 60, players: Array.from(room.players.values(), pub) });
    room.players.forEach((p) => { if (p.socketId) io.to(p.socketId).emit('player:race_started', phoneState(room, p)); });
    clearInterval(room.raceTimerInterval);
    room.raceTimerInterval = setInterval(() => {
      const left = timeLeft(room);
      io.to(room.pin).emit('race:timer_tick', { timeLeft: left });
      if (left <= 0) endRace(room); else endIfAllDone(room);
    }, 1000);
  });

  on('host:end_game', ({ pin }) => {
    const room = hostRoom(pin);
    if (room && room.state === 'RACING') endRace(room);
  });

  // ================= THE CHILDREN'S PHONES =================
  on('player:join', ({ pin, name, avatar }, reply) => {
    const room = rooms.get(String(pin || '').trim());
    if (!room) return reply({ success: false, error: 'We cannot find that game number. Please check the big screen.' });
    if (room.state === 'PODIUM') return reply({ success: false, error: 'This race has just finished. Wait for the next story, then join.' });
    if (room.players.size >= 200) return reply({ success: false, error: 'This caravan is full.' });
    const before = socket.data.playerId && socket.data.pin === room.pin && room.players.get(socket.data.playerId);
    if (before) dropPlayer(room, before);
    const p = { id: `p${room.nextId++}`, token: newToken(), name: cleanName(room, name), avatar: LOOK.test(avatar) ? avatar : 't:1,8,0,0,1,0,0,0', ...fresh };
    room.players.set(p.id, p);
    seat(room, p);
    toHost(room, 'host:player_joined', { playerCount: room.players.size, player: pub(p) });
    reply(phoneState(room, p));
  });

  on('player:resume', ({ pin, token }, reply) => {
    const room = rooms.get(String(pin || ''));
    const p = room && token && Array.from(room.players.values()).find((x) => x.token === token);
    if (!p) return reply({ success: false });
    seat(room, p);
    toHost(room, 'host:player_back', { playerId: p.id });
    reply(phoneState(room, p));
  });

  on('player:wave', () => {
    const room = rooms.get(socket.data.pin), p = room && room.players.get(socket.data.playerId);
    if (!p || Date.now() - (p.waved || 0) < 900) return;
    p.waved = Date.now();
    toHost(room, 'host:player_wave', { playerId: p.id });
  });

  on('player:answer_question', ({ questionIndex, optionIndex, timeSpent }, reply) => {
    const room = rooms.get(socket.data.pin);
    const p = room && room.players.get(socket.data.playerId);
    if (!p || room.state !== 'RACING' || p.finished) return reply({ success: false });
    // each question counts once, in order
    if (questionIndex !== p.currentQIndex) return reply({ success: false, nextIndex: p.currentQIndex });

    const totalQ = room.questions.length, q = room.questions[questionIndex];
    const isCorrect = optionIndex === q.answer;
    let points = 0;
    if (isCorrect) {
      const spent = Math.max(0, Math.min(60, Number(timeSpent) || 0));
      p.correctCount++;
      p.streak++;
      points = 500 + Math.max(0, Math.round(500 * (1 - spent / 25))) + Math.min(p.streak * 50, 250);
      p.score += points;
    } else {
      p.streak = 0;
    }
    p.progress = Math.min(100, Math.round((p.correctCount / totalQ) * 100));
    p.currentQIndex = questionIndex + 1;
    if (p.currentQIndex >= totalQ) {
      p.finished = true;
      p.finishTime = Date.now();
    }
    const rank = getSortedPlayers(room).findIndex((x) => x.id === p.id) + 1;

    toHost(room, 'race:player_progress', { playerId: p.id, ...pub(p), isCorrect, currentRank: rank });
    reply({ success: true, isCorrect, correctAnswer: q.answer, pointsEarned: points, totalScore: p.score, correctCount: p.correctCount, totalQuestions: totalQ, streak: p.streak, progress: p.progress, isFinished: p.finished, currentRank: rank });
    endIfAllDone(room);
  });

  socket.on('disconnect', () => {
    const mine = rooms.get(socket.data.hostPin);
    if (mine && mine.hostSocketId === socket.id) {
      mine.hostTimer = setTimeout(() => closeRoom(mine), HOST_AWAY_MS);
    }
    const room = rooms.get(socket.data.pin), p = room && room.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) {
      p.awaySince = Date.now();
      toHost(room, 'host:player_away', { playerId: p.id });
      // before the race, a phone that stays away gives up its place
      p.leaveTimer = setTimeout(() => { if (p.awaySince && room.state === 'LOBBY') dropPlayer(room, p); }, 90 * 1000);
    }
  });
});

// FAIR RANKING:
// 1. Most correct answers  2. Highest score (speed and streak bonus)  3. Earliest finish
function getSortedPlayers(room) {
  return Array.from(room.players.values()).sort((a, b) => (b.correctCount - a.correctCount) || (b.score - a.score) || ((a.finishTime || Infinity) - (b.finishTime || Infinity) || 0));
}

function endRace(room) {
  clearInterval(room.raceTimerInterval);
  if (room.state === 'PODIUM') return;
  room.state = 'PODIUM';
  const allStandings = getSortedPlayers(room).map((p, i) => ({ ...pub(p), rank: i + 1 }));
  room.result = { podium: allStandings.slice(0, 3), allStandings, totalPlayers: allStandings.length, totalQuestions: room.questions.length, lit: allStandings.reduce((n, p) => n + p.correctCount, 0) };
  io.to(room.pin).emit('race:finished', room.result);
}
server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`🐪 The Caravan Race is running!`);
  console.log(`👉 Big screen:   http://localhost:${PORT}/host.html`);
  console.log(`📱 Phones:       http://localhost:${PORT}/`);
  console.log(`=======================================================`);
});
