"use strict";

window.BiguaFrames = (() => {
  const waiting = new Map();
  const cache = new Map();

  async function uncompress(payload) {
    const encoded = Uint8Array.from(atob(payload), ch => ch.charCodeAt(0));
    const bytes = new Blob([encoded]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(bytes).arrayBuffer());
  }

  async function decode(index, payload, lines, pressure) {
    const gridSize = index.grid.lon.length * index.grid.lat.length;
    const raw = await uncompress(payload);
    const half = index.steps.length * gridSize;
    if (raw.length !== 2 * half) throw new Error("Dimensão inválida do quadro sinótico");
    const offsets = [0, index.scales[pressure].height_origin_m, 0, 0];
    const fields = index.steps.map((step, field) =>
      Float32Array.from({length: gridSize}, (_, i) => {
        const j = field * gridSize + i;
        const integer = (raw[half + j] << 24 >> 16) + raw[j];
        return integer === index.missing ? NaN : integer * step + offsets[field];
      }));
    return {fields, lines};
  }

  function request(directory, basename, decoder) {
    const key = directory + "/" + basename;
    if (cache.has(key)) {
      const frame = cache.get(key);
      cache.delete(key);
      cache.set(key, frame);
      return frame;
    }
    const frame = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "../" + directory + "/frames/" + basename + ".js";
      script.dataset.source = directory;
      waiting.set(key, (payload, lines) => resolve(decoder(payload, lines)));
      const cleanup = () => { waiting.delete(key); script.remove(); };
      script.onload = () => {
        if (waiting.has(key)) reject(new Error("Quadro sinótico inválido " + key));
        cleanup();
      };
      script.onerror = () => {
        reject(new Error("Quadro sinótico indisponível " + key));
        cleanup();
      };
      document.head.append(script);
    }).catch((error) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, frame);
    if (cache.size > 16) cache.delete(cache.keys().next().value);
    return frame;
  }

  function load(index, time, pressure) {
    const basename = String(time).padStart(2, "0") + "-" + pressure;
    const {directory} = BIGUA_MAP_SOURCES.find(item => item.index === index);
    return request(directory, basename, (payload, lines) => decode(index, payload, lines, pressure));
  }

  function rain(dataset, mode, index) {
    const basename = dataset.toLowerCase() + "-" + mode + "-" + String(index).padStart(2, "0");
    const grid = BIGUA_PRECIPITATION.grid[dataset];
    return request("data/precipitation", basename, async (payload) => {
      const raw = await uncompress(payload);
      const count = grid.lat.length * grid.lon.length;
      if (raw.length !== count * 4) throw new Error("Dimensão inválida do quadro de precipitação");
      const view = new DataView(raw.buffer);
      return Float32Array.from({length: count}, (_, i) => view.getFloat32(i * 4, true));
    });
  }

  return {load, rain, register(basename, payload, lines) {
    const key = document.currentScript.dataset.source + "/" + basename;
    const ready = waiting.get(key);
    waiting.delete(key);
    if (ready) ready(payload, lines);
  }};
})();

