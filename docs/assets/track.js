"use strict";

window.BiguaTrack = (() => {
  const C = BiguaCharts;
  const P = BiguaPalettes;

  function phaseMarkers(run) {
    const groups = run.phases?.byPhase || [];
    const unknown = run.boxes.map((_, i) => i).filter((i) => !run.phases?.labels[i]);
    return [...groups, ...(unknown.length ? [{id: "unclassified", type: "unclassified", cycle: 1, indices: unknown}] : [])]
      .filter((p) => p.indices.length).map((p) => ({
        x: p.indices.map((i) => run.boxes[i].x), y: p.indices.map((i) => run.boxes[i].y),
        text: p.indices.map((i) => C.fullTime(run.time[i])), customdata: p.indices,
        type: "scatter", mode: "markers", name: P.phaseName(p),
        marker: {symbol: P.phase[p.type].symbol + (p.cycle > 1 ? "-open" : ""), color: P.phaseColor(p),
          size: 8, line: {width: 1}},
        hovertemplate: "%{text}<br>lat %{y:.2f}° · lon %{x:.2f}°<extra>" + P.phaseName(p) + "</extra>"
      }));
  }

  function draw(run, timeIndex, id, extent, seek) {
    const box = run.boxes[timeIndex];
    const bounds = (values) => {
      const [w, e, s, n] = values;
      return {x: [w, e, e, w, w], y: [s, s, n, n, s]};
    };
    const boxTrace = (kind, label, color, dash, width) => ({
      ...bounds(box[kind]), type: "scatter", mode: "lines", name: label,
      line: {color, dash, width}, hoverinfo: "skip"
    });
    const coast = [0, 1].map((axis) => window.BIGUA_COAST.flatMap(
      (line) => [...line.map((point) => point[axis]), null]));
    const data = [
      {x: coast[0], y: coast[1], type: "scatter", mode: "lines",
        showlegend: false, hoverinfo: "skip", line: {color: "#848c91", width: 1}},
      boxTrace("input", "Limites da fonte", "#7f8b92", "dot", 1),
      boxTrace("selected", "Grade selecionada", "#215779", "solid", 3),
      boxTrace("requested", "Caixa solicitada", "#b35328", "dash", 2),
      {x: run.boxes.map((b) => b.x), y: run.boxes.map((b) => b.y), type: "scatter", mode: "lines",
        name: "Trajetória", showlegend: false, hoverinfo: "skip", line: {color: "#465661", width: 1.2}},
      ...phaseMarkers(run),
      {x: [box.x], y: [box.y], type: "scatter", mode: "markers", name: "Horário selecionado",
        showlegend: false, marker: {color: "#17252f", size: 10, symbol: "circle-open", line: {width: 2}},
        hoverinfo: "skip"}
    ];
    const boundsText = (values) => values.map((v, i) =>
      ["O ", "L ", "S ", "N "][i] + C.fmt(v, 6) + "°").join(" · ");
    document.getElementById(id + "-facts").textContent = C.fullTime(run.time[timeIndex]) + " · " + (run.phases ? P.phaseName(BiguaTime.phaseAt(run, timeIndex)) : "Fases pendentes") + " · lat " + C.fmt(box.y) + "° · lon " +
      C.fmt(box.x) + "° · " + box.nx + " × " + box.ny + " pontos. Solicitada (" +
      boundsText(box.requested) + "). Selecionada (" + boundsText(box.selected) + ").";
    const [w, e, s, n] = extent;
    const mobile = matchMedia("(max-width: 650px)").matches;
    return C.plot(id, data, {
      link: {group: "trajectory", axes: ["xaxis", "yaxis"], seek},
      height: mobile ? 428 : 445, xaxis: C.axis({title: "Longitude (°)", range: [w - 1, e + 1], constrain: "domain"}),
      yaxis: C.axis({title: "Latitude (°)", range: [s - 2, n + 2], scaleanchor: "x",
        scaleratio: 1 / Math.cos((s + n) / 2 * Math.PI / 180), constrain: "domain"}),
      legend: {orientation: "h", y: mobile ? -.29 : -.19}, margin: {l: 54, b: mobile ? 125 : 87, r: 10, t: 22},
      uirevision: run.reference.id
    });
  }


  function mount(root, datasets, seek) {
    root.classList.add("compare-grid", "comparison-tracks");
    const prepared = datasets.map((item, index) => {
      const id = "track-plot-" + index;
      const panel = document.createElement("figure");
      const heading = document.createElement("h3");
      const chart = document.createElement("div");
      const facts = document.createElement("figcaption");
      heading.textContent = item.reference.dataset;
      chart.id = id;
      chart.className = "chart";
      facts.id = id + "-facts";
      facts.className = "detail";
      panel.append(heading, chart, facts);
      root.append(panel);
      return {id, run: {...item, phases: BiguaTime.own(item)}};
    });
    const extent = prepared[0].run.boxes[0].input;
    return (index) => Promise.all(prepared.map(({id, run}) => draw(run, index, id, extent, seek)));
  }

  return {mount};
})();
