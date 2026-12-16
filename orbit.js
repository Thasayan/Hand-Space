// Palm menu. Open your hand and apps fly out into a tilted ring around it.
// Roll your wrist to turn the ring, swipe for the next set, make a fist to pull it back in.

import {icon} from './icons.js';

const PER_PAGE = 7;
const TILT = 0.5;            // how flat the ring looks
const OPEN_TIME = 0.75;
const CLOSE_TIME = 0.28;

const backOut = k => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

export class PalmOrbit {
  constructor(root, apps, size) {
    this.root = root; this.apps = apps; this.size = size;
    this.page = 0; this.state = 'closed'; this.t = 0; this.turn = 0; this.linger = 0;
    this.x = 0; this.y = 0; this.roll = null;
  }

  get open() { return this.state === 'open'; }
  get pages() { return Math.ceil(this.apps.length / PER_PAGE); }

  show(x, y) {
    this.state = 'open'; this.t = 0; this.turn = -2.6; this.roll = null; this.linger = 5;
    this.x = x; this.y = y; this.keepInside(1);
    this.fill(); this.root.hidden = false;
  }

  hide() { if (this.state === 'open') { this.state = 'closing'; this.t = 0; this.root.classList.add('leaving'); } }

  nextPage(step = 1) {
    this.page = (this.page + step + this.pages) % this.pages;
    this.t = OPEN_TIME * 0.25; this.turn -= step * 1.4; this.linger = 5; this.fill();
  }

  fill() {
    const apps = this.apps.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE);
    this.root.classList.remove('leaving');
    this.root.replaceChildren(...apps.map(app => {
      const b = document.createElement('button');
      b.className = 'app'; b.dataset.act = app.act; if (app.url) b.dataset.u = app.url;
      b.style.background = app.colour; b.setAttribute('aria-label', app.name);
      b.innerHTML = icon(app.icon) + '<span></span>'; b.lastChild.textContent = app.name;
      return b;
    }));
    const hub = document.createElement('button');
    hub.className = 'hub'; hub.dataset.act = 'orbitNext'; hub.setAttribute('aria-label', 'More apps');
    hub.innerHTML = Array.from({length: this.pages}, (_, i) => `<i${i === this.page ? ' class="on"' : ''}></i>`).join('');
    this.root.append(hub); this.hub = hub; this.buttons = [...this.root.querySelectorAll('.app')];
  }

  // Follow the palm. roll is the angle of the hand, so turning your wrist turns the ring.
  follow(x, y, roll, dt) {
    const k = 1 - Math.exp(-dt * 11);
    this.x += (x - this.x) * k; this.y += (y - this.y) * k; this.keepInside(k);
    if (this.roll !== null) {
      const d = Math.atan2(Math.sin(roll - this.roll), Math.cos(roll - this.roll));
      if (Math.abs(d) < 0.5) this.turn += d * 2.4;
    }
    this.roll = roll; this.linger = 5;
  }

  keepInside() {
    const {w, h} = this.size(), rx = this.radius + 32;
    this.x = Math.min(Math.max(this.x, rx), w - rx);
    this.y = Math.min(Math.max(this.y, 190), h - 190);
  }

  get radius() { return Math.min(148, this.size().w / 2 - 38); }

  step(dt, aimed, calm) {
    if (this.state === 'closed') return;
    this.t += dt;
    if (this.state === 'open') {
      if (!aimed) this.linger -= dt; else this.linger = Math.max(this.linger, 2.5);
      if (this.linger <= 0) this.hide();
    }
    if (this.state === 'closing' && this.t > CLOSE_TIME) { this.state = 'closed'; this.root.hidden = true; this.root.classList.remove('leaving'); return; }

    if (this.state === 'open' && !aimed && !calm) this.turn += dt * 0.12;    // drifts, and stops while you aim
    const settle = calm ? 1 : 1 - Math.exp(-this.t * 5), spin = this.turn * settle + (1 - settle) * -3.2;
    const n = this.buttons.length;
    this.buttons.forEach((b, i) => {
      const late = i * 0.035, k = Math.max(0, Math.min(1, (this.t - late) / (OPEN_TIME - 0.25)));
      const out = this.state === 'closing' ? (1 - Math.min(1, this.t / CLOSE_TIME)) ** 2 : calm ? 1 : k ? backOut(k) : 0;
      const a = Math.PI / 2 + spin + i / n * Math.PI * 2, depth = Math.sin(a);            // 1 = nearest you
      const scale = Math.max(0.01, (0.8 + depth * 0.24) * Math.min(1, out));
      b.style.transform = `translate3d(${(Math.cos(a) * this.radius * out).toFixed(1)}px,${(depth * this.radius * TILT * 1.5 * out).toFixed(1)}px,0) scale(${scale.toFixed(3)})`;
      b.style.zIndex = 10 + Math.round(depth * 8);
      b.style.opacity = (0.72 + depth * 0.28).toFixed(2);
      b.classList.toggle('near', depth > 0.8);
    });
    this.root.style.transform = `translate3d(${this.x.toFixed(1)}px,${this.y.toFixed(1)}px,0)`;
  }

  // The light in your palm and the ring the icons travel on.
  paint(g) {
    if (this.state === 'closed') return;
    const open = this.state === 'closing' ? 1 - Math.min(1, this.t / CLOSE_TIME) : Math.min(1, this.t / 0.35);
    const R = this.radius;
    g.save(); g.translate(this.x, this.y); g.lineCap = 'round';
    g.save(); g.scale(1, TILT * 1.5);
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(0, 0, R * open, 0, 7); g.stroke();
    g.strokeStyle = '#ffd56b'; g.lineWidth = 4;
    for (let i = 0; i < 3; i++) { const a = this.t * 1.5 + i * 2.094; g.beginPath(); g.arc(0, 0, R * open, a, a + 0.42); g.stroke(); }
    g.restore();
    if (this.state === 'open' && this.t < 0.7) {                         // the spark that starts it
      const k = this.t / 0.7;
      g.strokeStyle = `rgba(255,213,107,${1 - k})`; g.lineWidth = 8 * (1 - k) + 1;
      g.beginPath(); g.arc(0, 0, 14 + k * R * 1.25, 0, 7); g.stroke();
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * 6.283 + k * 3, d = 12 + k * R;
        g.beginPath(); g.moveTo(Math.cos(a) * d, Math.sin(a) * d); g.lineTo(Math.cos(a - 0.12) * d * 0.82, Math.sin(a - 0.12) * d * 0.82); g.stroke();
      }
    }
    g.restore();
  }
}
