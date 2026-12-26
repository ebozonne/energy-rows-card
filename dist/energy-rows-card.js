/**
 * Power Rows Card — compact power history, one row per device (no dependency).
 *
 * Text, glass and grid come from the Home Assistant theme variables: nothing to set
 * for light or dark. Curves use the power color scale (black, violet, red, yellow,
 * white), full at the rated power of each device. All rows share one time axis and
 * one height scale, so they compare.
 *
 * type: custom:power-rows-card
 * title: Heating                   # optional
 * hours: 48                        # optional, 1-168 (default 48)
 * max: 2300                        # optional, W at the top of each row (default: automatic)
 * row_height: 38                   # optional, px (default 38)
 * total: true                      # optional, total power in the header (default true)
 * night: true                      # optional, shade the night (default true)
 * entities:                        # power sensors (W or kW)
 *   - sensor.living_room_heater_power
 *   - entity: sensor.water_heater_power
 *     name: Water heater           # optional
 *     icon: mdi:water-boiler       # optional
 *     pmax: 2180                   # optional, rated power in W = top of the color scale
 *                                  # (default: highest power in the period shown)
 */
const PRC_VERSION = '0.7.0b2';
const PRC_BINS = 480;                    // points per curve
const PRC_REFRESH_MS = 10 * 60 * 1000;   // history reload
const PRC_REDRAW_MS = 10 * 1000;         // live redraw, at most
const PRC_ON_W = 5;                      // below: device shown as off
const PRC_CACHE = new Map();             // history kept while the page is open: 'entity|hours' -> { at, points }
// Power color scale: [fraction of pmax, color].
const PRC_SCALE = [[0, '#00000a'], [.1, '#4e315b'], [.2, '#7f007d'], [.333, '#bf0040'], [.467, '#ff0000'], [.6, '#ff6a00'],
  [.667, '#ffae00'], [.733, '#ffe100'], [.867, '#ffff00'], [1, '#ffffff']];

const PRC_CSS = `
:host { display: block; container-type: inline-size; }
ha-card { padding: 12px 16px 8px; --l: clamp(108px, 28cqi, 190px); --v: 68px;
  color: var(--primary-text-color); font-size: 14px; }
.head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding-bottom: 6px;
  font-size: 16px; font-weight: 500; }
.head:not(:has(:not(:empty))) { display: none; }
.num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.body { position: relative; isolation: isolate; touch-action: pan-y; }
.over { position: absolute; inset: 0 var(--v) 0 0; pointer-events: none; overflow: hidden; }
.night, .tick, .cursor { position: absolute; top: 0; bottom: 0; }
.night { background: #000; opacity: .07; }
.dark .night { opacity: .35; } /* night darkens the card, in both modes */
.tick { width: 1px; background: var(--divider-color); }
.cursor { width: 1px; background: var(--primary-text-color); display: none; }
.row { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) var(--v); align-items: center;
  width: 100%; height: var(--h); padding: 0; margin: 0; border: 0; border-top: 1px solid var(--divider-color);
  background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.row:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
.label { position: absolute; z-index: 2; inset: 0 auto 0 0; width: var(--l); display: flex; align-items: center; gap: 8px; padding: 0 8px; }
/* Frosted glass over the start of the curves: one pane for all rows, cheaper than one blur per row */
.glass { position: absolute; z-index: 1; inset: 0 auto 0 0; width: var(--l); pointer-events: none;
  background: color-mix(in srgb, var(--card-background-color) 45%, transparent);
  -webkit-backdrop-filter: blur(7px) saturate(1.3); backdrop-filter: blur(7px) saturate(1.3);
  border-inline-end: 1px solid color-mix(in srgb, var(--primary-text-color) 18%, transparent); }
.name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; line-height: 1.15; }
ha-icon { flex: none; --mdc-icon-size: 20px; color: var(--primary-text-color); }
.off ha-icon { color: var(--secondary-text-color); }
svg { display: block; width: 100%; height: calc(var(--h) - 5px); align-self: end; overflow: visible; opacity: 0; transition: opacity .3s; }
.ready svg { opacity: 1; }
.area { opacity: .6; }
.edge, .line { fill: none; stroke-width: 1.5; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.edge { stroke: var(--primary-text-color); stroke-width: 3; opacity: .45; } /* keeps white and black readable on any card */
.val { text-align: end; }
.val .num { font-weight: 500; }
.off .val .num { color: var(--secondary-text-color); font-weight: 400; }
.meter { height: 5px; margin: 2px 0 0 12px; border-radius: 3px; overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 35%, transparent); }
.meter i { display: block; height: 100%; }
.axis { position: relative; height: 18px; margin: 0 var(--v) 0 0; border-top: 1px solid var(--divider-color);
  color: var(--secondary-text-color); font-size: 12px; }
.axis span { position: absolute; top: 2px; transform: translateX(-50%); white-space: nowrap; }
.axis:has(.now:not([hidden])) span:not(.now) { visibility: hidden; } /* a transparent theme cannot mask them */
.axis .now { color: var(--primary-text-color); padding: 0 4px; z-index: 1; }
.msg { color: var(--error-color); font-size: 12px; }
@container (max-width: 420px) {
  ha-card { padding: 10px 12px 6px; --l: 94px; --v: 60px; font-size: 13px; }
  .label { gap: 6px; padding: 0 6px; }
  ha-icon { --mdc-icon-size: 18px; }
  .meter { margin-inline-start: 8px; }
}
`;

