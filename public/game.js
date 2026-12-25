/* Shared by the phones and the big screen: the ten cities, the travellers, sounds and rising lanterns. */
const Game = (() => {
  const CITIES = [
    ['Ottawa', 'أوتاوا', 'The camels are not used to snow, so the storyteller gave them scarves.'],
    ['Montreal', 'مونتريال', 'A city on an island in a great river.'],
    ['Halifax', 'هاليفاكس', 'Here the road meets the sea. Camels aboard!'],
    ['Fez', 'فاس', 'Tradition says a woman named Fatima al-Fihri founded the al-Qarawiyyin mosque here in the year 859.'],
    ['Kairouan', 'القيروان', 'Its Great Mosque was founded around the year 670.'],
    ['Cairo', 'القاهرة', 'Students have come to al-Azhar to learn for more than a thousand years.'],
    ['Jerusalem', 'القدس', 'Home of al-Masjid al-Aqsa.'],
    ['Damascus', 'دمشق', 'For centuries, pilgrims gathered here and set out for Makkah together.'],
    ['Madinah', 'المدينة', 'The city that welcomed the Prophet ﷺ, and the home of his mosque.'],
    ['Makkah', 'مكة', 'The end of the long road. Alhamdulillah.']
  ];
  const LAST = CITIES.length - 1;
  /* how far along the ten cities, from 0 (Ottawa) to 9 (Makkah) */
  const along = (correct, total) => total ? Math.min(LAST, (correct / total) * LAST) : 0;
  const stopAt = (correct, total) => Math.floor(along(correct, total) + 1e-9);
  const toNext = (correct, total) => { const k = stopAt(correct, total); return k >= LAST ? null : { city: k + 1, need: Math.ceil(((k + 1) * total) / LAST - 1e-9) - correct }; };

  /* a traveller is eight small numbers: skin, head, hair or cloth colour, clothes, clothes colour, face, lantern shape, lantern light */
  const SIZE = [5, 9, 7, 4, 7, 4, 3, 6];
  const pack = (v) => 't:' + v.join(',');
  const nums = (s) => { const v = String(s || '').replace(/^t:/, '').split(',').map(Number); return SIZE.map((n, i) => (Number.isInteger(v[i]) && v[i] >= 0 ? v[i] % n : 0)); };
  const READY = [[1, 8, 0, 0, 1, 0, 0, 0], [1, 4, 3, 1, 0, 0, 1, 2], [3, 1, 0, 2, 2, 1, 2, 4], [2, 4, 1, 1, 2, 2, 0, 1], [0, 5, 4, 0, 4, 0, 1, 5], [4, 3, 0, 1, 3, 1, 0, 2], [2, 6, 5, 0, 5, 0, 2, 0], [0, 4, 6, 1, 1, 1, 1, 3], [1, 0, 1, 3, 0, 2, 0, 4], [3, 4, 2, 2, 0, 0, 2, 5], [4, 8, 0, 3, 4, 1, 1, 1], [0, 2, 2, 1, 3, 0, 2, 2]];
  const parts = (s) => { const v = nums(s); return { look: { skin: v[0], head: v[1], hc: v[2], out: v[3], oc: v[4], face: v[5] }, lan: [v[6], Caravan.COL[v[7]]], cloth: Caravan.CLOTH[(v[2] + v[4] + v[7]) % Caravan.CLOTH.length] }; };
  const camel = (s, scarf = 0) => { const p = parts(s); return Caravan.camel(p.cloth, scarf, p.lan, p.look); };
  const camelSvg = (s, scarf = 1) => `<svg viewBox="-66 -152 170 160" aria-hidden="true">${camel(s, scarf)}</svg>`;
  const face = (s) => `<svg viewBox="20 -2 80 86" aria-hidden="true">${Caravan.avatar(parts(s).look)}</svg>`;
  const standing = (s) => { const p = parts(s); return `<svg viewBox="8 -4 122 176" aria-hidden="true">${Caravan.avatar(p.look, { lan: p.lan })}</svg>`; };

  /* children choose their own names, so a name is always shown as plain text */
  const plain = (s) => String(s).replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);
  const NICK = ['Little Hoopoe', 'Star Rider', 'Moonlight', 'Brave Lion', 'Desert Rose', 'Night Lantern', 'Golden Camel', 'Swift Falcon', 'Kind Gazelle', 'Sand Runner', 'Palm Tree', 'Bright Star', 'River Friend', 'Wise Owl', 'Happy Camel', 'Quiet Moon'];

  /* soft bells, made in the browser */
  let ac = null, quiet = false;
  const wake = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } };
  const bell = (f, at = 0, vol = 0.12, len = 0.9) => {
    if (quiet) return; wake(); if (!ac || ac.state !== 'running') return;
    [[1, 1], [2.01, 0.35], [3.02, 0.14]].forEach(([m, v]) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.frequency.value = f * m; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len / m); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + len); });
  };
  const sound = {
    wake, join: () => bell(660), tap: () => bell(880, 0, 0.06, 0.3), lit: () => { bell(660); bell(990, 0.09); }, miss: () => bell(330, 0, 0.09, 0.5), city: () => [523, 659, 784].forEach((f, i) => bell(f, i * 0.12)), arrive: () => [523, 659, 784, 1047, 1319].forEach((f, i) => bell(f, i * 0.16, 0.14, 1.6)),
    toggle: () => (quiet = !quiet)
  };

  /* lanterns that rise into the night when something good happens */
  const calm = window.matchMedia('(prefers-reduced-motion:reduce)');
  const rise = (count, el) => {
    if (calm.matches) return;
    const box = el ? el.getBoundingClientRect() : null;
    for (let i = 0; i < count; i++) {
      const d = document.createElement('div');
      d.className = 'rise';
      const x = box ? box.left + box.width / 2 : ((i * 61.8) % 100) * innerWidth / 100, y = box ? box.top : innerHeight + 20;
      d.style.cssText = `left:${x}px;top:${y}px;--dx:${((i * 47) % 140) - 70}px;--s:${0.7 + ((i * 13) % 6) / 8};animation-delay:${box ? i * 0.12 : (i * 0.17) % 4}s`;
      d.innerHTML = `<svg viewBox="-12 0 64 62">${Caravan.lantern(i % 3, Caravan.COL[i % 6])}</svg>`;
      d.addEventListener('animationend', () => d.remove());
      document.body.appendChild(d);
    }
  };
  const nth = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return { CITIES, LAST, along, stopAt, toNext, SIZE, READY, pack, nums, parts, camel, camelSvg, face, standing, plain, NICK, sound, rise, nth, clock };
})();
