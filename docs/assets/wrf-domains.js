"use strict";

(() => {
  const C = BiguaCharts;
  const {domains, track} = window.BIGUA_WRF_DOMAINS;
  const vertices = domains.flatMap(domain => domain.ring);
  const display = vertices.concat(track.points);
  const xs = display.map(point => point[0]), ys = display.map(point => point[1]);
  const west = Math.min(...xs), east = Math.max(...xs), south = Math.min(...ys), north = Math.max(...ys);
  const coast = [0, 1].map(axis => window.BIGUA_COAST.flatMap(
    line => [...line.map(point => point[axis]), null]));
  const trace = (points, options) => ({
    x: points.map(point => point[0]), y: points.map(point => point[1]),
    type: "scatter", mode: "lines", ...options
  });
  const colors = ["#215779", "#216853", "#665194"];
  const outlines = domains.map((domain, i) => trace(domain.ring, {
    name: `${domain.label} · ${domain.nominal_km} km`, hoverinfo: "name",
    line: {color: colors[i % colors.length], width: 2.5}
  }));
  const mobile = matchMedia("(max-width: 650px)").matches;
  C.plot("wrf-domain-map", [
    {x: coast[0], y: coast[1], type: "scatter", mode: "lines", name: "Linha de costa",
      showlegend: false, hoverinfo: "skip", line: {color: "#71777c", width: 1.4}},
    ...outlines,
    trace(track.points, {
      name: `Trajetória de referência (${track.dataset})`, mode: "lines+markers",
      marker: {color: "#a13c2d", size: 4, symbol: track.points.map((_, i) =>
        i === 0 ? "circle-open" : (i === track.points.length - 1 ? "square" : "circle"))},
      line: {color: "#a13c2d", width: 1.7},
      text: track.points.map(point => C.fullTime(point[2])),
      hovertemplate: "%{text}<br>Lat %{y:.2f}° · Lon %{x:.2f}°<extra>Trajetória</extra>"
    })
  ], {
    height: mobile ? 385 : 495,
    xaxis: C.axis({title: "Longitude (°)", range: [west - 2, east + 2], constrain: "domain",
      nticks: mobile ? 5 : 8, fixedrange: false}),
    yaxis: C.axis({title: "Latitude (°)", range: [south - 2, north + 2], constrain: "domain",
      scaleanchor: "x", scaleratio: 1 / Math.cos((south + north) * Math.PI / 360),
      nticks: mobile ? 5 : 8, fixedrange: false}),
    margin: {l: 49, r: 12, t: 57, b: 49}, showlegend: true,
    legend: {orientation: "h", x: 0, y: 1.02, yanchor: "bottom", font: {size: mobile ? 11 : 12}},
    plot_bgcolor: "#f9fbfc"
  });
})();