/** Sun below the horizon at this time and place (approximation, about 5 min). */
const prcIsNight = (ms, lat, lon) => {
  const r = Math.PI / 180, d = ms / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * r;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r;
  const e = 23.439 * r, dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const h = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * r - ra;
  return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(h)) / r < -0.83;
};

/** Time-weighted mean power per bin from [ms, W|null] changes; null = no data. */
const prcBins = (points, start, end, n) => {
  const sum = new Array(n).fill(0), dur = new Array(n).fill(0), w = (end - start) / n;
  points.forEach(([t, v], i) => {
    if (v === null) return;
    let a = Math.max(t, start);
    const b = Math.min(i + 1 < points.length ? points[i + 1][0] : end, end);
    while (a < b) {
      const k = Math.min(n - 1, Math.floor((a - start) / w));
      const stop = Math.min(b, start + (k + 1) * w);
      if (stop <= a) break;
      sum[k] += v * (stop - a); dur[k] += stop - a; a = stop;
    }
  });
  return sum.map((s, k) => (dur[k] ? s / dur[k] : null));
};

/** Colour of the scale at this fraction of pmax. */
const prcColor = (f) => {
  const i = PRC_SCALE.findIndex(([x]) => x >= f);
  if (i < 1) return PRC_SCALE[i ? PRC_SCALE.length - 1 : 0][1];
  const [[x0, c0], [x1, c1]] = [PRC_SCALE[i - 1], PRC_SCALE[i]];
  return `color-mix(in srgb, ${c1} ${((f - x0) / (x1 - x0)) * 100}%, ${c0})`;
};

const prcNiceMax = (v) => [100, 250, 500, 1000, 1500, 2000, 2500, 3000, 4000, 6000, 9000, 12000].find((m) => m >= v) || v;

