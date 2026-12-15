"use strict";

window.BiguaCycle = (() => {
  const C = BiguaCharts;
  const F = BiguaFamilies;
  const T = BiguaTerms;
  const energy = ["Az", "Ae", "Kz", "Ke"];
  // Conversions connect the inner boxes. B crosses the sides and R enters vertically.
  const nodes = {Az: [.31, .73], Kz: [.69, .73], Ae: [.31, .27], Ke: [.69, .27]};
  const boundary = {Az: "BAz", Ae: "BAe", Kz: "BKz", Ke: "BKe"};
  const auxiliary = {Az: "Gz", Ae: "Ge", Kz: "BΦZ", Ke: "BΦE"};
  const sign = (v, digits = 3) => (v > 0 ? "+" : "") + C.fmt(v, digits);

  function edges(run) {
    const transfers = Object.entries(T.transfers).map(([term, [from, to]]) => {
      const [x, y] = nodes[from];
      const [xx, yy] = nodes[to];
      if (y === yy) {
        const margin = .10;
        return {term, from: [x + Math.sign(xx - x) * margin, y], to: [xx - Math.sign(xx - x) * margin, yy],
          text: [.5, y + .15]};
      }
      const verticalSign = Math.sign(yy - y);
      return {term, from: [x, y + verticalSign * .12], to: [xx, yy - verticalSign * .12],
        text: [x < .5 ? x - .02 : x + .02, .50], anchor: x < .5 ? "right" : "left"};
    });
    for (const box of energy) {
      const [x, y] = nodes[box];
      const left = x < .5;
      const upper = y > .5;
      const outside = left ? .04 : .96;
      const near = x + (left ? -.095 : .095);
      transfers.push({term: boundary[box], from: [outside, y], to: [near, y],
        text: [left ? .015 : .985, y + .145], anchor: left ? "left" : "right"});
      transfers.push({term: run.budgets[box].residual, from: [x, upper ? .93 : .07],
        to: [x, y + (upper ? .12 : -.12)], text: [x, upper ? .975 : .025]});
    }
    return transfers;
  }

  function drawPlot(graph, period, arrows, showRate, amplitude) {
    const m = period.means;
    const text = (x, y, content, style = {}) => ({x, y, text: content,
      xref: "x", yref: "y", showarrow: false, font: {size: 11, color: "#1a1a1a"}, ...style});
    const boxes = energy.map((term) => {
      const [x, y] = nodes[term];
      const v = showRate ? sign(m[F.rate(term)], 4) : C.fmt(m[term] / 1000, 4);
      return text(x, y, "<b>" + term + "</b><br>" + v, {bordercolor: "#315d78",
        bgcolor: "#f2f7fa", borderpad: 6, font: {size: 13, color: "#183a51"}});
    });
    const diagnostics = energy.map((term) => {
      const [x, y] = nodes[term];
      const name = auxiliary[term];
      return text(x < .5 ? .02 : .98, y - .145, name + " " + sign(m[name]), {
        xanchor: x < .5 ? "left" : "right", font: {size: 11, color: "#535b62"}});
    });
    const annotations = arrows.flatMap(({term, from, to, text: position, anchor}) => {
      const v = m[term];
      const [a, b] = v >= 0 ? [from, to] : [to, from];
      const ink = BiguaPalettes.sign[v >= 0 ? "positive" : "negative"];
      const width = 1.1 + 2.5 * Math.sqrt(Math.abs(v) / amplitude);
      return [
        {x: b[0], y: b[1], ax: a[0], ay: a[1], xref: "x", yref: "y", axref: "x", ayref: "y",
          text: "", showarrow: v !== 0, arrowhead: 3, arrowwidth: width, arrowcolor: ink},
        text(...position, term + " " + sign(v), {font: {size: 11, color: ink}, xanchor: anchor || "center"})
      ];
    });
    return C.plot(graph, [], {height: 228, showlegend: false,
      xaxis: {range: [0, 1], visible: false, fixedrange: true},
      yaxis: {range: [0, 1], visible: false, fixedrange: true},
      margin: {l: 5, r: 5, b: 8, t: 8}, annotations: [...annotations, ...boxes, ...diagnostics]});
  }

  function draw(datasets, mode, showRate) {
    const run = datasets[0];
    const arrows = edges(run);
    const sets = datasets.map(item => BiguaTime.periods(item, mode));
    const ids = [...new Set(sets.flatMap(items => items.map(item => item.id)))];
    const all = sets.flat();
    const scale = Math.max(...all.filter(p => p.n).flatMap(p =>
      arrows.map(({term}) => Math.abs(p.means[term]))), 1e-12);
    const grid = document.getElementById("cycles");
    for (const chart of grid.querySelectorAll(".js-plotly-plot")) Plotly.purge(chart);
    grid.replaceChildren();
    const plots = [];
    const columns = [];
    for (const [i, id] of ids.entries()) {
      const row = document.createElement("section");
      row.className = "cycle-pair";
      const header = document.createElement("header");
      header.className = "cycle-pair-header";
      const heading = document.createElement("h3");
      heading.textContent = BiguaTime.periodName(all.find(item => item.id === id), mode);
      const periods = sets.map(items => items.find(p => p.id === id));
      const coverage = periods.map(period => {
        if (!period) return "Período indisponível";
        const count = period.n + "/" + period.expected + " amostras";
        if (!period.n) return count;
        const time = mode === "day" ? value => C.shortTime(value).slice(6) : C.shortTime;
        return count + " · " + time(period.first) + "–" + time(period.last) + " UTC";
      });
      const summary = document.createElement("p");
      summary.className = "cycle-coverage";
      if (coverage.every(value => value === coverage[0])) {
        summary.textContent = coverage[0];
      } else {
        datasets.forEach((item, k) => {
          const detail = document.createElement("span");
          detail.textContent = item.reference.dataset + " · " + coverage[k];
          summary.append(detail);
        });
      }
      header.append(heading, summary);
      row.append(header);
      grid.append(row);
      datasets.forEach((item, k) => {
        const period = periods[k];
        const figure = document.createElement("figure");
        figure.className = "cycle-card";
        const title = document.createElement("figcaption");
        title.textContent = item.reference.dataset;
        figure.append(title);
        row.append(figure);
        columns.push({label: heading.textContent + " · " + title.textContent, period});
        if (period?.n) {
          const graph = document.createElement("div");
          graph.id = "cycle-plot-" + i + "-" + k;
          figure.append(graph);
          plots.push(drawPlot(graph.id, period, arrows, showRate, scale));
        } else {
          const empty = document.createElement("p");
          empty.className = "detail";
          empty.textContent = period ? "Sem observações" : "Período indisponível";
          figure.append(empty);
        }
      });
    }
    const keys = [...energy.map(term => showRate ? F.rate(term) : term),
      ...arrows.map(e => e.term), ...Object.values(auxiliary)];
    C.table("cycle-values", ["Termo", "Unidade", ...columns.map(item => item.label)], keys.map(term => [
      term.replace(" (finite diff.)", ""), C.units[run.units[term]],
      ...columns.map(({period}) => period?.n ? C.fmt(period.means[term], 6) : "—")
    ]));
    const names = {day: "Dias UTC", reference: "Intervalos comuns definidos pelo ERA5", own: "Fases próprias de cada conjunto"};
    document.getElementById("cycle-period").textContent = names[mode] + " · " +
      (showRate ? "Caixas em W m⁻² (tendência)." : "Caixas em kJ m⁻² (energia armazenada).") +
      " Setas e diagnósticos em W m⁻². Espessura na mesma escala entre os painéis.";
    return Promise.all(plots);
  }
  return {draw};
})();
