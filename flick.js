// Finger flicks. Tuck a fingertip behind your thumb, aim, and snap it open.
//   index  -> Solar Snap     middle -> Ink Strike     ring -> Frost Break

import {iconImage} from './icons.js';

const MOVES = {
  index:  {tip: 8,  joint: 6,  knuckle: 5,  style: 'solar'},
  middle: {tip: 12, joint: 10, knuckle: 9,  style: 'ink'},
  ring:   {tip: 16, joint: 14, knuckle: 13, style: 'frost'}
};

const ARM_AFTER = 0.16;    // seconds tucked before a flick counts
const FULL_CHARGE = 1.1;
const SNAP_WINDOW = 0.26;  // a flick has to open this fast, otherwise you just let go

const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function bend(hand, {tip, joint, knuckle}) {       // 180 = straight finger
  const a = hand[knuckle], b = hand[joint], c = hand[tip];
  const dot = (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y) + (a.z - b.z) * (c.z - b.z);
  return Math.acos(Math.max(-1, Math.min(1, dot / (gap(a, b) * gap(c, b) || 1)))) * 180 / Math.PI;
}

export class FlickDetector {
  constructor() { this.reset(); }

  reset() { this.move = null; this.held = 0; this.opening = -1; }

  get charging() { return !!this.move && this.held > ARM_AFTER; }
  get charge() { return Math.min(1, this.held / FULL_CHARGE); }
  get style() { return this.move && MOVES[this.move].style; }
  get tip() { return this.move && MOVES[this.move].tip; }

  // Which finger is tucked behind the thumb right now, if any.
  tucked(hand) {
    const size = gap(hand[0], hand[9]) || 1, thumb = hand[4];
    const near = name => Math.min(gap(thumb, hand[MOVES[name].tip]), gap(thumb, hand[MOVES[name].tip - 1])) / size;
    const open = name => gap(hand[MOVES[name].tip], hand[0]) > gap(hand[MOVES[name].joint], hand[0]) * 1.12;
    // Which other fingers must be up. Everything curled is a fist, and thumb with
    // index and middle together is a pinch, so neither counts as a tuck.
    const up = {
      index: () => open('middle') || open('ring'),
      middle: () => open('index'),
      ring: () => near('index') > 0.45 && (open('index') || open('middle'))
    };

    let best = null;
    for (const name of Object.keys(MOVES)) {
      const limit = name === 'index' ? 0.34 : 0.38;
      if (near(name) > limit || open(name)) continue;
      if (!up[name]()) continue;
      if (name === 'index' && bend(hand, MOVES.index) > 75) continue;  // a gently curved index is a pinch
      if (!best || near(name) < near(best)) best = name;
    }
    return best;
  }

  // Feed every new hand reading. Returns {style, power} on the frame a flick lands.
  update(hand, dt) {
    const now = this.tucked(hand);
    if (now && (!this.move || now === this.move)) {
      this.move = now; this.held += dt; this.opening = -1;
      return null;
    }
    if (!this.move) return null;
    if (now) { this.reset(); return null; }

    this.opening = this.opening < 0 ? dt : this.opening + dt;
    const size = gap(hand[0], hand[9]) || 1, {tip, joint} = MOVES[this.move];
    const snapped = gap(hand[4], hand[tip]) / size > 0.62 && gap(hand[tip], hand[0]) > gap(hand[joint], hand[0]) * 1.1;
    if (snapped && this.held > ARM_AFTER) {
      const hit = {style: this.style, power: this.charge};
      this.reset();
      return hit;
    }
    if (this.opening > SNAP_WINDOW) this.reset();
    return null;
  }
}

/* ---------- pictures of the things being flicked ---------- */

export function sprite(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * 1.5); c.height = Math.ceil(h * 1.5);
  const g = c.getContext('2d');
  g.scale(1.5, 1.5);
  paint(g, w, h);
  return {image: c, w, h};
}

export const iconSprite = (size, colour, name) => sprite(size, size, g => {
  g.fillStyle = colour; g.beginPath(); g.roundRect(0, 0, size, size, size * 0.26); g.fill();
  const pic = iconImage(name);
  if (pic.complete) g.drawImage(pic, size * 0.24, size * 0.24, size * 0.52, size * 0.52);
});

