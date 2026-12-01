/* Almanac — weather + air quality. Vanilla JS, no build step, no API key (Open-Meteo). */
(() => {
  'use strict';

  // ---------- Config ----------
  const API = {
    geo: 'https://geocoding-api.open-meteo.com/v1/search',
    wx: 'https://api.open-meteo.com/v1/forecast',
    aq: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  };
  const DEFAULT_PLACE = { name: 'London', sub: 'England, United Kingdom', lat: 51.5085, lon: -0.1257 };
  const LS = { units: 'almanac.units', recents: 'almanac.recents', last: 'almanac.last' };

  const AQI_BANDS = [
    { max: 50, label: 'Good', color: '#6a9a5b', advice: 'Air quality is great — enjoy the outdoors.' },
    { max: 100, label: 'Moderate', color: '#d8b13a', advice: 'Acceptable. Unusually sensitive people may want to limit long outdoor exertion.' },
    { max: 150, label: 'Unhealthy for sensitive groups', color: '#e08a3c', advice: 'Sensitive groups should reduce prolonged outdoor exertion.' },
    { max: 200, label: 'Unhealthy', color: '#c4452f', advice: 'Everyone should limit prolonged outdoor exertion.' },
    { max: 300, label: 'Very unhealthy', color: '#7e4d8c', advice: 'Avoid outdoor exertion. Keep windows closed.' },
    { max: Infinity, label: 'Hazardous', color: '#5a1f24', advice: 'Health warning: stay indoors and use air filtration.' },
  ];
  const aqiBand = (v) => AQI_BANDS.find((b) => v <= b.max);

  // ---------- Line icons (drawn in a 32×32 box, stroke = currentColor) ----------
  const CLOUD = 'M9.5 22h13a4.5 4.5 0 0 0 .4-8.98 6.5 6.5 0 0 0-12.4 1.6A3.7 3.7 0 0 0 9.5 22z';
  const rays = (cx, cy, r1, r2) => Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
    return `M${(cx + c * r1).toFixed(1)} ${(cy + s * r1).toFixed(1)}L${(cx + c * r2).toFixed(1)} ${(cy + s * r2).toFixed(1)}`;
  }).join('');
  const MOON = 'M19 6.5a9.5 9.5 0 1 0 6.5 14 8 8 0 0 1-6.5-14z';
  const ICONS = {
    sun: `<circle cx="16" cy="16" r="5"/><path d="${rays(16, 16, 8.5, 11.5)}"/>`,
    moon: `<path d="${MOON}"/>`,
    'partly-day': `<circle cx="11" cy="11" r="3.6"/><path d="${rays(11, 11, 6, 8)}"/><path d="${CLOUD}" transform="translate(2 3)" fill="var(--bg)"/>`,
    'partly-night': `<path d="${MOON}" transform="translate(-4 -3) scale(.7)"/><path d="${CLOUD}" transform="translate(2 3)" fill="var(--bg)"/>`,
    cloud: `<path d="${CLOUD}" transform="translate(0 1)"/>`,
    fog: '<path d="M6 12h20M4 16.5h24M7 21h18M10 25.5h12"/>',
    drizzle: `<path d="${CLOUD}" transform="translate(0 -3)"/><path d="M12 23v1.5M16 25v1.5M20 23v1.5"/>`,
    rain: `<path d="${CLOUD}" transform="translate(0 -3)"/><path d="M12.5 22.5l-1.5 4M17 22.5l-1.5 4M21.5 22.5l-1.5 4"/>`,
    snow: `<path d="${CLOUD}" transform="translate(0 -3)"/><circle cx="12" cy="24" r=".9"/><circle cx="16" cy="26.5" r=".9"/><circle cx="20" cy="24" r=".9"/>`,
    storm: `<path d="${CLOUD}" transform="translate(0 -3)"/><path d="M17 21l-3 4.5h4l-3 4.5"/>`,
  };
  const svgIcon = (k) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

  // WMO weather codes → [label, icon key]
  const WMO = {
    0: ['Clear', 'sun'], 1: ['Mostly clear', 'partly'], 2: ['Partly cloudy', 'partly'], 3: ['Overcast', 'cloud'],
    45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'],
    51: ['Light drizzle', 'drizzle'], 53: ['Drizzle', 'drizzle'], 55: ['Heavy drizzle', 'drizzle'],
    56: ['Freezing drizzle', 'drizzle'], 57: ['Freezing drizzle', 'drizzle'],
    61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'],
    66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'],
    71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
    80: ['Showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Violent showers', 'storm'],
    85: ['Snow showers', 'snow'], 86: ['Heavy snow showers', 'snow'],
    95: ['Thunderstorm', 'storm'], 96: ['Thunderstorm, hail', 'storm'], 99: ['Thunderstorm, hail', 'storm'],
  };
  const wmo = (code, isDay = 1) => {
    const [label, key] = WMO[code] || ['—', 'cloud'];
    let k = key;
    if (key === 'sun' && !isDay) k = 'moon';
    if (key === 'partly') k = isDay ? 'partly-day' : 'partly-night';
    return { label, icon: svgIcon(k) };
  };

  // Accent follows the temperature: cold slate-blue → sage → ochre → brick.
  const TONES = [[-10, [61, 90, 128]], [5, [74, 124, 122]], [15, [122, 138, 82]], [24, [184, 116, 42]], [34, [176, 64, 40]]];
  function toneFor(c) {
    if (c <= TONES[0][0]) return `rgb(${TONES[0][1]})`;
    for (let i = 1; i < TONES.length; i++) {
      const [t1, c1] = TONES[i], [t0, c0] = TONES[i - 1];
      if (c <= t1) {
        const f = (c - t0) / (t1 - t0);
        return `rgb(${c0.map((v, j) => Math.round(v + (c1[j] - v) * f))})`;
      }
    }
    return `rgb(${TONES[TONES.length - 1][1]})`;
  }

  // ---------- State ----------
  const state = {
    units: localStorage.getItem(LS.units) || (navigator.language === 'en-US' ? 'imperial' : 'metric'),
    place: null,
    wx: null,
    aq: null,
    metric: 'temp',
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Units & formatting ----------
  const imperial = () => state.units === 'imperial';
  const T = (c) => (c == null ? '--' : Math.round(imperial() ? c * 9 / 5 + 32 : c));
  const W = (kmh) => (kmh == null ? null : imperial() ? kmh * 0.621371 : kmh);
  const windUnit = () => (imperial() ? 'mph' : 'km/h');
  const fmtPressure = (hpa) => (imperial() ? `${(hpa * 0.02953).toFixed(2)} inHg` : `${Math.round(hpa)} hPa`);
  const compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

  // API times are local to the location ("2026-12-01T14:00"); treat as UTC to format without shifting.
  const asDate = (s) => new Date(s.length === 10 ? `${s}T00:00Z` : `${s}:00Z`);
  const fmt = (s, opts) => asDate(s).toLocaleString(undefined, { timeZone: 'UTC', ...opts });
  const hourLabel = (s) => fmt(s, { hour: 'numeric' });
  const timeLabel = (s) => fmt(s, { hour: 'numeric', minute: '2-digit' });
  const dayLabel = (s) => fmt(s, { weekday: 'short' });

  const nowIndex = (times, current) => {
    const key = current.slice(0, 13);
    const i = times.findIndex((t) => t.slice(0, 13) === key);
    return i < 0 ? 0 : i;
  };

  // ---------- Networking ----------
  async function getJSON(url, params, signal) {
    const res = await fetch(`${url}?${new URLSearchParams(params)}`, { signal });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return res.json();
  }

  function showError(msg) {
    const el = $('error');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showError.t);
    showError.t = setTimeout(() => (el.hidden = true), 4500);
  }

  async function loadPlace(place) {
    state.place = place;
    localStorage.setItem(LS.last, JSON.stringify(place));
    addRecent(place);
    document.body.classList.add('loading');
    $('place').textContent = place.name;

    const base = { latitude: place.lat, longitude: place.lon, timezone: 'auto' };
    try {
      const [wx, aq] = await Promise.all([
        getJSON(API.wx, {
          ...base,
          current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,uv_index',
          hourly: 'temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m,is_day',
          daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max',
          forecast_days: 7,
        }),
        getJSON(API.aq, {
          ...base,
          current: 'us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,carbon_monoxide,us_aqi_pm2_5,us_aqi_pm10,us_aqi_ozone,us_aqi_nitrogen_dioxide,us_aqi_carbon_monoxide',
          hourly: 'us_aqi',
          forecast_days: 5,
        }).catch(() => null), // air quality is optional — don't fail the whole view
      ]);
      state.wx = wx;
      state.aq = aq;
      render();
      if (!navigator.onLine) showError('Offline — showing the last saved forecast.');
    } catch (e) {
      showError(navigator.onLine ? `Couldn't load weather: ${e.message}` : 'Offline, and this place has no saved forecast yet.');
    } finally {
      document.body.classList.remove('loading');
    }
  }

  // ---------- Rendering ----------
  function render() {
    document.documentElement.style.setProperty('--accent', toneFor(state.wx.current.temperature_2m));
    renderHero();
    renderAQI();
    renderHourly();
    renderDaily();
    renderAQIChart();
    renderRecents();
    $('units').textContent = imperial() ? '°F' : '°C';
  }

  function renderHero() {
    const { current: c, daily: d } = state.wx;
    const w = wmo(c.weather_code, c.is_day);
    const p = state.place;
    $('place').textContent = p.name;
    $('local-time').textContent = `${p.sub ? p.sub + ' · ' : ''}${fmt(c.time, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}`;
    $('hero-icon').innerHTML = w.icon;
    $('temp').textContent = `${T(c.temperature_2m)}°`;
    $('condition').textContent = w.label;
    $('hilo').textContent = `H ${T(d.temperature_2m_max[0])}° / L ${T(d.temperature_2m_min[0])}°`;
    $('feels').textContent = `Feels ${T(c.apparent_temperature)}°`;
    $('wind').textContent = `${Math.round(W(c.wind_speed_10m))} ${windUnit()} ${compass(c.wind_direction_10m)}`;
    $('humidity').textContent = `${c.relative_humidity_2m}%`;
    const uv = c.uv_index ?? d.uv_index_max[0];
    $('uv').textContent = uv == null ? '--' : `${Math.round(uv)} ${uv < 3 ? 'Low' : uv < 6 ? 'Mod' : uv < 8 ? 'High' : 'V.High'}`;
    $('pressure').textContent = fmtPressure(c.pressure_msl);
    $('sunrise').textContent = timeLabel(d.sunrise[0]);
    $('sunset').textContent = timeLabel(d.sunset[0]);
    document.title = `${T(c.temperature_2m)}° ${p.name} — Almanac`;
  }

  function renderAQI() {
    const card = $('aqi-card');
    const aq = state.aq?.current;
    if (!aq || aq.us_aqi == null) {
      $('aqi-value').textContent = '--';
      $('aqi-marker').style.left = '0%';
      $('aqi-label').textContent = 'Unavailable';
      $('aqi-advice').textContent = 'No air quality data for this location.';
      $('pollutants').innerHTML = '';
      return;
    }
    const v = Math.round(aq.us_aqi);
    const band = aqiBand(v);
    card.style.setProperty('--aqi-color', band.color);
    $('aqi-value').textContent = v;
    $('aqi-label').textContent = band.label;
    $('aqi-advice').textContent = band.advice;

    // Scale segments are 0-50-100-150-200 (1 unit each), 200-300 (2 units), 300+ (1 unit) = 7 units.
    const units = v <= 200 ? v / 50 : v <= 300 ? 4 + (v - 200) / 50 : 6 + Math.min(1, (v - 300) / 200);
    $('aqi-marker').style.left = `${(units / 7) * 100}%`;

    const items = [
      ['PM2.5', aq.pm2_5, 'µg/m³', aq.us_aqi_pm2_5],
      ['PM10', aq.pm10, 'µg/m³', aq.us_aqi_pm10],
      ['Ozone', aq.ozone, 'µg/m³', aq.us_aqi_ozone],
      ['NO₂', aq.nitrogen_dioxide, 'µg/m³', aq.us_aqi_nitrogen_dioxide],
    ];
    $('pollutants').innerHTML = items
      .map(([name, val, unit, sub]) => {
        const b = aqiBand(sub ?? 0);
        const pct = Math.max(3, Math.min(100, ((sub ?? 0) / 200) * 100));
        return `<tr>
          <td>${name}</td>
          <td>${val == null ? '--' : val.toFixed(1)} <small>${unit}</small></td>
          <td><div class="pbar" title="AQI ${sub ?? '–'}"><i style="width:${pct}%;background:${b.color}"></i></div></td>
        </tr>`;
      })
      .join('');
  }

  function hourlySlice(n = 25) {
    const h = state.wx.hourly;
    const i0 = nowIndex(h.time, state.wx.current.time);
    const idx = Array.from({ length: n }, (_, k) => i0 + k).filter((i) => i < h.time.length);
    return { h, idx };
  }

  function renderHourly() {
    const { h, idx } = hourlySlice();
    $('hourly-strip').innerHTML = idx
      .map((i, k) => {
        const w = wmo(h.weather_code[i], h.is_day[i]);
        const pop = h.precipitation_probability[i];
        return `<div class="hour${k === 0 ? ' now' : ''}">
          <div class="t">${k === 0 ? 'Now' : hourLabel(h.time[i])}</div>
          <div class="i" title="${esc(w.label)}">${w.icon}</div>
          <div class="v">${T(h.temperature_2m[i])}°</div>
          <div class="p">${pop >= 10 ? pop + '%' : ''}</div>
        </div>`;
      })
      .join('');
    renderHourlyChart();
  }

  function renderHourlyChart() {
    const { h, idx } = hourlySlice();
    const css = getComputedStyle(document.documentElement);
    const xLabel = (k) => (k === 0 ? 'Now' : hourLabel(h.time[idx[k]]));
    const tipTime = (k) => (k === 0 ? 'Now' : fmt(h.time[idx[k]], { weekday: 'short', hour: 'numeric' }));
    const cfg = {
      temp: {
        type: 'line',
        values: idx.map((i) => (imperial() ? h.temperature_2m[i] * 9 / 5 + 32 : h.temperature_2m[i])),
        color: css.getPropertyValue('--accent').trim(),
        tip: (k, v) => `<b>${Math.round(v)}°</b> · feels ${T(h.apparent_temperature[idx[k]])}° · ${tipTime(k)}`,
        tick: (v) => `${v}°`,
      },
      rain: {
        type: 'bar',
        values: idx.map((i) => h.precipitation_probability[i] ?? 0),
        color: css.getPropertyValue('--rain').trim(),
        domain: [0, 100],
        tip: (k, v) => `<b>${v}%</b> chance of rain · ${tipTime(k)}`,
        tick: (v) => `${v}%`,
      },
      wind: {
        type: 'line',
        values: idx.map((i) => W(h.wind_speed_10m[i])),
        color: css.getPropertyValue('--wind').trim(),
        zero: true,
        tip: (k, v) => `<b>${Math.round(v)} ${windUnit()}</b> · ${tipTime(k)}`,
        tick: (v) => `${v}`,
      },
    }[state.metric];
    drawChart($('hourly-chart'), { ...cfg, xLabel, labelEvery: 3 });
  }

  function renderDaily() {
    const d = state.wx.daily;
    const lo = Math.min(...d.temperature_2m_min);
    const hi = Math.max(...d.temperature_2m_max);
    const span = hi - lo || 1;
    $('daily').innerHTML = d.time
      .map((t, i) => {
        const w = wmo(d.weather_code[i]);
        const l = ((d.temperature_2m_min[i] - lo) / span) * 100;
        const r = 100 - ((d.temperature_2m_max[i] - lo) / span) * 100;
        const pop = d.precipitation_probability_max[i];
        return `<li>
          <span class="day">${i === 0 ? 'Today' : dayLabel(t)}</span>
          <span class="ic" title="${esc(w.label)}">${w.icon}${pop >= 20 ? `<span class="pop">${pop}%</span>` : ''}</span>
          <span class="lo">${T(d.temperature_2m_min[i])}°</span>
          <span class="range"><i style="--l:${l.toFixed(1)}%;--r:${r.toFixed(1)}%"></i></span>
          <span class="hi">${T(d.temperature_2m_max[i])}°</span>
        </li>`;
      })
      .join('');
  }

  function renderAQIChart() {
    const el = $('aqi-chart');
    const h = state.aq?.hourly;
    if (!h) {
      el.innerHTML = '<p class="muted small">Air quality forecast unavailable.</p>';
      $('aqi-legend').innerHTML = '';
      return;
    }
    const i0 = nowIndex(h.time, state.aq.current.time);
    const idx = [];
    for (let i = i0; i < h.time.length; i++) if (h.us_aqi[i] != null) idx.push(i);
    const values = idx.map((i) => Math.round(h.us_aqi[i]));
    const maxV = Math.max(...values, 0);
    drawChart(el, {
      type: 'bar',
      values,
      colors: values.map((v) => aqiBand(v).color),
      domain: [0, Math.max(100, Math.ceil(maxV / 50) * 50)],
      gap: 0.15,
      xLabel: (k) => dayLabel(h.time[idx[k]]),
      showLabel: (k) => h.time[idx[k]].endsWith('T00:00') ||
        (k === 0 && !idx.slice(1, 10).some((i) => h.time[i].endsWith('T00:00'))),
      tip: (k, v) => `<b>AQI ${v}</b> · ${aqiBand(v).label} · ${fmt(h.time[idx[k]], { weekday: 'short', hour: 'numeric' })}`,
      tick: (v) => `${v}`,
    });
    const shown = AQI_BANDS.filter((b, i) => i === 0 || maxV > AQI_BANDS[i - 1].max || i < 2);
    $('aqi-legend').innerHTML = shown.map((b) => `<span><i style="background:${b.color}"></i>${b.label}</span>`).join('');
  }

  // ---------- Minimal SVG chart (line or bar) with pointer tooltip ----------
  function niceTicks(min, max, count = 4) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
    return ticks;
  }

  // Fritsch–Carlson monotone cubic: smooth but never overshoots the data.
  function monotonePath(p) {
    const n = p.length;
    if (n < 2) return `M${p[0][0]},${p[0][1]}`;
    const dx = [], m = [], t = new Array(n);
    for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; }
      const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
      if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    let d = `M${p[0][0]},${p[0][1]}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ` C${p[i][0] + h},${p[i][1] + t[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - t[i + 1] * h} ${p[i + 1][0]},${p[i + 1][1]}`;
    }
    return d;
  }

  function drawChart(el, o) {
    const W_ = el.clientWidth, H_ = el.clientHeight;
    if (!W_ || !o.values.length) return;
    const pad = { l: 34, r: 8, t: 12, b: 24 };
    const pw = W_ - pad.l - pad.r, ph = H_ - pad.t - pad.b;
    const vals = o.values;
    let ticks;
    if (o.domain) ticks = niceTicks(o.domain[0], o.domain[1]);
    else ticks = niceTicks(o.zero ? 0 : Math.min(...vals), Math.max(...vals));
    const yMin = ticks[0], yMax = ticks[ticks.length - 1];
    const y = (v) => pad.t + ph - ((v - yMin) / (yMax - yMin)) * ph;
    const n = vals.length;
    const isBar = o.type === 'bar';
    const bw = pw / n;
    const x = (k) => (isBar ? pad.l + bw * k + bw / 2 : pad.l + (n === 1 ? pw / 2 : (k / (n - 1)) * pw));
    const gid = `g${Math.random().toString(36).slice(2, 8)}`;

    let s = `<svg viewBox="0 0 ${W_} ${H_}" role="img" aria-label="chart">`;
    s += `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${o.color}" stop-opacity=".16"/><stop offset="1" stop-color="${o.color}" stop-opacity="0"/></linearGradient></defs>`;
    s += '<g class="axis">';
    for (const t of ticks) {
      s += `<line class="grid-line" x1="${pad.l}" x2="${W_ - pad.r}" y1="${y(t)}" y2="${y(t)}"/>`;
      s += `<text x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end">${o.tick(t)}</text>`;
    }
    const every = o.labelEvery || 1;
    for (let k = 0; k < n; k++) {
      const show = o.showLabel ? o.showLabel(k) : k % every === 0;
      if (show) s += `<text x="${o.showLabel ? pad.l + bw * k : x(k)}" y="${H_ - 6}" text-anchor="${o.showLabel ? 'start' : 'middle'}">${esc(o.xLabel(k))}</text>`;
    }
    s += '</g>';

    if (isBar) {
      const inner = bw * (1 - (o.gap ?? 0.3));
      for (let k = 0; k < n; k++) {
        const top = y(Math.max(vals[k], yMin));
        const hgt = Math.max(1, y(yMin) - top);
        s += `<rect x="${x(k) - inner / 2}" y="${top}" width="${inner}" height="${hgt}" fill="${o.colors ? o.colors[k] : o.color}"/>`;
      }
    } else {
      const pts = vals.map((v, k) => [x(k), y(v)]);
      const d = monotonePath(pts);
      s += `<path d="${d} L${pts[n - 1][0]},${y(yMin)} L${pts[0][0]},${y(yMin)} Z" fill="url(#${gid})"/>`;
      s += `<path d="${d}" fill="none" stroke="${o.color}" stroke-width="1.75" stroke-linecap="round"/>`;
    }
    s += `<line class="cursor" y1="${pad.t}" y2="${pad.t + ph}" visibility="hidden"/>`;
    s += `<circle class="dot" r="4" fill="var(--bg)" stroke="${o.color || '#888'}" stroke-width="1.75" visibility="hidden"/>`;
    s += `<rect x="${pad.l}" y="0" width="${pw}" height="${H_}" fill="transparent"/>`;
    s += '</svg>';
    el.innerHTML = s;

    // Interaction
    const svg = el.querySelector('svg');
    const cursor = svg.querySelector('.cursor');
    const dot = svg.querySelector('.dot');
    const tip = $('tooltip');
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W_;
      let k = isBar ? Math.floor((px - pad.l) / bw) : Math.round(((px - pad.l) / pw) * (n - 1));
      k = Math.max(0, Math.min(n - 1, k));
      const cx = x(k), cy = y(vals[k]);
      cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx); cursor.setAttribute('visibility', 'visible');
      if (!isBar) {
        dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible');
      }
      tip.innerHTML = o.tip(k, vals[k]);
      tip.hidden = false;
      const tx = r.left + (cx / W_) * r.width;
      const half = tip.offsetWidth / 2 + 8;
      tip.style.left = `${Math.max(half, Math.min(window.innerWidth - half, tx))}px`;
      tip.style.top = `${r.top + (cy / H_) * r.height}px`;
    };
    const leave = () => {
      cursor.setAttribute('visibility', 'hidden');
      dot.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', leave);
  }

  // ---------- Search with autocomplete ----------
  const input = $('search');
  const list = $('suggestions');
  let results = [], active = -1, ctrl = null, timer = null;

  const placeFromGeo = (r) => ({
    name: r.name,
    sub: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  });

  function showList(html) {
    list.innerHTML = html;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }
  function hideList() {
    list.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded', 'false');
  }
  function highlight(i) {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', j === i));
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return hideList();
    timer = setTimeout(async () => {
      ctrl?.abort();
      ctrl = new AbortController();
      try {
        const data = await getJSON(API.geo, { name: q, count: 8, language: 'en', format: 'json' }, ctrl.signal);
        results = (data.results || []).map(placeFromGeo);
        if (!results.length) return showList('<li class="empty">No places found</li>');
        showList(results.map((p, i) => `<li role="option" data-i="${i}"><span>${esc(p.name)}</span><span class="sub">${esc(p.sub)}</span></li>`).join(''));
        highlight(0);
      } catch (e) {
        if (e.name !== 'AbortError') showError('Search failed. Check your connection.');
      }
    }, 220);
  });

  input.addEventListener('keydown', (e) => {
    if (list.hidden || !results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); highlight((active + 1) % results.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); highlight((active - 1 + results.length) % results.length); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(results[active]); }
    else if (e.key === 'Escape') hideList();
  });

  list.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) { e.preventDefault(); choose(results[+li.dataset.i]); }
  });
  input.addEventListener('blur', () => setTimeout(hideList, 120));

  function choose(place) {
    hideList();
    input.value = '';
    input.blur();
    loadPlace(place);
  }

  // ---------- Geolocation ----------
  $('locate').addEventListener('click', () => {
    if (!navigator.geolocation) return showError('Geolocation not supported in this browser.');
    const btn = $('locate');
    btn.classList.add('busy');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        btn.classList.remove('busy');
        loadPlace({ name: 'My location', sub: '', lat: +pos.coords.latitude.toFixed(4), lon: +pos.coords.longitude.toFixed(4) });
      },
      (err) => {
        btn.classList.remove('busy');
        showError(err.code === 1 ? 'Location permission denied.' : 'Could not get your location.');
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  });

  // ---------- Recents ----------
  const getRecents = () => { try { return JSON.parse(localStorage.getItem(LS.recents)) || []; } catch { return []; } };
  const samePlace = (a, b) => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;
  function addRecent(p) {
    const r = [p, ...getRecents().filter((x) => !samePlace(x, p))].slice(0, 6);
    localStorage.setItem(LS.recents, JSON.stringify(r));
  }
  function renderRecents() {
    const r = getRecents();
    $('recents').innerHTML = r.length > 1
      ? r.map((p, i) => `<button class="chip${samePlace(p, state.place) ? ' active' : ''}" data-i="${i}">${esc(p.name)}</button>`).join('')
      : '';
  }
  $('recents').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (b) loadPlace(getRecents()[+b.dataset.i]);
  });

  // ---------- Controls ----------
  $('units').addEventListener('click', () => {
    state.units = imperial() ? 'metric' : 'imperial';
    localStorage.setItem(LS.units, state.units);
    if (state.wx) render();
  });

  document.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    document.querySelectorAll('.seg button').forEach((x) => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-selected', x === b);
    });
    state.metric = b.dataset.metric;
    if (state.wx) renderHourlyChart();
  });

  // ---------- Theme: auto → light → dark ----------
  const THEMES = ['auto', 'light', 'dark'];
  const themeBtn = $('theme');
  function applyTheme(t) {
    if (t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    localStorage.setItem('almanac.theme', t);
    themeBtn.querySelector('span').textContent = t[0].toUpperCase() + t.slice(1);
    themeBtn.setAttribute('aria-label', `Theme: ${t}`);
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]').content = dark ? '#12110f' : '#f3efe6';
    if (state.wx) { renderHourlyChart(); renderAQIChart(); }
  }
  themeBtn.addEventListener('click', () => {
    const cur = localStorage.getItem('almanac.theme') || 'auto';
    applyTheme(THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]);
  });
  applyTheme(localStorage.getItem('almanac.theme') || 'auto');

  // Redraw charts on resize / theme change
  let rz;
  const redraw = () => { clearTimeout(rz); rz = setTimeout(() => state.wx && (renderHourlyChart(), renderAQIChart()), 120); };
  window.addEventListener('resize', redraw);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', redraw);
  window.addEventListener('scroll', () => ($('tooltip').hidden = true), { passive: true });

  // ---------- PWA: service worker, install prompt, offline notice ----------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  let deferredInstall = null;
  const installBtn = $('install');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own button instead of the browser's mini-infobar
    deferredInstall = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { installBtn.hidden = true; });

  window.addEventListener('offline', () => showError('You are offline — showing the last saved forecast.'));
  window.addEventListener('online', () => state.place && loadPlace(state.place));

  // ---------- Boot ----------
  let start = DEFAULT_PLACE;
  try { start = JSON.parse(localStorage.getItem(LS.last)) || DEFAULT_PLACE; } catch {}
  loadPlace(start);
})();
