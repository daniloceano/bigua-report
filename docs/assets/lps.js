"use strict";

window.BiguaLps = (() => {
  const C = BiguaCharts;
  const T = BiguaTime;
  const P = BiguaPalettes;
  const flux = C.units["W/m**2"], energy = C.units["J/m**2"];
  const terms = ["Ca", "Ck", "BAe", "BKe", "Ge", "Ke"];
  const panels = [
    {x: "Ck", y: "Ca", title: "(a) Conversões energéticas"},
    {x: "BAe", y: "BKe", title: "(b) Fluxos de fronteira"}
  ];

  function range(values) {
    const lo = Math.min(0, ...values), hi = Math.max(0, ...values);
    const pad = (hi - lo || 1) * .1;
    return [lo - pad, hi + pad];
  }

  function scales(runs) {
    const values = term => runs.flatMap(run => run.series[term]);
    const limit = 2 ** Math.ceil(Math.log2(Math.max(...values("Ge").map(Math.abs)) || 1));
    const positive = [1 / 64, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1].map(fraction => fraction * limit);
    const bounds = [...positive.map(value => -value).reverse(), ...positive];
    const classes = bounds.length - 1;
    const palette = P.maps.vik;
    const colorscale = Array.from({length: classes}, (_, i) => {
      const color = palette[Math.round(i * (palette.length - 1) / (classes - 1))][1];
      return [[i / classes, color], [(i + 1) / classes, color]];
    }).flat();
    const geClass = value => bounds.slice(1, -1).filter(bound => value >= bound).length;
    const keMin = Math.min(...values("Ke")), keMax = Math.max(...values("Ke"));
    // Plotly takes diameters in pixels. Interpolating their squares makes circle area affine in Ke.
    const diameter = value => Math.sqrt(7 ** 2 + (23 ** 2 - 7 ** 2) *
      (keMax === keMin ? .5 : (value - keMin) / (keMax - keMin)));
    return {diameter, keTicks: [...new Set([keMin, (keMin + keMax) / 2, keMax])],
      bounds, geClass, colorscale, ranges: Object.fromEntries(terms.slice(0, 4).map(term => [term, range(values(term))]))};
  }

  function points(run, mode, phaseMode) {
    if (mode === "time") return run.time.map((time, i) => ({
      label: P.phaseName(T.phaseAt(run, i)), start: time, end: time, n: 1, expected: 1, indices: [i],
      values: Object.fromEntries(terms.map(term => [term, run.series[term][i]]))
    }));
    return T.periods(run, mode === "day" ? mode : phaseMode).map(period => ({
      ...period, label: T.periodName(period, mode),
      end: mode === "day" ? new Date(Date.parse(period.start) + 86400000).toISOString() : period.end,
      values: period.means
    })).filter(period => period.n);
  }

  function hover(name, point, mode) {
    const {label, start, end, n, expected, first, last} = point;
    return [
      "<b>" + name + " · " + label + "</b>",
      "Início " + C.fullTime(start),
      "Fim " + C.fullTime(end) + (mode === "day" ? " (exclusivo)" : ""),
      "Amostras " + n + "/" + expected,
      ...(n < expected ? ["Observadas de " + C.shortTime(first) + " a " + C.shortTime(last) + " UTC"] : []),
      ...terms.map(term => term + " = " + C.fmt(point.values[term], 5) + " " + (term === "Ke" ? energy : flux))
    ].join("<br>");
  }

  function trajectories(rows, index, panel, panelIndex, mode, scale) {
    const suffix = panelIndex ? "2" : "";
    const traces = [], markers = [], selections = [];
    for (const {name, series, visible} of rows) {
      const x = series.map(point => point.values[panel.x]), y = series.map(point => point.values[panel.y]);
      const color = P.terms[name], size = series.map(point => scale.diameter(point.values.Ke));
      const focus = series.findIndex(point => point.indices.includes(index));
      const base = {name, legendgroup: name, type: "scatter", xaxis: "x" + suffix, yaxis: "y" + suffix};
      traces.push({...base, x, y, mode: "lines", line: {color, width: 1.5},
        showlegend: !panelIndex, visible: visible ? true : "legendonly", hoverinfo: "skip"});
      // Each arrow uses a separate two-point stub. Plotly angles it from its preceding point in screen space.
      const ax = [], ay = [];
      for (let i = 1; i < x.length; i++) {
        if (x[i] === x[i - 1] && y[i] === y[i - 1]) continue;
        ax.push(x[i - 1], (x[i - 1] + x[i]) / 2, null);
        ay.push(y[i - 1], (y[i - 1] + y[i]) / 2, null);
      }
      traces.push({...base, x: ax, y: ay, mode: "markers", showlegend: false, visible, hoverinfo: "skip",
        marker: {symbol: "arrow", angleref: "previous", color, opacity: 1, line: {width: 0},
          size: ax.map((_, i) => i % 3 === 1 ? 11 : 0)}});
      markers.push({...base, x, y, mode: "markers", showlegend: false, visible,
        customdata: series.map(point => mode === "time" ? point.indices[0] : null),
        hovertext: series.map(point => hover(name, point, mode)), hovertemplate: "%{hovertext}<extra></extra>",
        marker: {symbol: "circle", size, color: series.map(point => scale.geClass(point.values.Ge)),
          coloraxis: "coloraxis", opacity: 1, line: {color, width: series.map((_, i) => i === 0 ? 3.2 : 1.6)}}});
      selections.push({...base, x: focus < 0 ? [] : [x[focus]], y: focus < 0 ? [] : [y[focus]],
        mode: "markers", showlegend: false, visible, hoverinfo: "skip",
        marker: {symbol: "circle-open", size: focus < 0 ? 0 : size[focus] + 9,
          color: "#1a1a1a", line: {width: 1.5}}});
    }
    return [...traces, ...selections, ...markers];
  }

  function figure(width, scale, revision) {
    const wide = width >= 730;
    const margin = {l: 58, r: 15, t: 37, b: wide ? 45 : 15, autoexpand: false};
    const innerWidth = width - margin.l - margin.r;
    const gap = wide ? 72 : 86, sidebar = 152, strip = 212;
    const side = Math.floor(wide ? (innerWidth - gap - sidebar) / 2 : Math.min(innerWidth, 460));
    const innerHeight = wide ? side : 2 * side + gap + strip;
    const x2 = side + gap, legendX = (x2 + side + 22) / innerWidth;
    const panelDomains = wide
      ? [[[0, side / innerWidth], [0, 1]], [[x2 / innerWidth, (x2 + side) / innerWidth], [0, 1]]]
      : [[[0, side / innerWidth], [1 - side / innerHeight, 1]],
        [[0, side / innerWidth], [strip / innerHeight, (strip + side) / innerHeight]]];
    const heading = (text, x, y) => ({text: "<b>" + text + "</b>", x, y, xref: "paper", yref: "paper",
      xanchor: "left", yanchor: "bottom", showarrow: false, font: {size: 13}, yshift: 5});
    const axis = (key, domain, anchor) => C.axis({title: key + " (" + flux + ")", domain, anchor,
      range: scale.ranges[key], automargin: false, mirror: true, nticks: 6,
      linecolor: "#39434b", zerolinecolor: "#a5aeb5", zerolinewidth: 1.5});
    const [[x, y], [xx, yy]] = panelDomains;
    const legendDomain = wide ? [legendX, 1] : [0, side / innerWidth];
    const keHeight = wide ? .16 : 51 / innerHeight;
    const geTicks = scale.bounds.map((value, i) => ({value, i}))
      .filter(({i}) => wide ? (i !== 5 && i !== 6) : [0, 2, 4, 7, 9, 11].includes(i));
    geTicks.push({value: 0, i: (scale.bounds.length - 1) / 2});
    geTicks.sort((a, b) => a.i - b.i);
    // Equal-width colour classes, labelled in the original (unequally spaced) units.
    const colorbar = {title: {text: "Ge (" + flux + ")", side: "top"}, thickness: 11, outlinewidth: .6,
      tickvals: geTicks.map(({i}) => i - .5), ticktext: geTicks.map(({value}) => C.fmt(value)), tickfont: {size: 10},
      ...(wide ? {x: legendX, y: 1, yanchor: "top", len: .58}
        : {orientation: "h", x: 0, xanchor: "left", y: 158 / innerHeight, yanchor: "top", len: side / innerWidth})};
    const left = scale.ranges.Ck[0];
    const layout = {width, height: innerHeight + margin.t + margin.b, margin, uirevision: revision, showlegend: true,
      xaxis: axis("Ck", x, "y"), yaxis: axis("Ca", y, "x"),
      xaxis2: axis("BAe", xx, "y2"), yaxis2: axis("BKe", yy, "x2"),
      xaxis3: {domain: legendDomain, range: [0, 1], anchor: "y3", visible: false, fixedrange: true},
      yaxis3: {domain: [0, keHeight], range: [0, 1], anchor: "x3", visible: false, fixedrange: true},
      coloraxis: {cmin: -.5, cmax: scale.bounds.length - 1.5, colorscale: scale.colorscale, colorbar},
      legend: {x: wide ? legendX : 0, y: wide ? .43 : 106 / innerHeight, xanchor: "left", yanchor: "top",
        orientation: wide ? "v" : "h", itemdoubleclick: false},
      annotations: [heading(panels[0].title, x[0], y[1]), heading(panels[1].title, xx[0], yy[1]),
        heading("Ke (10⁵ " + energy + ")", legendDomain[0], keHeight)],
      shapes: [{type: "line", xref: "x", yref: "y", x0: left, y0: -left, x1: 0, y1: 0,
        layer: "below", line: {color: "#39434b", dash: "dot", width: 1.25}}]};
    const key = {type: "scatter", mode: "markers+text", xaxis: "x3", yaxis: "y3", showlegend: false,
      hoverinfo: "skip", x: scale.keTicks.map((_, i) => (i + .5) / scale.keTicks.length),
      y: scale.keTicks.map(() => .64), text: scale.keTicks.map(value => C.fmt(value / 1e5, 3)),
      textposition: "bottom center", textfont: {size: 11}, marker: {symbol: "circle", size: scale.keTicks.map(scale.diameter),
        color: scale.keTicks.map(() => (scale.bounds.length - 2) / 2), coloraxis: "coloraxis",
        opacity: 1, line: {color: "#39434b", width: 1}}};
    return {layout, key};
  }

  function mount(order, player, changeVisibility, schedule) {
    const graph = document.getElementById("lps-plot");
    const selection = document.getElementById("lps-selection");
    const modeSelect = document.getElementById("lps-mode");
    const phaseSelect = document.getElementById("lps-phases");
    const phaseControls = document.getElementById("lps-phase-controls");
    const scale = scales(order);
    const series = new Map(order.map(run => [run, Object.fromEntries([
      ["reference", points(run, "phase", "reference")], ["own", points(run, "phase", "own")],
      ["day", points(run, "day")], ["time", points(run, "time")]
    ])]));
    let width = 0, state, bound = false;

    async function draw(runs, index) {
      state = [runs, index];
      width = graph.clientWidth;
      const mode = modeSelect.value, source = phaseSelect.value;
      const revision = mode === "phase" ? source : mode;
      phaseControls.hidden = mode !== "phase";
      const rows = order.map(run => ({name: run.reference.dataset, series: series.get(run)[revision], visible: runs.includes(run)}));
      const labels = rows.filter(row => row.visible).map(({name, series}) => {
        const point = series.find(point => point.indices.includes(index));
        return name + " · " + (point?.label ?? "Sem fase");
      });
      const summary = C.fullTime(order[0].time[index]) + " — " + labels.join(" · ");
      if (selection.textContent !== summary) selection.textContent = summary;
      const {layout, key} = figure(width, scale, revision);
      const traces = panels.flatMap((panel, i) => trajectories(rows, index, panel, i, mode, scale));
      await C.plot(graph.id, [...traces, key], layout);
      if (!bound) {
        graph.on("plotly_click", ({points}) => {
          if (modeSelect.value === "time" && Number.isInteger(points[0]?.customdata)) player.seekPoint(points[0]);
        });
        graph.on("plotly_legendclick", ({data, curveNumber}) => {
          changeVisibility(data[curveNumber].name);
          return false;
        });
        bound = true;
      }
    }

    new ResizeObserver(() => {
      if (state && graph.clientWidth !== width) schedule(() => draw(...state));
    }).observe(graph);
    return draw;
  }

  return {mount};
})();