class PowerRowsCard extends HTMLElement {
  setConfig(config) {
    if (!Array.isArray(config.entities) || !config.entities.length) throw new Error('entities: list of power sensors required');
    this._config = { hours: 48, row_height: 38, total: true, night: true, ...config };
    this._config.hours = Math.min(168, Math.max(1, Number(this._config.hours) || 48));
    this._rows = config.entities.map((e) => ({ ...(typeof e === 'string' ? { entity: e } : e), bins: [] }));
    for (const row of this._rows) row.points = [...(PRC_CACHE.get(this._key(row))?.points || [])];
    this._loadedAt = this._drawnAt = 0;
    this._build();
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._rows) return;
    this._$('ha-card').classList.toggle('dark', !!hass.themes?.darkMode);
    let changed = false;
    for (const row of this._rows) {
      const st = hass.states[row.entity];
      if (st === row.st && row.seen) continue;
      if (row.seen && st) row.points.push([Date.parse(st.last_updated) || Date.now(), this._watts(st.state, st)]);
      row.st = st; row.seen = true; changed = true;
    }
    if (changed) this._values();
    if (!this._drawnAt) { // first display: grid at once, and the curves already known
      if (this._rows.every((r) => r.points.length)) this._$('.body').classList.add('ready');
      this._draw();
    }
    if (Date.now() - this._loadedAt > PRC_REFRESH_MS) this._load();
    else if (changed || this._dirty || Date.now() - this._drawnAt > 60000) this._redraw();
  }

  getCardSize() { return 1 + Math.ceil((this._rows.length * this._config.row_height) / 50); }
  getGridOptions() { return { columns: 12, min_columns: 6 }; }
  static getStubConfig(hass) {
    const ids = Object.keys(hass.states).filter((e) => hass.states[e].attributes.device_class === 'power');
    return { entities: ids.slice(0, 5) };
  }

  /** Live curves: at once, or at the end of the 10 s pause since the last drawing. */
  _redraw() {
    this._dirty = true;
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      if (this._dirty && this.isConnected) this._draw();
    }, Math.max(0, this._drawnAt + PRC_REDRAW_MS - Date.now()));
  }

  _key(row) { return `${row.entity}|${this._config.hours}`; }

  _watts(value, st) {
    const v = parseFloat(value);
    if (!Number.isFinite(v)) return null;
    return Math.max(0, st?.attributes.unit_of_measurement === 'kW' ? v * 1000 : v);
  }

  _format(w) {
    if (w === null || w === undefined) return '—';
    return `${new Intl.NumberFormat(this._hass?.locale?.language).format(Math.round(w))} W`;
  }

  _time(ms, options) {
    return new Intl.DateTimeFormat(this._hass.locale?.language, { timeZone: this._hass.config.time_zone, ...options }).format(ms);
  }

  _build() {
    const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${PRC_CSS}</style><ha-card>
      <div class="head"><span class="title"></span><span class="total num"></span></div>
      <div class="body"><div class="over"><div class="bg"></div></div><div class="rows"></div><div class="glass"></div>
      <div class="over"><div class="cursor"></div></div></div>
      <div class="axis"></div><div class="msg"></div></ha-card>`;
    this._$ = (s) => root.querySelector(s);
    this._$('ha-card').style.setProperty('--h', `${Number(this._config.row_height) || 38}px`);
    this._$('.title').textContent = this._config.title || '';
    const stops = PRC_SCALE.map(([x, c]) => `<stop offset="${x}" stop-color="${c}"/>`).join('');
    this._rows.forEach((row, i) => {
      const el = row.el = document.createElement('button');
      el.className = 'row';
      el.innerHTML = `<svg viewBox="0 0 ${PRC_BINS} 100" preserveAspectRatio="none" aria-hidden="true">
          <linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="100" y2="0">${stops}</linearGradient>
          <path class="area" fill="url(#g${i})"/><path class="edge"/><path class="line" stroke="url(#g${i})"/></svg>
        <span class="label"><ha-icon></ha-icon><span class="name"></span></span>
        <span class="val"><span class="num"></span><div class="meter"><i></i></div></span>`;
      el.addEventListener('click', () => this.dispatchEvent(new CustomEvent('hass-more-info',
        { bubbles: true, composed: true, detail: { entityId: row.entity } })));
      this._$('.rows').append(el);
    });
    const body = this._$('.body');
    body.addEventListener('pointermove', (e) => this._hover(e));
    for (const type of ['pointerleave', 'pointercancel']) body.addEventListener(type, () => this._hover(null));
  }

  async _load() {
    const now = this._loadedAt = Date.now();
    const rows = this._rows, hass = this._hass, first = now - this._config.hours * 3600000;
    // Only what is missing since the last load, when the history of every row is known.
    const start = Math.max(first, Math.min(...rows.map((r) => PRC_CACHE.get(this._key(r))?.at || 0)));
    try {
      const res = await hass.callWS({
        type: 'history/history_during_period', start_time: new Date(start).toISOString(),
        entity_ids: [...new Set(rows.map((r) => r.entity))],
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      });
      if (rows !== this._rows) return; // configuration changed meanwhile
      for (const row of rows) {
        const past = (res[row.entity] || []).map((p) => [(p.lu ?? p.lc) * 1000, this._watts(p.s, row.st)]);
        if (past.length) {
          const a = past[0][0], b = past[past.length - 1][0];
          row.points = [...row.points.filter(([t]) => t < a), ...past, ...row.points.filter(([t]) => t > b)];
        }
        PRC_CACHE.set(this._key(row), { at: now, points: row.points });
      }
      this._$('.msg').textContent = '';
    } catch (err) {
      this._$('.msg').textContent = err?.message || String(err);
    }
    this._draw();
    this._$('.body').classList.add('ready');
  }

  /** Name, icon and value of each row; at = bin index under the pointer, else now. */
  _values(at = this._at) {
    let total = 0;
    const known = [];
    for (const row of this._rows) {
      const st = row.st, w = at == null ? this._watts(st?.state, st) : row.bins[at];
      if (w != null) { total += w; known.push(row); }
      const q = (s) => row.el.querySelector(s);
      const name = row.name || st?.attributes.friendly_name || row.entity;
      q('.name').textContent = name;
      q('.name').title = name;
      q('ha-icon').setAttribute('icon', row.icon || this._hass.entities?.[row.entity]?.icon || st?.attributes.icon || 'mdi:flash');
      q('.num').textContent = this._format(w);
      const f = Math.min(1, (w || 0) / (row.top || Number(row.pmax) || 1));
      q('.meter i').style.cssText = `width:${f * 100}%;background:${prcColor(f)}`;
      row.el.classList.toggle('off', !(w > PRC_ON_W));
    }
    this._$('.total').textContent = this._config.total ? this._format(known.length ? total : null) : '';
  }

  _draw() {
    this._drawnAt = Date.now();
    this._dirty = false;
    const end = Date.now(), start = end - this._config.hours * 3600000;
    this._range = [start, end];
    for (const row of this._rows) {
      const first = row.points.findIndex(([t]) => t >= start);
      if (first > 1) row.points.splice(0, first - 1); // keep the last change before the window
      row.bins = prcBins(row.points, start, end, PRC_BINS);
      row.top = Number(row.pmax) || Math.max(1, ...row.points.map(([, v]) => v || 0));
    }
    this._max = Number(this._config.max) || prcNiceMax(Math.max(1, ...this._rows.flatMap((r) => [Number(r.pmax) || 0, ...r.bins.map((v) => v || 0)])));
    for (const row of this._rows) {
      let line = '', area = '', from = null;
      row.bins.forEach((v, i) => {
        if (v !== null) {
          const y = (100 - Math.min(1, v / this._max) * 100).toFixed(1);
          if (from === null) { from = i; area += `M${i} 100V${y}`; } else area += `L${i + 1} ${y}`;
          // No line along zero: a device that is off leaves its row empty.
          if (v > PRC_ON_W || row.bins[i - 1] > PRC_ON_W) line += `${row.bins[i - 1] > PRC_ON_W ? '' : `M${i} ${i ? 100 : y}`}L${i + 1} ${y}`;
        }
        if (from !== null && (v === null || i === PRC_BINS - 1)) { area += `L${v === null ? i : i + 1} 100Z`; from = null; }
      });
      row.el.querySelector('linearGradient').setAttribute('y2', 100 - (row.top / this._max) * 100);
      for (const c of ['.edge', '.line']) row.el.querySelector(c).setAttribute('d', line);
      row.el.querySelector('.area').setAttribute('d', area);
    }
    this._scale(start, end);
    this._values();
  }

  /** Night bands, day ticks and time labels, shared by all rows. */
  _scale(start, end) {
    const pct = (t) => ((t - start) / (end - start)) * 100;
    const { latitude: lat, longitude: lon } = this._hass.config;
    let html = '', axis = '';
    if (this._config.night && Number.isFinite(lat) && Number.isFinite(lon)) {
      const step = 5 * 60000;
      let from = null;
      for (let t = start; t <= end + step; t += step) {
        const night = t <= end && prcIsNight(t, lat, lon);
        if (night && from === null) from = t;
        if (!night && from !== null) { html += `<div class="night" style="left:${pct(from)}%;width:${pct(Math.min(t, end)) - pct(from)}%"></div>`; from = null; }
      }
    }
    const every = this._config.hours <= 12 ? 3 : this._config.hours <= 30 ? 6 : 24;
    const half = 1800000;
    for (let t = Math.ceil(start / half) * half; t < end; t += half) {
      const [h, m] = this._time(t, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(/\D+/).filter(Boolean).map(Number);
      if (m || h % every) continue;
      const x = pct(t);
      html += `<div class="tick" style="left:${x}%"></div>`;
      if (x > 4 && x < 94) axis += `<span style="left:${x}%">${h ? `${h}:00` : this._time(t, { weekday: 'short', day: 'numeric' })}</span>`;
    }
    this._$('.bg').innerHTML = html;
    this._$('.axis').innerHTML = `${axis}<span class="now" hidden></span>`;
  }

  /** Pointer over the curves: every row shows its power at that time. */
  _hover(e) {
    if (!this._range) return;
    const box = this._$('.bg').parentElement.getBoundingClientRect();
    const x = e ? (e.clientX - box.left) / box.width : -1;
    const cursor = this._$('.cursor'), now = this._$('.now'), inside = x >= 0 && x < 1;
    this._at = inside ? Math.floor(x * PRC_BINS) : null;
    cursor.style.display = inside ? 'block' : 'none';
    now.hidden = !inside;
    if (inside) {
      const pos = `${x * 100}%`;
      cursor.style.left = pos;
      now.style.left = `clamp(38px, ${pos}, calc(100% - 38px))`;
      now.textContent = this._time(this._range[0] + x * (this._range[1] - this._range[0]), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    }
    this._values();
  }
}

if (!customElements.get('power-rows-card')) {
  customElements.define('power-rows-card', PowerRowsCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: 'power-rows-card', name: 'Power Rows Card', description: 'Compact power history, one row per device.' });
  console.info(`POWER-ROWS-CARD ${PRC_VERSION}`);
}

/**
 * Battery Rows Card — one row per battery device: level as a bar, temperature curve over it.
 * Silent devices (no radio contact) come first, marked ⚠️, with the time since the last contact.
 *
 * type: custom:battery-rows-card
 * title: Batteries                 # optional
 * hours: 72                        # optional, temperature curve, 1-168 (default 72)
 * row_height: 38                   # optional, px (default 38)
 * dead_after: 12                   # optional, hours of radio silence before "silent" (default 12)
 * exclude: [sensor.x_battery]      # optional
 * entities: [sensor.y_battery]     # optional (default: every battery sensor in %, except phones)
 *
 * Last contact = the "last seen" timestamp sensor of the device (Zigbee2MQTT: advanced.last_seen),
 * which survives restarts. Without it: time since the temperature last changed in the history.
 */
const BRC_BINS = 216;
const BRC_CACHE = new Map(); // 'hours|ids' -> { at, data }, kept while the page is open
// Temperature scale, "curves" variant, °C: vivid enough for a thin line on a light theme.
const BRC_TEMP = [[-10, '#2b1055'], [-3, '#7b3cff'], [3, '#5cc8ff'], [10, '#1fa2ff'], [15, '#0a5be0'], [17, '#00a651'],
  [20, '#f5b400'], [25, '#ff6a00'], [30, '#e0160c'], [35, '#8e1b10'], [50, '#2a0a05']];

const BRC_CSS = `
:host { display: block; container-type: inline-size; --shine: var(--ha-card-box-shadow, none); } /* read here: some themes change it on ha-card */
ha-card { padding: 12px 16px; color: var(--primary-text-color); font-size: 14px; overflow: hidden; }
.title { font-size: 16px; font-weight: 500; padding-bottom: 6px; }
.title:empty { display: none; }
.rows { display: flex; flex-direction: column; gap: 4px; }
.row { position: relative; display: flex; align-items: center; gap: 8px; width: 100%; height: var(--h); padding: 0 12px; margin: 0;
  border: 0; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; overflow: hidden; }
.row:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
.row > * { position: relative; }
/* --p level, --o opacity (both follow the battery), --c color */
.row { --c: var(--primary-color); }
.low { --c: var(--accent-color); }
.row > .bar { position: absolute; inset: 0; overflow: hidden; }
.bar::before { content: ''; position: absolute; inset: 0 auto 0 0; width: var(--p); background: var(--c); opacity: var(--o); transition: width .3s, opacity .3s; }
/* Corners and reflections come from the theme's own cards. */
.row { border-radius: var(--ha-card-border-radius, var(--ha-border-radius-lg, 12px)); }
.row > .bar { border-radius: inherit; background: color-mix(in srgb, var(--c) 12%, transparent); }
.bar::before { border-radius: inherit; }
.row::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: var(--shine); pointer-events: none; }
svg { position: absolute !important; inset: 3px 0; width: 100%; height: calc(100% - 6px); overflow: visible; opacity: 0; transition: opacity .3s; }
.ready svg { opacity: 1; }
path { fill: none; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; stroke-width: 1.5; }
.edge { stroke: var(--primary-text-color); stroke-width: 2.5; opacity: .3; }
/* a flat line would strike the name through */
.dead svg { opacity: 0; }
ha-icon { flex: none; --mdc-icon-size: 20px; opacity: var(--i); }
.dead .val { color: var(--error-color); }
.name, .val { text-shadow: 0 0 3px var(--card-background-color), 0 0 3px var(--card-background-color); }
.name { flex: 1; min-width: 0; font-weight: 600; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; line-height: 1.3; }
.dead .name { color: var(--secondary-text-color); }
.val { margin-inline-start: auto; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.msg { color: var(--error-color); font-size: 12px; }
@container (max-width: 420px) { ha-card { padding: 10px 12px; font-size: 13px; } }
`;

class BatteryRowsCard extends HTMLElement {
  setConfig(config) {
    this._config = { hours: 72, row_height: 38, dead_after: 12, exclude: [], ...config };
    this._config.hours = Math.min(168, Math.max(1, Number(this._config.hours) || 72));
    const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${BRC_CSS}</style><ha-card><div class="title"></div><div class="rows"></div><div class="msg"></div></ha-card>`;
    this._$ = (s) => root.querySelector(s);
    this._$('ha-card').style.setProperty('--h', `${Number(this._config.row_height) || 38}px`);
    this._$('.title').textContent = this._config.title || '';
    this._rows = this._registry = null;
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._rows || hass.entities !== this._registry) this._discover();
    let changed = Date.now() - (this._shownAt || 0) > 60000; // ages move on their own
    for (const row of this._rows) for (const k of ['battery', 'temp', 'seen']) {
      const st = hass.states[row[k]];
      if (st !== row.st[k]) { row.st[k] = st; changed = true; }
    }
    if (changed) this._show();
    if (Date.now() - this._loadedAt > PRC_REFRESH_MS) this._load();
  }

  getCardSize() { return 1 + Math.ceil(((this._rows?.length || 8) * this._config.row_height) / 50); }
  getGridOptions() { return { columns: 12, min_columns: 6 }; }
  static getStubConfig() { return {}; }

  /** Battery sensors, and the temperature and "last seen" sensors of the same device. */
  _discover() {
    const { states, entities = {}, devices = {} } = this._hass, { entities: only, exclude } = this._config;
    this._registry = this._hass.entities;
    const mates = {};
    for (const e of Object.values(entities)) if (e.device_id) (mates[e.device_id] ||= []).push(e.entity_id);
    const ids = only || Object.keys(states).filter((id) => {
      const a = states[id].attributes, e = entities[id];
      return id.startsWith('sensor.') && a.device_class === 'battery' && a.unit_of_measurement === '%'
        && e?.device_id && !e.hidden && e.platform !== 'mobile_app';
    });
    const list = ids.filter((id) => !exclude.includes(id)).map((battery) => {
      const device = entities[battery]?.device_id, near = mates[device] || [];
      const same = battery.replace(/_battery$/, '_temperature');
      return { battery, st: {}, device,
        temp: near.includes(same) || !device ? same : near.find((id) => id.endsWith('_temperature') && !id.endsWith('_device_temperature')),
        seen: near.find((id) => id.endsWith('_last_seen')),
        opening: near.some((id) => ['door', 'window', 'opening'].includes(states[id]?.attributes.device_class)) };
    });
    const key = JSON.stringify(list.map((r) => [r.battery, r.temp, r.seen]));
    if (this._rows && key === this._listKey) return;
    this._listKey = key;
    this._rows = list;
    this._loadedAt = 0;
    this._$('.rows').replaceChildren(...list.map((row, i) => {
      const el = row.el = document.createElement('button');
      const stops = BRC_TEMP.map(([t, c]) => `<stop offset="${(t + 10) / 60}" stop-color="${c}"/>`).join('');
      const svg = `<svg viewBox="0 0 ${BRC_BINS} 100" preserveAspectRatio="none" aria-hidden="true"><linearGradient id="t${i}" gradientUnits="userSpaceOnUse" x1="0" x2="0">${stops}</linearGradient><path class="edge"/><path class="line" stroke="url(#t${i})"/></svg>`;
      el.innerHTML = `<span class="bar"></span>${svg}<ha-icon></ha-icon><span class="name"></span><span class="val"></span>`;
      el.addEventListener('click', () => this.dispatchEvent(new CustomEvent('hass-more-info',
        { bubbles: true, composed: true, detail: { entityId: row.battery } })));
      return el;
    }));
    const cached = BRC_CACHE.get(this._cacheKey());
    if (cached) { this._loadedAt = cached.at; this._draw(cached.data); }
  }

  _cacheKey() { return `${this._config.hours}|${this._rows.map((r) => r.temp)}`; }

  /** Hours since the last sign of life; null = unknown. */
  _silence(row) {
    const seen = Date.parse(row.st.seen?.state);
    if (Number.isFinite(seen)) return { h: (Date.now() - seen) / 3600000, limit: Number(this._config.dead_after), more: '' };
    // A steady temperature is normal for some hours: be more patient without the real timestamp.
    return row.changedAt ? { h: (Date.now() - row.changedAt) / 3600000, limit: Math.max(24, Number(this._config.dead_after)), more: row.atLeast ? '> ' : '' } : null;
  }

  _show() {
    this._shownAt = Date.now();
    const { devices = {}, locale } = this._hass;
    for (const row of this._rows) {
      const st = row.st.battery, level = parseFloat(st?.state), silence = this._silence(row);
      row.level = Number.isFinite(level) ? Math.min(100, Math.max(0, level)) : null;
      row.dead = !!silence && silence.h > silence.limit;
      const device = devices[row.device], el = row.el, q = (s) => el.querySelector(s);
      const name = device?.name_by_user || device?.name || st?.attributes.friendly_name || row.battery;
      const unit = (v, u) => new Intl.NumberFormat(locale?.language, { style: 'unit', unit: u, unitDisplay: 'short', maximumFractionDigits: 0 }).format(v);
      const ten = Math.round((row.level || 0) / 10) * 10;
      el.className = `row${row.dead ? ' dead' : ''}${row.level <= 40 ? ' low' : ''}${row.drawn ? ' ready' : ''}`;
      q('.name').textContent = row.dead ? `⚠️ ${name}` : name;
      const part = (row.level || 0) / 100;
      el.style.setProperty('--p', `${part * 100}%`);
      el.style.setProperty('--o', .15 + .45 * part);
      el.style.setProperty('--i', .35 + .65 * part);
      q('ha-icon').setAttribute('icon', this._hass.entities?.[row.battery]?.icon || st?.attributes.icon
        || (row.opening ? 'mdi:window-closed-variant' : ten >= 100 ? 'mdi:battery' : ten < 10 ? 'mdi:battery-outline' : `mdi:battery-${ten}`)); // the user's own icon first
      q('.val').textContent = row.dead ? (locale?.language?.startsWith('fr') ? 'muet · ' : 'silent · ') + silence.more + (silence.h < 48 ? unit(silence.h, 'hour') : unit(Math.floor(silence.h / 24), 'day'))
        : row.level === null ? '—' : unit(Math.round(row.level), 'percent');
      el.title = row.dead ? `${name} : ${q('.val').textContent} (${row.level ?? '—'} %)` : name;
    }
    [...this._rows].sort((a, b) => b.dead - a.dead || (a.level ?? -1) - (b.level ?? -1)).forEach((row, i) => { row.el.style.order = i; });
  }

  async _load() {
    const at = this._loadedAt = Date.now(), rows = this._rows, ids = rows.map((r) => r.temp).filter((id) => this._hass.states[id]);
    if (!ids.length) return;
    try {
      const data = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(at - this._config.hours * 3600000).toISOString(),
        entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false });
      if (rows !== this._rows) return;
      BRC_CACHE.set(this._cacheKey(), { at, data });
      this._$('.msg').textContent = '';
      this._draw(data);
      this._show();
    } catch (err) {
      this._$('.msg').textContent = err?.message || String(err);
    }
  }

  _draw(data) {
    const end = Date.now(), start = end - this._config.hours * 3600000;
    for (const row of this._rows) {
      const points = (data[row.temp] || []).map((p) => [(p.lu ?? p.lc) * 1000, Number.isFinite(parseFloat(p.s)) ? parseFloat(p.s) : null]);
      row.changedAt = null;
      row.atLeast = true; // no change in the whole period: silent for that long or more
      let last = null;
      for (const [t, v] of points) if (v !== null && v !== last) { row.atLeast = last === null; last = v; row.changedAt = t; } // restarts repeat the value: ignored
      const bins = prcBins(points, start, end, BRC_BINS), known = bins.filter((v) => v !== null);
      row.drawn = known.length > 0;
      if (!row.drawn) continue;
      let lo = Math.min(...known), hi = Math.max(...known);
      if (hi - lo < 1) { const mid = (hi + lo) / 2; lo = mid - .5; hi = mid + .5; } // no noise blown up to full height
      const y = (t) => 100 - ((t - lo) / (hi - lo)) * 100;
      const d = bins.map((v, i) => (v === null ? '' : `${i && bins[i - 1] !== null ? 'L' : 'M'}${i + .5} ${y(v).toFixed(1)}`)).join('');
      const g = row.el.querySelector('linearGradient');
      g.setAttribute('y1', y(-10)); g.setAttribute('y2', y(50));
      for (const p of row.el.querySelectorAll('path')) p.setAttribute('d', d);
    }
  }
}

if (!customElements.get('battery-rows-card')) {
  customElements.define('battery-rows-card', BatteryRowsCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: 'battery-rows-card', name: 'Battery Rows Card', description: 'Battery levels, temperature curves and silent devices.' });
}
