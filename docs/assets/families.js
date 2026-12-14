"use strict";

window.BiguaFamilies = (() => {
  const C = BiguaCharts;
  const P = BiguaPalettes;
  const T = BiguaTerms;
  const narrow = () => matchMedia("(max-width: 650px)").matches;
  const labels = {
    series: "Série temporal", panels: "Painéis temporais", heatmap: "Tempo–pressão",
    bars: "Médias por período", profiles: "Perfis no horário", meanprofiles: "Perfis médios por período"
  };
  const byFamily = {
    reservatorios: ["Az", "Ae", "Kz", "Ke"], conversoes: ["Ca", "Ce", "Cz", "Ck"],
    geracao: ["Gz", "Ge"], fronteiras: ["BAz", "BAe", "BKz", "BKe", "BΦZ", "BΦE"]
  };
  const mainGroup = (term) => Object.values(byFamily).find((group) => group.includes(term));
  const colorsFor = (term, modes) => modes.parts.includes(term) ?
    P.parts[modes.parts.indexOf(term)] : (modes.relation ? "#161616" : P.terms[term]);
  const {phaseName, phaseColor} = P;
  const rate = (term) => "∂" + term + "/∂t (finite diff.)";

  function bands(run, range = {}) {
    const {xref = "x", yref = "paper", shade = true} = range;
    const half = run.steps[0] * 500;
    const shapes = [];
    for (const period of run.phases?.byPhase || []) {
      const x0 = new Date(Date.parse(period.start) - half).toISOString();
      const x1 = new Date(Date.parse(period.end) + half).toISOString();
      if (shade) shapes.push({type: "rect", xref, yref, x0, x1, y0: 0, y1: 1, layer: "below",
        fillcolor: phaseColor(period), opacity: .10, line: {width: 0}});
      for (const x of [x0, x1]) if (!shapes.some((s) => s.type === "line" && s.x0 === x)) {
        shapes.push({type: "line", xref, yref, x0: x, x1: x, y0: 0, y1: 1, layer: "above",
          line: {width: 1, dash: "dot", color: phaseColor(period)}, opacity: .8});
      }
    }
    return shapes;
  }

  function fill(control, options, selected) {
    const previous = selected ?? control.value;
    control.replaceChildren(...options.map(([key, label]) => new Option(label, key)));
    if (options.some(([key]) => key === previous)) control.value = previous;
  }

  function getModes(family, run) {
    const primary = byFamily[family.id];
    const split = family.querySelector(".split").value;
    const stored = run.decompositions[split];
    const relation = stored && stored[2].every((part) => part in run.profiles) ? stored : null;
    const partKeys = relation ? relation[2] : [];
    const fluxGroup = family.querySelector(".flux-group").value;
    const terms = relation ? [split, ...partKeys] : primary.filter((term) => term in run.series &&
      (family.id !== "fronteiras" || (fluxGroup === "pressure") === term.startsWith("BΦ")));
    return {split, relation, parts: partKeys, terms};
  }

  function setup(family, run, change) {
    const id = family.id;
    family.innerHTML += `
      <div class="controls">
        <label>Visualização <select class="view" id="${id}-view"></select></label>
        <label hidden>Componentes <select class="split" id="${id}-split"></select></label>
        <label hidden>Grupo <select class="flux-group" id="${id}-group"></select></label>
        <label hidden>Termo <select class="filter" id="${id}-term"></select></label>
      </div>
      <div class="family-meta detail" aria-live="polite"></div>
      <div class="family-graphs"></div>
      <details class="term-method" open>
        <summary>Equações, unidades e interpretação física</summary>
        <div class="terms"></div>
      </details>`;
    const splitSelector = family.querySelector(".split");
    const splits = byFamily[family.id].filter((term) => run.decompositions[term]?.[2].every((key) => key in run.profiles));
    fill(splitSelector, [["", "Termos principais"], ...splits.map((term) => [term, "Decompor " + term])]);
    splitSelector.parentElement.hidden = splits.length === 0;
    const fluxSelector = family.querySelector(".flux-group");
    fill(fluxSelector, [["energy", "Fluxos de energia"], ["pressure", "Trabalho de pressão"]]);
    fluxSelector.parentElement.hidden = family.id !== "fronteiras";
    family.querySelectorAll("select").forEach((control) => control.addEventListener("change", () => change(family)));
  }

  function chartElements(family, rows) {
    const slot = family.querySelector(".family-graphs");
    const signature = rows.join("/");
    if (slot.dataset.layout !== signature) {
      for (const graph of slot.querySelectorAll(".js-plotly-plot")) Plotly.purge(graph);
      slot.replaceChildren();
      slot.dataset.layout = signature;
      let next = 0;
      for (const count of rows) {
        const row = document.createElement("div");
        if (count > 1) row.className = "compare-grid";
        slot.append(row);
        for (let i = 0; i < count; i++) {
          const graph = document.createElement("div");
          graph.className = "chart";
          graph.id = family.id + "-plot-" + next++;
          graph.setAttribute("aria-label", family.querySelector("h2").textContent);
          row.append(graph);
        }
      }
    }
    return [...slot.querySelectorAll(".chart")].map(graph => graph.id);
  }

  const ownRun = (run) => ({...run, phases: BiguaTime.own(run)});
  const column = (run, term) => run.series[term] || run.splitSeries[term];
  const chartTitle = (text) => ({text, x: .09, font: {size: 14}});
  const periodSet = (state) => state.runs.map(run => BiguaTime.periods(run, state.periodMode));
  const periodIds = (sets) => [...new Set(sets.flat().map(p => p.id))];

  function update(family, state) {
    const {runs, periodMode} = state;
    const run = runs[0];
    const modes = getModes(family, run);
    const factors = modes.relation?.[1] === "product";
    const additive = modes.relation?.[1] === "sum";
    const vertical = modes.terms.filter(term => runs.some(item => term in item.profiles));
    const columns = modes.terms.filter(term => runs.some(item => column(item, term)));
    const columnUnit = term => C.units[run.units[term] || run.units[modes.split]];
    const levelUnit = term => {
      const unit = runs.find(item => item.profiles[term])?.profiles[term].units;
      return C.units[unit] || unit;
    };
    const available = ["series", "panels", "bars", ...(vertical.length ? ["heatmap", "profiles", "meanprofiles"] : [])];
    const selector = family.querySelector(".view");
    fill(selector, available.filter(mode => !factors || ["heatmap", "profiles", "meanprofiles"].includes(mode))
      .map(mode => [mode, labels[mode]]));
    const view = selector.value;
    const isVertical = ["heatmap", "profiles", "meanprofiles"].includes(view);
    const filter = family.querySelector(".filter");
    filter.parentElement.hidden = !isVertical && view !== "bars";
    const choices = isVertical ? vertical : columns;
    if (!filter.parentElement.hidden) fill(filter, [...(view === "bars" ? [] : [["", "Todos"]]),
      ...choices.map(term => [term, term])]);
    const selected = !filter.parentElement.hidden && filter.value ? [filter.value] : choices;
    const opts = {...state, modes, selected, columnUnit, levelUnit,
      adjusted: (term, value) => additive && modes.parts.includes(term) ? value * modes.relation[0] : value};
    const periodDescription = {day: "Dias UTC", reference: "Intervalos comuns definidos pelo ERA5",
      own: "Fases próprias, com os intervalos de cada conjunto"};
    family.querySelector(".family-meta").textContent = [
      ["bars", "meanprofiles"].includes(view) ? periodDescription[periodMode] + "." : "",
      ["series", "panels", "heatmap"].includes(view) ? "Faixas e transições indicam as fases próprias disponíveis." : "",
      additive ? "Subtermos com o sinal da combinação. Séries e barras usam o fator de coluna. Preto indica o total." : "",
      factors ? "Os fatores têm unidades distintas. O produto com sinal é formado a cada nível e horário antes da integração ou da média." : "",
      family.id === "fronteiras" ? "Fluxos e trabalho de pressão estão disponíveis em coluna." : ""
    ].filter(Boolean).join(" ");
    const description = family.querySelector(".terms");
    const shown = modes.relation ? modes.terms : selected;
    const key = shown.join("/") + "/" + isVertical;
    if (description.dataset.key !== key) {
      T.describe(description, shown, run);
      if (additive) {
        T.math(description, modes.split === "Ca" ? String.raw`C_a(p)=-C_{a,1}(p)-C_{a,2}(p)` :
          String.raw`C_{k,\mathrm{tab}}(p)=\sum_{i=1}^5 C_{k,i}(p)`);
        T.para(description, "A soma foi verificada por nível e na integração trapezoidal em Pa. As contribuições em coluna têm unidade W m⁻².");
      }
      if (factors) T.math(description, modes.split + String.raw`(p)=-f_1(p)f_2(p)`);
      description.dataset.key = key;
    }
    description.querySelector(".dominant-components")?.remove();
    if (modes.split === "Ck" && ["bars", "meanprofiles"].includes(view)) {
      const detail = document.createElement("p");
      detail.className = "dominant-components";
      detail.textContent = "Maior contribuição média em módulo · " + runs.map(item =>
        item.reference.dataset + ": " + BiguaTime.periods(item, periodMode).filter(period => period.n).map(period => {
          const leading = [...modes.parts].sort((a, b) => Math.abs(period.means[b]) - Math.abs(period.means[a]))[0];
          return BiguaTime.periodName(period, periodMode) + " " + leading + " (" + C.fmt(period.means[leading], 3) + " W m⁻²)";
        }).join(", ")).join(" · ");
      description.append(detail);
    }
    if (view !== "bars") family.querySelector(".period-coverage")?.remove();
    if (view === "heatmap") return heatmaps(family, opts);
    if (view === "profiles" || view === "meanprofiles") return profiles(family, opts, view === "meanprofiles");
    if (view === "bars") return bars(family, opts);
    return timeSeries(family, opts, view === "panels" ? selected.map(term => [term]) : [selected]);
  }

  function timeLayout(state, run, shade = true) {
    const {start, end, timeIndex, seek} = state;
    return {link: {group: "utc", seek}, xaxis: C.timeAxis(run.time, start, end),
      shapes: [...bands(ownRun(run), {shade}), C.verticalMark(run.time[timeIndex])]};
  }

  function timeSeries(family, state, groups) {
    const {runs, start, end, modes, columnUnit, independent} = state;
    const ids = chartElements(family, groups.flatMap(() => runs.map(() => 1)));
    return Promise.all(groups.flatMap((terms, j) => {
      const values = runs.flatMap(item => terms.flatMap(term => column(item, term) || []));
      // Keep a small margin while using the same energy/rate scale across datasets.
      const low = Math.min(...values), high = Math.max(...values);
      const pad = (high - low || Math.abs(high) || 1) * .055;
      const fixed = independent ? {autorange: true} : {autorange: false, range: [low - pad, high + pad]};
      return runs.map((run, i) => {
        const traces = terms.filter(term => column(run, term)).map(term =>
          C.trace(run.time, column(run, term), term, term, columnUnit(term), {
            line: {color: colorsFor(term, modes), width: term === modes.split ? 3 : 1.8}
          }));
        return C.plot(ids[j * runs.length + i], traces, {
          ...timeLayout(state, run), title: chartTitle(run.reference.dataset), height: 290,
          yaxis: C.axis({title: columnUnit(terms[0]), tickformat: ".3~s", ...fixed}),
          margin: {l: 68, r: 20, t: 63, b: 57},
          uirevision: run.reference.id + terms.join("/") + start + "/" + end + "/" + independent
        });
      });
    }));
  }

  function heatmaps(family, state) {
    const {runs, selected, adjusted, levelUnit, pressureIndex} = state;
    const ids = chartElements(family, selected.map(() => runs.length));
    return Promise.all(selected.flatMap((term, j) => {
      const fields = runs.map(run => run.profiles[term]?.values.map(row => row.map(value => adjusted(term, value))));
      const limit = Math.max(...fields.flatMap(rows => rows?.flat().map(Math.abs) || [])) || 1;
      const positive = byFamily.reservatorios.includes(term) || ["Ce_1", "Cz_1"].includes(term);
      const colorscale = P.maps[positive ? (/_1$/.test(term) ? "devon" : "batlow") : "vik"];
      return runs.map((run, i) => {
        const levels = run.levelsPa.map(p => p / 100);
        const data = fields[i] ? [{type: "heatmap", x: run.time, y: levels,
          z: levels.map((_, p) => fields[i].map(row => row[p])), zsmooth: false,
          zmin: positive ? 0 : -limit, zmax: limit, zmid: positive ? undefined : 0, colorscale,
          colorbar: {title: {text: levelUnit(term), side: "right"}, thickness: 10, tickformat: ".2~s"},
          hovertemplate: "%{x|%d/%m %H:%M} UTC<br>%{y} hPa<br>" + term + " %{z:.5g} " + levelUnit(term) + "<extra></extra>"}] : [];
        const layout = timeLayout(state, run, false);
        const half = run.steps[0] * 500;
        layout.xaxis.range = [Date.parse(run.time[state.start]) - half, Date.parse(run.time[state.end]) + half];
        return C.plot(ids[j * runs.length + i], data, {...layout, height: 335,
          title: chartTitle(term + " · " + run.reference.dataset + (data.length ? "" : " · indisponível")),
          yaxis: C.axis({title: "Pressão (hPa)", range: [levels.at(-1), levels[0]], nticks: 7}),
          margin: {l: 64, r: 39, t: 40, b: 59},
          shapes: [...layout.shapes, {type: "line", xref: "paper", x0: 0, x1: 1,
            y0: levels[pressureIndex], y1: levels[pressureIndex], line: {color: "#3b4650", dash: "dot", width: 1}}]});
      });
    }));
  }

  function bars(family, state) {
    const {runs, selected: [term], modes, columnUnit, periodMode} = state;
    const sets = periodSet(state);
    const all = sets.flat();
    const ids = periodIds(sets);
    const [id] = chartElements(family, [1]);
    const plotLabels = ids.map(key => BiguaTime.periodName(all.find(p => p.id === key), periodMode));
    return C.plot(id, runs.map((run, i) => {
      const matches = ids.map(key => sets[i].find(p => p.id === key));
      return {
        type: "bar", name: run.reference.dataset, marker: {color: colorsFor(term, modes), pattern: {shape: state.order.indexOf(run) ? "/" : ""}},
        x: plotLabels, y: matches.map(p => p?.means[term] ?? null),
        customdata: matches.map(p => p ? BiguaTime.coverage(p) : "Período indisponível"),
        hovertemplate: "%{x}<br>" + term + " %{y:.5g} " + columnUnit(term) + "<br>%{customdata}<extra>%{fullData.name}</extra>"
      };
    }), {height: 335, barmode: "group", title: chartTitle(term),
      xaxis: C.axis({type: "category", showgrid: false}), yaxis: C.axis({title: columnUnit(term), rangemode: "tozero"}),
      margin: {l: 67, r: 19, t: 58, b: 65}}).then(graph => {
      let coverage = graph.parentElement.querySelector(".period-coverage");
      if (!coverage) {
        coverage = document.createElement("div");
        coverage.id = family.id + "-coverage";
        coverage.className = "period-coverage table-wrap";
        graph.after(coverage);
      }
      C.table(coverage.id, ["Período", ...runs.map(item => item.reference.dataset)], ids.map((key, i) =>
        [plotLabels[i], ...sets.map(set => {
          const period = set.find(item => item.id === key);
          return period ? BiguaTime.coverage(period) : "Indisponível";
        })]));
    });
  }

  function profiles(family, state, mean) {
    const {runs, selected, timeIndex, pressureIndex, levelUnit, modes, adjusted, periodMode} = state;
    const sets = mean ? periodSet(state) : [];
    const ids = chartElements(family, selected.map(() => 1));
    return Promise.all(selected.map((term, j) => {
      const traces = runs.flatMap((run, i) => {
        const entries = mean ? sets[i].filter(p => p.n && p.profiles[term]).map(p =>
          ({values: p.profiles[term], name: BiguaTime.periodName(p, periodMode), detail: BiguaTime.coverage(p)})) :
          [{values: run.profiles[term]?.values[timeIndex], name: "", detail: C.fullTime(run.time[timeIndex])}];
        return entries.filter(entry => entry.values).map((entry, k) => ({
          name: run.reference.dataset + (entry.name ? " · " + entry.name : ""),
          x: entry.values.map(value => adjusted(term, value)), y: run.levelsPa.map(p => p / 100),
          type: "scatter", mode: mean ? "lines+markers" : "lines",
          line: {color: colorsFor(term, modes), dash: state.order.indexOf(run) ? "dash" : "solid", width: term === modes.split ? 3 : 1.8},
          marker: {size: 4, symbol: ["circle", "diamond", "square", "triangle-up"][k % 4]},
          hovertemplate: "%{y} hPa<br>%{x:.5g} " + levelUnit(term) + "<br>" + entry.detail + "<extra>%{fullData.name}</extra>"
        }));
      });
      return C.plot(ids[j], traces, {height: mean ? 395 : 325, title: chartTitle(term),
        xaxis: C.axis({title: levelUnit(term), tickformat: ".2~s"}),
        yaxis: C.axis({title: "Pressão (hPa)", autorange: "reversed"}), margin: {l: 65, r: 19, t: 77, b: 55},
        shapes: [{type: "line", xref: "paper", x0: 0, x1: 1,
          y0: runs[0].levelsPa[pressureIndex] / 100, y1: runs[0].levelsPa[pressureIndex] / 100,
          line: {color: "#4f636e", dash: "dot", width: 1}}]});
    }));
  }

  return {setup, update, bands, rate, phaseName, phaseColor, narrow};
})();