export const cardSprite = (w, h, colour, ink, text) => sprite(w, h, g => {
  g.fillStyle = colour; g.beginPath(); g.roundRect(0, 0, w, h, Math.min(14, h * 0.2)); g.fill();
  g.fillStyle = ink; g.font = `600 ${Math.max(11, Math.min(w, h * 3) * 0.1)}px -apple-system,system-ui,sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text.length > 24 ? text.slice(0, 23) + '…' : text, w / 2, h / 2, w * 0.9);
});

/* ---------- the three moves ---------- */

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = v => Math.max(0, Math.min(1, v));
const span = (t, from, to) => clamp01((t - from) / (to - from));
const easeIn = v => v * v;
const easeOut = v => 1 - (1 - v) * (1 - v);

// Cut a sprite into wedges around a point, so it breaks like glass.
function wedges(pic, count) {
  const cx = pic.w * rand(0.4, 0.6), cy = pic.h * rand(0.4, 0.6), reach = Math.hypot(pic.w, pic.h);
  const angles = Array.from({length: count}, (_, i) => (i + rand(-0.3, 0.3)) / count * Math.PI * 2);
  return angles.map((a, i) => {
    const b = i + 1 < count ? angles[i + 1] : angles[0] + Math.PI * 2, mid = (a + b) / 2;
    return {cx, cy, a, b, reach, mid, spin: rand(-5, 5), speed: rand(90, 250)};
  });
}

function drawWedge(g, pic, s) {
  g.beginPath();
  g.moveTo(s.cx, s.cy);
  g.lineTo(s.cx + Math.cos(s.a) * s.reach, s.cy + Math.sin(s.a) * s.reach);
  g.lineTo(s.cx + Math.cos(s.b) * s.reach, s.cy + Math.sin(s.b) * s.reach);
  g.closePath(); g.clip();
  g.drawImage(pic.image, 0, 0, pic.w, pic.h);
}

const LENGTH = {solar: 0.95, ink: 1, frost: 1.1};

export class FlickEffects {
  constructor() { this.playing = []; this.sparks = []; this.enabled = true; }

  get busy() { return this.playing.length > 0 || this.sparks.length > 0; }

  // from: fingertip, at: centre of the target, bin: where the pieces end up
  play(style, {from, at, bin, pic, power, done}) {
    const bits = Math.round((style === 'ink' ? 16 : 20) + power * 12);
    this.playing.push({
      style, from, at, bin, pic, power, done, t: 0, landed: false,
      pieces: wedges(pic, style === 'ink' ? 2 : 9),
      bits: Array.from({length: bits}, () => ({a: rand(0, 6.28), d: rand(0.2, 1), r: rand(1.5, 4.5), late: rand(0, 0.16), bow: rand(-90, 90)})),
      bolt: Array.from({length: 7}, () => rand(-1, 1)),
      slash: rand(-0.7, -0.35),
      bristles: Array.from({length: 9}, (_, i) => ({off: (i - 4) / 4, w: rand(0.5, 1.5), end: rand(0.8, 1)}))
    });
  }

  // Light gathering at the fingertip while you hold the tuck.
  charge(g, x, y, style, amount, dt, screenW, screenH) {
    if (!this.enabled) return;
    const colour = {solar: '#ffd56b', ink: '#16161a', frost: '#cfeeff'}[style];
    if (style === 'solar') { g.fillStyle = `rgba(0,0,0,${0.26 * amount})`; g.fillRect(0, 0, screenW, screenH); }
    if (this.sparks.length < 26 && Math.random() < 0.8) this.sparks.push({a: rand(0, 6.28), d: rand(46, 92), r: rand(1.2, 3), t: 0, colour});
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]; s.t += dt * 2.4;
      if (s.t >= 1) { this.sparks.splice(i, 1); continue; }
      const d = s.d * (1 - easeIn(s.t)), a = s.a + s.t * 1.8;
      g.fillStyle = s.colour; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, s.r, 0, 7); g.fill();
    }
    g.lineWidth = 3.5; g.lineCap = 'round';
    g.strokeStyle = style === 'ink' ? '#fff' : colour;
    g.beginPath(); g.arc(x, y, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * amount); g.stroke();
    g.fillStyle = colour; g.beginPath(); g.arc(x, y, 4 + amount * 7, 0, 7); g.fill();
  }

  draw(g, dt) {
    if (!this.playing.length) return;
    for (let i = this.playing.length - 1; i >= 0; i--) {
      const fx = this.playing[i]; fx.t += dt / LENGTH[fx.style];
      if (!fx.landed && fx.t > 0.88) { fx.landed = true; fx.done && fx.done(); }
      if (fx.t >= 1) { this.playing.splice(i, 1); continue; }
      g.save(); this[fx.style](g, fx); g.restore();
    }
  }

  whole(g, {pic, at}, scale = 1, alpha = 1) {
    g.globalAlpha = alpha;
    g.drawImage(pic.image, at.x - pic.w * scale / 2, at.y - pic.h * scale / 2, pic.w * scale, pic.h * scale);
    g.globalAlpha = 1;
  }

  // Pieces burst outwards, then curve into the bin.
  scatter(g, fx, t, spread, paint) {
    for (const s of fx.pieces) {
      const out = easeOut(span(t, 0, 0.5)), home = easeIn(span(t, 0.35, 1));
      const px = fx.at.x + Math.cos(s.mid) * s.speed * spread * out * 0.5, py = fx.at.y + Math.sin(s.mid) * s.speed * spread * out * 0.5;
      g.save();
      g.translate(px + (fx.bin.x - px) * home, py + (fx.bin.y - py) * home);
      g.rotate(s.spin * t); g.scale(1 - home * 0.9, 1 - home * 0.9);
      g.translate(-fx.pic.w / 2, -fx.pic.h / 2);
      paint(s); g.restore();
    }
  }

  // Small dots that follow the pieces home.
  trail(g, fx, t, colours, spread) {
    fx.bits.forEach((b, i) => {
      const k = span(t, b.late, 0.84 + b.late); if (k <= 0 || k >= 1) return;
      const out = easeOut(Math.min(1, k * 2)), home = easeIn(span(k, 0.3, 1));
      const x = fx.at.x + Math.cos(b.a) * spread * b.d * out, y = fx.at.y + Math.sin(b.a) * spread * b.d * out;
      g.fillStyle = colours[i % colours.length];
      g.beginPath();
      g.arc(x + (fx.bin.x - x) * home + Math.sin(home * Math.PI) * b.bow, y + (fx.bin.y - y) * home, b.r * (1 - k * 0.4), 0, 7);
      g.fill();
    });
  }

  solar(g, fx) {
    const {t, from, at, bolt, power} = fx;
    if (t < 0.24) {
      const head = easeOut(span(t, 0, 0.1)), tail = easeIn(span(t, 0.1, 0.24));
      const dx = at.x - from.x, dy = at.y - from.y, len = Math.hypot(dx, dy) || 1;
      for (const [width, colour] of [[15 + power * 12, 'rgba(255,190,60,.4)'], [6 + power * 5, '#ffdf8a'], [2.5, '#fff']]) {
        g.strokeStyle = colour; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; g.beginPath();
        for (let i = 0; i <= 7; i++) {
          const k = tail + (head - tail) * i / 7, wob = i % 7 ? bolt[i] * 11 : 0;
          g.lineTo(from.x + dx * k - dy / len * wob, from.y + dy * k + dx / len * wob);
        }
        g.stroke();
      }
    }
    if (t < 0.3) {
      this.whole(g, fx, 1 + span(t, 0.1, 0.16) * 0.06);
      const crack = span(t, 0.12, 0.24);
      if (crack) {
        g.strokeStyle = '#fff'; g.lineWidth = 2.2; g.beginPath();
        for (const s of fx.pieces) {
          const x = at.x - fx.pic.w / 2 + s.cx, y = at.y - fx.pic.h / 2 + s.cy, r = Math.min(fx.pic.w, fx.pic.h) * 0.52 * crack;
          g.moveTo(x, y); g.lineTo(x + Math.cos(s.a) * r, y + Math.sin(s.a) * r);
        }
        g.stroke();
      }
    } else {
      this.scatter(g, fx, span(t, 0.3, 1), 1 + power * 0.7, s => drawWedge(g, fx.pic, s));
      this.trail(g, fx, span(t, 0.28, 1), ['#ffd56b', '#ff9d3c', '#fff3cf'], 100 + power * 90);
    }
    const flash = t > 0.1 && t < 0.42 ? 1 - span(t, 0.1, 0.42) : 0;
    if (flash) {
      g.strokeStyle = `rgba(255,232,170,${flash})`; g.lineWidth = 10 * flash;
      g.beginPath(); g.arc(at.x, at.y, (1 - flash) * (110 + power * 130) + 20, 0, 7); g.stroke();
    }
  }

  ink(g, fx) {
    const {t, at, slash, bristles, pic, power} = fx;
    const reach = Math.max(pic.w, pic.h) * 0.95 + 40 + power * 50, cut = span(t, 0.2, 0.55);
    if (t < 0.55) {                                             // two halves slide along the cut
      for (const side of [-1, 1]) {
        g.save(); g.globalAlpha = 1 - span(t, 0.38, 0.55);
        g.translate(at.x + Math.cos(slash) * side * cut * 34, at.y + Math.sin(slash) * side * cut * 34 + side * cut * 12);
        g.rotate(slash); g.beginPath(); g.rect(-400, side < 0 ? -400 : 0, 800, 400); g.clip(); g.rotate(-slash);
        g.drawImage(pic.image, -pic.w / 2, -pic.h / 2, pic.w, pic.h); g.restore();
      }
    }
    const go = easeOut(span(t, 0, 0.18)), fade = 1 - span(t, 0.4, 0.66);
    if (fade > 0) {
      g.save(); g.translate(at.x, at.y); g.rotate(slash); g.globalAlpha = fade; g.lineCap = 'round';
      const brush = (extra, colour) => {
        g.strokeStyle = colour;
        for (const b of bristles) {
          const x1 = -reach + Math.abs(b.off) * 26, x2 = x1 + reach * 2 * b.end * go;
          g.lineWidth = (5 + power * 4) * b.w + extra; g.beginPath(); g.moveTo(x1, b.off * 13);
          g.quadraticCurveTo(0, b.off * 17 - 12, x2, b.off * 9); g.stroke();
        }
      };
      brush(5, 'rgba(255,255,255,.85)'); brush(0, '#101014'); g.restore();
    }
    if (t > 0.3) this.trail(g, fx, span(t, 0.3, 1), ['#101014', '#26262e', '#fff'], 80 + power * 70);
  }

  frost(g, fx) {
    const {t, at, pic, pieces} = fx, w = pic.w, h = pic.h, grow = easeOut(span(t, 0, 0.26));
    const ice = g2 => {
      g2.fillStyle = `rgba(205,238,255,${0.72 * grow})`; g2.fillRect(0, 0, w, h);
      g2.strokeStyle = '#fff'; g2.lineWidth = 1.8; g2.lineCap = 'round'; g2.beginPath();
      for (const s of pieces) {                                // frost ferns creep in from the edges
        const r = Math.min(w, h) * 0.72, x0 = w / 2 + Math.cos(s.a) * r, y0 = h / 2 + Math.sin(s.a) * r;
        for (let k = 0; k < 4; k++) {
          const q = k / 4 * grow, x = x0 + (w / 2 - x0) * q, y = y0 + (h / 2 - y0) * q, l = r * 0.2 * grow;
          g2.moveTo(x, y); g2.lineTo(x + (w / 2 - x0) * 0.25 * grow, y + (h / 2 - y0) * 0.25 * grow);
          for (const turn of [-0.7, 0.7]) { g2.moveTo(x, y); g2.lineTo(x + Math.cos(s.a + turn) * l, y + Math.sin(s.a + turn) * l); }
        }
      }
      g2.stroke();
    };
    if (t < 0.4) {
      const shake = t > 0.3 ? Math.sin(t * 260) * 2.4 : 0;
      g.drawImage(pic.image, at.x - w / 2 + shake, at.y - h / 2, w, h);
      g.save(); g.beginPath(); g.roundRect(at.x - w / 2 + shake, at.y - h / 2, w, h, Math.min(w, h) * 0.22); g.clip();
      g.translate(at.x - w / 2 + shake, at.y - h / 2); ice(g); g.restore();
    } else {
      if (!fx.solid) fx.solid = sprite(w, h, g2 => { g2.drawImage(pic.image, 0, 0, w, h); g2.globalCompositeOperation = 'source-atop'; ice(g2); });
      const k = span(t, 0.4, 1);
      this.scatter(g, fx, k, 0.9 + fx.power * 0.5, s => { drawWedge(g, fx.solid, s); });
      this.trail(g, fx, k, ['#fff', '#cfeeff', '#8fd0f5'], 90 + fx.power * 70);
    }
  }
}

/* ---------- sounds, made on the fly so there is nothing to download ---------- */

export function flickSound(ac, style, power) {
  if (!ac) return;
  const noise = (at, length, type, freq, level, sweep = freq) => {
    const buffer = ac.createBuffer(1, ac.sampleRate * length, ac.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const src = ac.createBufferSource(), filter = ac.createBiquadFilter(), gain = ac.createGain(), t = ac.currentTime + at;
    src.buffer = buffer; filter.type = type; filter.frequency.setValueAtTime(freq, t); filter.frequency.exponentialRampToValueAtTime(sweep, t + length);
    gain.gain.value = level; src.connect(filter).connect(gain).connect(ac.destination); src.start(t);
  };
  const tone = (at, from, to, length, level, type = 'sine') => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + length);
  };
  const loud = 0.16 + power * 0.16;
  if (style === 'solar') { noise(0, 0.12, 'highpass', 2200, loud); tone(0.06, 190, 48, 0.4, loud * 1.4); noise(0.26, 0.4, 'bandpass', 3800, loud * 0.5, 900); }
  if (style === 'ink') { noise(0, 0.26, 'bandpass', 700, loud * 1.6, 3400); tone(0.2, 120, 60, 0.25, loud); }
  if (style === 'frost') { noise(0, 0.36, 'highpass', 5200, loud * 0.4); noise(0.42, 0.3, 'highpass', 3200, loud); [2100, 2750, 3300].forEach((f, i) => tone(0.43 + i * 0.05, f, f * 0.8, 0.3, loud * 0.28)); }
  tone(0.86, 260, 130, 0.09, loud * 0.7, 'triangle');          // bin lid
}
