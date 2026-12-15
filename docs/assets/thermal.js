"use strict";

(async () => {
  const C = BiguaCharts, P = BiguaPalettes, T = BiguaTime;
  const data = BIGUA_THERMAL;
  const runs = BIGUA_LEC;
  const names = runs.map(run => run.reference.dataset);
  const time = data.time, levels = data.levels;
  const $ = id => document.getElementById(id);
  const labels = {B: "B", VTL: "−Vₜᴸ", VTU: "−Vₜᵁ"};
  const values = names.map(name => data.datasets[name].samples);
  const display = names.map(name => data.datasets[name].display);
  const indices = time.map((_, i) => i);
  const fmt = v => Number.isFinite(v) ? C.fmt(v, 4) : "—";
  const cell = (i, key) => values[i].map(s => s[key]);
  const move = i => data.motion[i];
  const finite = array => array.filter(Number.isFinite);
  const bounds = (array, anchors = []) => {
    const vals = [...finite(array), ...anchors];
    const min = Math.min(...vals), max = Math.max(...vals);
    const pad = Math.max((max - min) * .07, 1);
    return [min - pad, max + pad];
  };
  const extents = Object.fromEntries(Object.keys(labels).map(key => [key,
    bounds(values.flatMap(samples => samples.map(s => s[key])), key === "B" ? [-10, 10] : [0])]));
  const anomalyLimit = Math.max(.5, ...finite(values.flatMap(samples =>
    samples.flatMap(s => s.annular_anomaly_K))).map(Math.abs));
  const thickness = data.layers.map((_, l) => {
    let min = Infinity, max = -Infinity;
    for (const source of display) for (const frame of source.maps) for (const row of frame[l]) {
      for (const value of row) if (Number.isFinite(value)) {
        min = Math.min(min, value); max = Math.max(max, value);
      }
    }
    return [min, max];
  });
  const edges = {l: 64, r: 22, b: 65, t: 32};
  const phaseInfo = (i, j) => T.phaseAt(runs[i], j);
  const phaseLabel = (i, j) => P.phaseName(phaseInfo(i, j));
  const colors = i => indices.map(j => P.phaseColor(phaseInfo(i, j)));
  const phaseHover = i => indices.map(j => C.fullTime(time[j]) + " · " + phaseLabel(i, j));
  const phaseMarkers = i => ({size: 7, color: colors(i),
    symbol: indices.map(j => P.phase[phaseInfo(i, j).type].symbol)});
  const timeline = T.mount($("time-control"), index => {
    current = index;
    return refresh();
  });
  let current = timeline.setRun(runs);
  let pending = Promise.resolve();
  const refresh = () => {
    const index = current;
    pending = pending.catch(() => {}).then(() => Promise.all([
      drawCps(index), drawMaps(index), drawSections(index), drawProfile(index)
    ]));
    return pending;
  };

  const horiz = value => ({
    type: "line", xref: "paper", x0: 0, x1: 1, y0: value, y1: value, layer: "below",
    line: {dash: "dot", width: 1, color: "#45545c"}
  });

  function cpsPanel(key, i, index) {
    const x = cell(i, "VTL"), y = cell(i, key);
    const available = indices.filter(j => x[j] != null && y[j] != null);
    const first = available[0], last = available.at(-1);
    const marker = (j, symbol, label) => ({
      type: "scatter", mode: "markers", showlegend: false, x: [x[j]], y: [y[j]],
      customdata: [j], marker: {symbol, size: 13, color: "#172127", line: {width: 1.7}},
      hovertemplate: label + " · " + (time[j] ? C.fullTime(time[j]) : "") + "<extra></extra>"
    });
    const id = "cps-" + (key === "B" ? "b" : "u") + "-" + i;
    return C.plot(id, [{
      x, y, mode: "lines+markers", type: "scatter", showlegend: false, customdata: indices,
      connectgaps: false, text: phaseHover(i), line: {color: "#637682", width: 1.5}, marker: phaseMarkers(i),
      hovertemplate: "%{text}<br>" + labels.VTL + " %{x:.1f} m · " + labels[key] + " %{y:.1f} m<extra></extra>"
    }, marker(first, "triangle-up-open", "Primeiro ponto disponível"),
    marker(last, "square-open", "Último ponto disponível"), marker(index, "circle-open", "Selecionado")],
    {height: 325, margin: edges, xaxis: C.axis({title: labels.VTL + " (m)", range: extents.VTL}),
      yaxis: C.axis({title: labels[key] + " (m)", range: extents[key]}),
      shapes: key === "B" ? [horiz(-10), horiz(10)] : [],
      link: {group: "thermal-cps-" + key, axes: ["xaxis", "yaxis"], seek: timeline.seekPoint}});
  }

  function drawCps(index) {
    $("thermal-current").textContent = names.map((name, i) => {
      const s = values[i][index];
      const measurements = Object.keys(labels).map(k => labels[k] + " " + fmt(s[k])).join(" · ");
      const coverage = s.circle_complete ? (move(index).bearing == null ? " · deslocamento inferior a 10 km" : "") :
        " · círculo incompleto";
      return name + " · " + measurements + " (m)" + coverage;
    }).join(" | ");
    return Promise.all([...names.flatMap((_, i) => [cpsPanel("B", i, index), cpsPanel("VTU", i, index)]),
      ...Object.keys(labels).map(key => C.plot("cps-series-" + key, names.map((name, i) =>
        C.trace(time, cell(i, key), name, name, "m", {line: {color: P.terms[name], dash: i ? "dash" : "solid"},
          customdata: indices, marker: phaseMarkers(i), text: phaseHover(i), connectgaps: false,
          hovertemplate: "%{text}<br>%{y:.2f} m<extra>%{fullData.name}</extra>"})),
      {height: 250, title: {text: labels[key] + " (m)"}, margin: {...edges, t: 72, b: 55},
        xaxis: C.timeAxis(time, 0, time.length - 1), yaxis: C.axis({range: extents[key]}),
        shapes: [C.verticalMark(time[index]), ...(key === "B" ? [horiz(-10), horiz(10)] : [])],
        link: {group: "thermal-series", seek: timeline.seekPoint}}))]);
  }

  const path = (points, options = {}) => ({
    x: points.map(p => p[0]), y: points.map(p => p[1]), type: "scatter",
    mode: "lines", hoverinfo: "skip", showlegend: false, line: {color: "#213139", width: 1.5}, ...options
  });

  function drawMaps(index) {
    const layer = Number($("thickness-layer").value);
    const [zmin, zmax] = thickness[layer], state = move(index);
    const [lon, lat] = state.center;
    const a = Math.cos(lat * Math.PI / 180);
    const xRange = [lon - 5.15 / a, lon + 5.15 / a], yRange = [lat - 5.15, lat + 5.15];
    const annotations = state.arrow.length ? [{
      x: state.arrow[1][0], y: state.arrow[1][1], ax: lon, ay: lat, xref: "x", yref: "y",
      axref: "x", ayref: "y", text: "", showarrow: true, arrowhead: 3, arrowwidth: 2, arrowcolor: "#12191c"
    }] : [];
    return Promise.all(display.map((source, i) => {
      $("thermal-map-status-" + i).textContent = (values[i][index].circle_complete ?
        "Círculo coberto pela grade." : "Círculo incompleto. O campo termina no limite da grade.") +
        (state.bearing == null ? " Direção indefinida." : " Rumo " + fmt(state.bearing) + "° a partir do norte.");
      return C.plot("thermal-map-" + i, [
        {type: "heatmap", x: source.lon, y: source.lat, z: source.maps[index][layer], colorscale: P.maps.batlow,
          zmin, zmax, zsmooth: false, colorbar: {title: "m", thickness: 11}, hoverongaps: false,
          hovertemplate: "%{x:.2f}°, %{y:.2f}°<br>%{z:.1f} m<extra></extra>"},
        ...BIGUA_COAST.map(points => path(points, {line: {color: "#161c20", width: 1}})),
        path(state.circle, {line: {color: "#131d24", width: 2}}),
        path(state.axis, {line: {color: "#12191c", dash: "dash", width: 2}}),
        {type: "scatter", mode: "markers", x: [lon], y: [lat], marker: {symbol: "x", size: 9, color: "#0c1821"},
          hoverinfo: "skip", showlegend: false}
      ], {height: 365, margin: {...edges, r: 57}, xaxis: C.axis({title: "Longitude (°)", range: xRange}),
        yaxis: C.axis({title: "Latitude (°)", range: yRange, scaleanchor: "x", scaleratio: 1 / a,
          constrain: "domain"}), annotations});
    }));
  }

  function drawSections(index) {
    return Promise.all(names.map((name, i) => {
      const phaseLines = T.own(runs[i]).byPhase.slice(1).map(p => C.verticalMark(p.start));
      return C.plot("thermal-section-" + i, [{
        type: "heatmap", x: time, y: levels,
        z: levels.map((_, k) => values[i].map(s => s.annular_anomaly_K[k])),
        colorscale: P.maps.vik, zmin: -anomalyLimit, zmax: anomalyLimit, zsmooth: false,
        hoverongaps: false, colorbar: {title: "K", thickness: 11},
        hovertemplate: "%{x|%d/%m %H:%M} UTC<br>%{y} hPa · %{z:.2f} K<extra>" + name + "</extra>"
      }], {height: 330, margin: {...edges, t: 20, r: 64},
        xaxis: C.timeAxis(time, 0, time.length - 1), yaxis: C.axis({title: "Pressão (hPa)", range: [1000, 100]}),
        shapes: [...phaseLines, {...C.verticalMark(time[index]), layer: "above", line: {width: 2, color: "#172127"}}],
        link: {group: "thermal-sections", seek: timeline.seekPoint}});
    }));
  }

  function fillPeriods() {
    const mode = $("thermal-period").value;
    for (const [i, name] of names.entries()) {
      const label = $("thermal-select-label-" + i);
      label.hidden = mode === "time" || (mode === "reference" && i > 0);
      if (!i) label.querySelector("span").textContent = mode === "reference" ? "Intervalo ERA5" : name;
      const select = $("thermal-select-" + i);
      const periods = mode === "time" ? [] : T.periods(runs[i], mode);
      select.replaceChildren(...periods.map((p, j) => new Option(P.phaseName(p), j)));
    }
  }

  function drawProfile(index) {
    const mode = $("thermal-period").value;
    const summaries = names.map((name, i) => {
      const choice = Number($("thermal-select-" + (mode === "reference" ? 0 : i)).value);
      const period = mode === "time" ? null : T.periods(runs[i], mode)[choice];
      const selected = period ? period.indices : [index];
      const samples = selected.map(j => values[i][j].annular_anomaly_K);
      const byLevel = levels.map((_, k) => finite(samples.map(row => row[k])));
      return {name, period, counts: byLevel.map(arr => arr.length),
        actual: samples.filter(row => row.some(Number.isFinite)).length, expected: selected.length,
        profile: byLevel.map(arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null)};
    });
    C.table("thermal-profile-table", ["Conjunto", "Fase ou intervalo", "Início UTC", "Fim UTC",
      "Horários com ΔT / total", "Amostras por nível (mín.–máx.)"],
    summaries.map(s => [s.name, s.period ? P.phaseName(s.period) : phaseLabel(names.indexOf(s.name), index),
      C.shortTime(s.period?.start ?? time[index]), C.shortTime(s.period?.end ?? time[index]),
      s.actual + "/" + s.expected, Math.min(...s.counts) + "–" + Math.max(...s.counts)]));
    return C.plot("thermal-profile", summaries.map((s, i) => ({
      type: "scatter", mode: "lines+markers", name: s.name, x: s.profile, y: levels, customdata: s.counts,
      line: {color: P.terms[s.name], dash: i ? "dash" : "solid", width: 2}, marker: {size: 4}, connectgaps: false,
      hovertemplate: "%{y} hPa · %{x:.2f} K<br>%{customdata} amostras<extra>%{fullData.name}</extra>"
    })), {height: 345, margin: {...edges, t: 55}, xaxis: C.axis({title: "ΔT (K)", range: [-anomalyLimit, anomalyLimit]}),
      yaxis: C.axis({title: "Pressão (hPa)", range: [1000, 100]})});
  }

  function coverage() {
    $("thermal-legend").replaceChildren(...[...new Set(runs.flatMap((_, i) => indices.map(j =>
      phaseInfo(i, j).type)))].map(type => {
      const item = document.createElement("span");
      item.style.borderLeft = "9px solid " + P.phase[type].color;
      item.style.paddingLeft = ".35em";
      item.textContent = P.phase[type].label;
      return item;
    }));
    $("thermal-coverage").textContent = names.map((name, i) => name + " · " +
      values[i].filter(s => s.circle_complete).length + "/" + time.length + " círculos completos · " +
      values[i].filter(s => s.B != null).length + "/" + time.length + " valores de B").join(" | ");
    const coarse = data.datasets.WRF.wrf_nearest_era5_nodes;
    const meanAbs = arr => arr.reduce((a, b) => a + Math.abs(b), 0) / arr.length;
    $("thermal-sampling").textContent = "Para isolar parte do efeito da amostragem, os nós WRF mais próximos da grade ERA5 foram comparados nos horários em que as três estimativas existem. Diferenças absolutas médias em metros (WRF nativo–ERA5 / WRF nativo–WRF subamostrado) · " +
      Object.keys(labels).map(key => {
        const valid = indices.filter(j => values[0][j][key] != null && values[1][j][key] != null && coarse[j][key] != null);
        return labels[key] + " " + fmt(meanAbs(valid.map(j => values[1][j][key] - values[0][j][key]))) + " / " +
          fmt(meanAbs(valid.map(j => values[1][j][key] - coarse[j][key]))) + " (n=" + valid.length + ")";
      }).join(" · ") + ". A mesma subamostragem mantém a simulação e altera apenas os nós considerados.";
    C.table("thermal-table", ["UTC", ...names.flatMap(name => Object.keys(labels).map(k => name + " " + labels[k])),
      "Cobertura ERA5 / WRF", "Rumo (°)"], indices.map(j => [C.shortTime(time[j]),
      ...values.flatMap(samples => Object.keys(labels).map(key => fmt(samples[j][key]))),
      values.map(samples => samples[j].circle_complete ? "integral" : "incompleta").join(" / "), fmt(move(j).bearing)]));
  }

  $("thickness-layer").addEventListener("change", () => refresh());
  $("thermal-period").addEventListener("change", () => { fillPeriods(); refresh(); });
  for (const i of [0, 1]) $("thermal-select-" + i).addEventListener("change", () => refresh());
  fillPeriods();
  coverage();
  await refresh();
  document.documentElement.dataset.reportReady = "true";
})();