(async () => {
  const {index: data, track} = BIGUA_MAP_SOURCES[0];
  const C = BiguaCharts;
  const P = BiguaPalettes;
  const $ = (id) => document.getElementById(id);
  const section = $("circulacao");
  const extent = [data.grid.lon[0], data.grid.lon.at(-1), data.grid.lat[0], data.grid.lat.at(-1)];
  const runTracks = BIGUA_MAP_SOURCES.map(item => item.track);
  const datasets = BIGUA_MAP_SOURCES.map(item => item.index);
  const pressures = data.levels.filter(level => datasets.every(item => item.levels.includes(level)));
  const grid = $("synoptic-grid");
  grid.style.setProperty("--map-columns", datasets.length);
  const levelControls = ["level-low", "level-high"].map($);
  const template = $("synoptic-panel");
  function makePanel(target, id, dataset, extra = {}) {
    const node = template.content.firstElementChild.cloneNode(true);
    node.id = id;
    node.querySelector("h3").id = id + "-title";
    node.querySelector("figcaption").id = id + "-caption";
    const canvas = node.querySelector("canvas");
    canvas.setAttribute("aria-labelledby", id + "-title");
    canvas.setAttribute("aria-describedby", id + "-caption");
    target.append(node);
    return {node, canvas, raster: document.createElement("canvas"), dataset, ...extra};
  }
  const panels = levelControls.flatMap((level, row) => {
    level.replaceChildren(...pressures.map(p => new Option(p + " hPa", p)));
    level.value = data.defaultHpa[row];
    return datasets.map((dataset, column) => makePanel(grid, "map-" + row + "-" + column, dataset,
      {level, palette: row === 0 ? "lajolla" : "batlow"}));
  });
  const rainProduct = window.BIGUA_PRECIPITATION;
  const rainSection = $("precipitacao");
  const rainMode = $("rain-mode");
  const rainPanels = rainProduct ? Object.keys(rainProduct.grid).map((name) =>
    makePanel($("rain-grid"), "rain-" + name.toLowerCase(), name, {palette: rainProduct.palette})
  ) : [];
  if (!rainProduct) rainSection.hidden = true;
  if (rainProduct) {
    rainMode.value = rainProduct.default;
    rainSection.querySelector(".rain-positive").style.backgroundColor =
      "rgb(" + P.rainColor(.5, 1, rainProduct.palette).join(",") + ")";
  }
  const zoomControls = [$("map-zoom"), $("rain-zoom")];
  zoomControls[1].replaceChildren(...[...zoomControls[0].options].map(option => option.cloneNode(true)));
  const satellite = window.BIGUA_SATELLITE ? mountBiguaSatellite({
    makePanel, paint, overlays, drawContours, drawVectors, pressures, datasets, runTracks, track, zoomControls
  }) : null;
  const show = (layer) => $("show-" + layer).checked;
  const status = (message) => { $("synoptic-status").textContent = message; };
  let index, trackIndex, sequence = 0, rainSequence = 0, snapshot, rainSnapshot, bounds = extent;

  function zoom(event) {
    zoomControls.forEach(control => { control.value = event.target.value; });
    const factor = Number(event.target.value);
    const box = track.boxes[index];
    const centered = (min, max, focus) => {
      const span = (max - min) / factor;
      const start = Math.max(min, Math.min(max - span, focus - span / 2));
      return [start, start + span];
    };
    bounds = [...centered(extent[0], extent[1], box.x), ...centered(extent[2], extent[3], box.y)];
    drawAll();
  }

  function projection(width) {
    const [w, e, s, n] = bounds;
    const parallel = (extent[2] + extent[3]) / 2;
    const cos = Math.cos(parallel * Math.PI / 180);
    const left = 46, top = 9;
    const mapWidth = width - left - 12;
    const mapHeight = mapWidth * (n - s) / ((e - w) * cos);
    return {x: (x) => left + mapWidth * (x - w) / (e - w),
      y: (y) => top + mapHeight * (n - y) / (n - s),
      inverse: (x, y) => [w + (x - left) * (e - w) / mapWidth,
        n - (y - top) * (n - s) / mapHeight],
      left, top, mapWidth, mapHeight, cos};
  }

  function axes(ctx, p, labels) {
    const [w, e, s, n] = bounds;
    const interval = e - w > 15 ? 5 : e - w > 10 ? 2.5 : 2;
    ctx.lineWidth = 1;
    ctx.font = "11px Arial";
    ctx.strokeStyle = labels ? "#555b60" : "#fff6";
    ctx.fillStyle = "#272d31";
    const axis = (min, max, dir) => {
      for (let value = Math.ceil(min / interval) * interval; value <= max + 1e-8; value += interval) {
        const x = dir === "longitude" ? p.x(value) : p.left;
        const y = dir === "longitude" ? p.top + p.mapHeight : p.y(value);
        ctx.beginPath();
        ctx.moveTo(x, y);
        if (dir === "longitude") {
          ctx.lineTo(x, labels ? y + 4 : p.top);
          if (labels) {
            ctx.textAlign = "center";
            ctx.fillText(Math.abs(value) + "°" + (value < 0 ? "O" : "L"), x, y + 18);
          }
        } else {
          ctx.lineTo(labels ? x - 4 : p.left + p.mapWidth, y);
          if (labels) {
            ctx.textAlign = "right";
            ctx.fillText(Math.abs(value) + "°" + (value < 0 ? "S" : "N"), x - 7, y + 4);
          }
        }
        ctx.stroke();
      }
    };
    axis(w, e, "longitude");
    axis(s, n, "latitude");
    if (labels) ctx.strokeRect(p.left, p.top, p.mapWidth, p.mapHeight);
  }

  function line(ctx, points, p) {
    points.forEach(([x, y], i) => i ? ctx.lineTo(p.x(x), p.y(y)) : ctx.moveTo(p.x(x), p.y(y)));
  }

  function stroke(ctx, color, width, halo) {
    if (halo) {
      ctx.lineWidth = width + 1.6;
      ctx.strokeStyle = halo;
      ctx.stroke();
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function nearest(axis, coordinate) {
    let low = 0, high = axis.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (axis[middle] < coordinate) low = middle;
      else high = middle;
    }
    return Math.abs(axis[low] - coordinate) <= Math.abs(axis[high] - coordinate) ? low : high;
  }

  function rasterize(panel, projection, grid, field, getColor) {
    const {lon, lat} = grid;
    const width = Math.ceil(projection.mapWidth), height = Math.ceil(projection.mapHeight);
    panel.raster.width = width;
    panel.raster.height = height;
    const ctx = panel.raster.getContext("2d");
    const image = ctx.createImageData(width, height);
    const columns = Array.from({length: width}, (_, i) =>
      nearest(lon, projection.inverse(projection.left + (i + .5) * projection.mapWidth / width, 0)[0]));
    const rows = Array.from({length: height}, (_, j) =>
      nearest(lat, projection.inverse(0, projection.top + (j + .5) * projection.mapHeight / height)[1]));
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const value = field[rows[j] * lon.length + columns[i]];
        const offset = (j * width + i) * 4;
        const color = getColor(value);
        if (color) {
          image.data[offset] = color[0];
          image.data[offset + 1] = color[1];
          image.data[offset + 2] = color[2];
          image.data[offset + 3] = 255;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  function drawContours(ctx, p, lines, scale) {
    const labels = [];
    const labeled = new Set();
    ctx.beginPath();
    for (const [level, ...points] of lines) {
      let length = 0, oldX, oldY;
      const inside = [];
      for (let j = 0; j < points.length; j += 2) {
        const x = p.x(points[j] / 10000), y = p.y(points[j + 1] / 10000);
        if (j) {
          ctx.lineTo(x, y);
          length += Math.hypot(x - oldX, y - oldY);
        } else ctx.moveTo(x, y);
        [oldX, oldY] = [x, y];
        if (x > p.left + 24 && x < p.left + p.mapWidth - 24 &&
            y > p.top + 12 && y < p.top + p.mapHeight - 12) inside.push([x, y]);
      }
      if (length > 52 && inside.length > 4 && !labeled.has(level)) {
        const point = [0.53, 0.3, 0.77].map((part) => inside[Math.floor(part * inside.length)])
          .find(([x, y]) => labels.every(([px, py]) => Math.abs(x - px) > 33 || Math.abs(y - py) > 18));
        if (point) {
          labels.push([...point, scale.contours_m[level]]);
          labeled.add(level);
        }
      }
    }
    stroke(ctx, "#24282e", .85, "#ffffffe6");
    ctx.font = "bold 10px Arial";
    ctx.textAlign = "center";
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = "#fff";
    ctx.fillStyle = "#172029";
    for (const [x, y, label] of labels) {
      ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
    }
  }

  function drawVectors(ctx, p, fields, reference, {lon, lat}) {
    const [, , u, v] = fields;
    const spacing = Math.max(1, Math.ceil(33 / (p.x(lon[1]) - p.x(lon[0]))));
    ctx.beginPath();
    for (let j = Math.floor(spacing / 2); j < lat.length; j += spacing) {
      const y = p.y(lat[j]);
      const longitudeScale = p.cos / Math.cos(lat[j] * Math.PI / 180);
      for (let i = Math.floor(spacing / 2); i < lon.length; i += spacing) {
        const x = p.x(lon[i]), k = j * lon.length + i;
        if (x < p.left || x > p.left + p.mapWidth || y < p.top || y > p.top + p.mapHeight) continue;
        const dx = u[k] * longitudeScale, dy = -v[k];
        const angle = Math.atan2(dy, dx);
        const length = 15 * fields[0][k] / reference;
        if (!(length >= 2.5)) continue;
        const ax = Math.cos(angle) * length / 2, ay = Math.sin(angle) * length / 2;
        const head = Math.min(length * .45, 5);
        const tipX = x + ax, tipY = y + ay;
        ctx.moveTo(x - ax, y - ay);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(tipX - head * Math.cos(angle - .55), tipY - head * Math.sin(angle - .55));
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - head * Math.cos(angle + .55), tipY - head * Math.sin(angle + .55));
      }
    }
    stroke(ctx, "#273340", .95, "#ffffffc0");
  }

  function overlays(ctx, p, i, selectedTrack, visible = null, reference = selectedTrack) {
    const active = visible || (name => name === "coast" || show(name));
    if (active("coast")) {
      ctx.beginPath();
      window.BIGUA_COAST.forEach((points) => line(ctx, points, p));
      stroke(ctx, "#362e2b", 1.05, "#faf7e9e0");
    }
    const marker = selectedTrack.boxes[i];
    if (active("box")) {
      const [w, e, s, n] = marker.selected;
      ctx.beginPath();
      ctx.rect(p.x(w), p.y(n), p.x(e) - p.x(w), p.y(s) - p.y(n));
      ctx.setLineDash([6, 3]);
      stroke(ctx, "#222e49", 1.8, "#fff");
      ctx.setLineDash([]);
    }
    if (active("track")) {
      ctx.beginPath();
      line(ctx, reference.boxes.map((b) => [b.x, b.y]), p);
      stroke(ctx, "#162631", 1.5, "#fff");
      reference.boxes.forEach((point, j) => {
        ctx.beginPath();
        ctx.arc(p.x(point.x), p.y(point.y), 2.8, 0, 2 * Math.PI);
        ctx.fillStyle = P.phaseColor(BiguaTime.phaseAt(reference, j));
        ctx.fill();
        stroke(ctx, "#fff", .9);
      });
    }
    if (active("center")) {
      const x = p.x(marker.x), y = p.y(marker.y);
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x, y + 7);
      stroke(ctx, "#101920", 2.3, "#fff");
    }
  }

  function paint(panel, layers) {
    const {canvas} = panel;
    const width = canvas.clientWidth;
    if (width < 80) return;
    const p = panel.projection = projection(width);
    const height = Math.ceil(p.top + p.mapHeight + 28);
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.height = height + "px";
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.left, p.top, p.mapWidth, p.mapHeight);
    ctx.clip();
    ctx.fillStyle = "#e4e6e8";
    ctx.fillRect(p.left, p.top, p.mapWidth, p.mapHeight);
    ctx.imageSmoothingEnabled = false;
    layers(ctx, p);
    ctx.restore();
    axes(ctx, p, true);
  }

  function plotRaster(panel, ctx, p, grid, field, color) {
    rasterize(panel, p, grid, field, color);
    ctx.drawImage(panel.raster, p.left, p.top, p.mapWidth, p.mapHeight);
    axes(ctx, p, false);
  }

  function legend(panel, maximum, units, rain = false) {
    const key = panel.node.querySelector(".map-scale");
    key.style.setProperty("--scale", "linear-gradient(to right, " +
      P.maps[panel.palette].map(([fraction, color]) => color + " " + fraction * 100 + "%").join(",") + ")");
    key.replaceChildren(...[0, .25, .5, .75, 1].map(fraction => {
      const tick = document.createElement("span");
      tick.textContent = C.fmt(maximum * (rain ? fraction ** 2 : fraction), rain ? 4 : 5);
      return tick;
    }));
    key.setAttribute("aria-label", "Escala de 0 a " + maximum + " " + units + (rain ? " · cor em raiz quadrada" : ""));
  }

  function draw(panel, frame, hpa, i, dataset) {
    const scale = dataset.scales[hpa];
    const maxSpeed = Math.max(...datasets.map(item => item.scales[hpa].speed_max_ms));
    const reference = maxSpeed / 2;
    paint(panel, (ctx, p) => {
      const rgb = P.rgb8[panel.palette];
      plotRaster(panel, ctx, p, dataset.grid, frame.fields[0], value => Number.isFinite(value) ?
        rgb[Math.min(255, Math.round(255 * value / maxSpeed))] : null);
      if (show("height")) drawContours(ctx, p, frame.lines, scale);
      if (show("vectors")) drawVectors(ctx, p, frame.fields, reference, dataset.grid);
      overlays(ctx, p, i, runTracks[datasets.indexOf(dataset)]);
    });
    const time = C.fullTime(data.time[i]);
    panel.node.querySelector(".map-time").textContent = time;
    const band = hpa >= 700 ? "Baixos níveis" : hpa <= 400 ? "Altos níveis" : "Níveis médios";
    panel.node.querySelector("h3").textContent = dataset.dataset + " · " + band + " · " + hpa + " hPa";
    panel.node.dataset.time = data.time[i];
    panel.node.dataset.level = hpa;
    panel.node.dataset.source = dataset.dataset;
    panel.node.dataset.bounds = JSON.stringify(bounds);
    legend(panel, maxSpeed, "m s⁻¹");
    panel.node.querySelector("figcaption").textContent = "Vento (m s⁻¹) · " + panel.palette +
      (show("height") ? " · HGT a cada " + C.fmt(scale.contour_interval_m) + " m" : "") +
      (show("vectors") ? " · Vetor → de 15 px = " + C.fmt(reference) + " m s⁻¹" : "");
  }

  function drawMaps() {
    if (!snapshot) return;
    panels.forEach((panel, k) => draw(panel, snapshot.frames[k], snapshot.levels[k], snapshot.i, panel.dataset));
  }

  function drawRain() {
    if (!rainSnapshot) return;
    const {frames, period, maximum, i, mode} = rainSnapshot;
    rainPanels.forEach((panel, k) => {
      const grid = rainProduct.grid[panel.dataset];
      paint(panel, (ctx, p) => {
        plotRaster(panel, ctx, p, grid, frames[k], value => P.rainColor(value, maximum, panel.palette));
        overlays(ctx, p, i, panel.dataset === "WRF" ? runTracks.find(t => t.reference.dataset === "WRF") : track);
      });
      panel.node.querySelector("h3").textContent = panel.dataset;
      panel.node.querySelector(".map-time").textContent = C.fullTime(period.start) + " a " + C.fullTime(period.end);
      panel.node.querySelector("figcaption").textContent =
        (panel.dataset === "IMERG" ? "Estimativa de precipitação por satélite" : "Simulação regional") + " · mm · cor em raiz quadrada";
      panel.node.dataset.time = data.time[i];
      panel.node.dataset.start = period.start;
      panel.node.dataset.end = period.end;
      panel.node.dataset.mode = mode;
      panel.node.dataset.bounds = JSON.stringify(bounds);
      legend(panel, maximum, "mm", true);
    });
  }

  function drawAll() {
    drawMaps();
    drawRain();
    satellite?.draw();
  }

  async function refreshRain(i) {
    if (!rainProduct) return;
    const token = ++rainSequence;
    const mode = rainMode.value;
    const options = rainProduct.modes[mode];
    const frameIndex = options.selection[i];
    const period = options.intervals[frameIndex];
    rainSection.setAttribute("aria-busy", "true");
    try {
      const frames = await Promise.all(rainPanels.map(panel => BiguaFrames.rain(panel.dataset, mode, frameIndex)));
      if (token !== rainSequence) return;
      rainSnapshot = {frames, period, maximum: options.max_mm, i, mode};
      for (const panel of rainPanels) panel.node.querySelector(".map-values").textContent = "";
      drawRain();
      $("rain-period").textContent = period.hours + " h · " + C.fullTime(period.start) + " a " + C.fullTime(period.end) +
        (mode === "total" ? " · Campo fixo durante a navegação." : "");
    } catch (error) {
      if (token === rainSequence) $("rain-period").textContent = "Falha ao carregar a precipitação.";
      console.error(error);
    } finally {
      if (token === rainSequence) rainSection.setAttribute("aria-busy", "false");
    }
  }

  function inspectRain(panel, k, event) {
    if (!rainSnapshot || !panel.projection) return;
    const [x, y] = panel.projection.inverse(event.offsetX, event.offsetY);
    const label = panel.node.querySelector(".map-values");
    if (x < bounds[0] || x > bounds[1] || y < bounds[2] || y > bounds[3]) {
      label.textContent = "";
      return;
    }
    const {lon, lat} = rainProduct.grid[panel.dataset];
    const col = nearest(lon, x), row = nearest(lat, y);
    const value = rainSnapshot.frames[k][row * lon.length + col];
    label.textContent = C.fmt(lon[col], 5) + "°, " + C.fmt(lat[row], 5) + "° · " +
      (Number.isFinite(value) ? C.fmt(value, 5) + " mm" : "sem dado");
  }

  async function refresh(i) {
    const token = ++sequence;
    const levels = panels.map(({level}) => level.value);
    section.setAttribute("aria-busy", "true");
    status("Carregando " + C.fullTime(data.time[i]) + "…");
    try {
      const frames = await Promise.all(panels.map((panel, k) => BiguaFrames.load(panel.dataset, i, levels[k])));
      if (token !== sequence) return;
      snapshot = {i, levels, frames};
      for (const {node} of panels) node.querySelector(".map-values").textContent = "";
      drawMaps();
      status("");
    } catch (error) {
      if (token === sequence) status("Falha ao carregar os campos sinóticos. Selecione outro horário ou nível para tentar novamente.");
      console.error(error);
    } finally {
      if (token === sequence) section.setAttribute("aria-busy", "false");
    }
    if (trackIndex !== i && token === sequence) {
      trackIndex = i;
      await drawTrack(i);
    }
  }

  function inspect(panel, k, event) {
    if (!snapshot || !panel.projection) return;
    const [x, y] = panel.projection.inverse(event.offsetX, event.offsetY);
    const hint = panel.node.querySelector(".map-values");
    if (x < bounds[0] || x > bounds[1] || y < bounds[2] || y > bounds[3]) {
      hint.textContent = "";
      return;
    }
    const {lon, lat} = panel.dataset.grid;
    const col = nearest(lon, x), row = nearest(lat, y);
    const node = row * lon.length + col;
    const [speed, height] = snapshot.frames[k].fields.map((field) => field[node]);
    const fmt = (value) => Number.isFinite(value) ? C.fmt(value, 4) : "sem dado";
    hint.textContent = C.fmt(lon[col], 5) + "°, " + C.fmt(lat[row], 5) + "° · " +
      fmt(speed) + " m s⁻¹ · " + fmt(height) + " m";
  }

  const player = BiguaTime.mount($("time-control"), (i) => {
    index = i;
    return Promise.all([refresh(i), refreshRain(i), satellite?.refresh(i)]);
  });
  const drawTrack = BiguaTrack.mount($("track-pair"), runTracks, player.seekPoint);
  index = player.setRun(runTracks);
  await drawTrack(index);
  trackIndex = index;
  await Promise.all([refresh(index), refreshRain(index), satellite?.refresh(index)]);
  zoomControls.forEach(control => control.addEventListener("change", zoom));
  rainMode.addEventListener("change", () => refreshRain(index));
  levelControls.forEach(level => level.addEventListener("change", () => refresh(index)));
  const resize = new ResizeObserver(drawAll);
  for (const [i, panel] of panels.entries()) {
    panel.canvas.addEventListener("pointermove", (event) => inspect(panel, i, event));
    panel.canvas.addEventListener("pointerleave", () => { panel.node.querySelector(".map-values").textContent = ""; });
    resize.observe(panel.node.querySelector(".synoptic-panel-head"));
  }
  for (const [i, panel] of rainPanels.entries()) {
    panel.canvas.addEventListener("pointermove", event => inspectRain(panel, i, event));
    panel.canvas.addEventListener("pointerleave", () => { panel.node.querySelector(".map-values").textContent = ""; });
    resize.observe(panel.node.querySelector(".synoptic-panel-head"));
  }
  section.querySelectorAll('input[type="checkbox"]').forEach(el => el.addEventListener("change", drawAll));
  document.documentElement.dataset.reportReady = "true";
})().catch((error) => {
  document.getElementById("synoptic-status").textContent = "Falha ao carregar o explorador sinótico.";
  console.error(error);
});
