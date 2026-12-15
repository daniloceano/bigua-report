"use strict";

(async () => {
  const C = BiguaCharts;
  const F = BiguaFamilies;
  const P = BiguaPalettes;
  const T = BiguaTerms;
  const $ = id => document.getElementById(id);
  const set = (id, value) => { $(id).textContent = value; };
  const run = BIGUA_LEC[0];
  const aligned = BIGUA_COMPARISONS.filter(pair =>
    pair.scientific_comparison_enabled && pair.runs.includes(run.reference.id));
  const datasets = BIGUA_LEC.filter(item => item === run || aligned.some(pair => pair.runs.includes(item.reference.id)));
  const energy = ["Az", "Ae", "Kz", "Ke"];
  const families = [...document.querySelectorAll("[data-family]")];
  let timeIndex = 0, start = 0, end = run.time.length - 1, pressureIndex = 0;
  const unit = term => C.units[run.units[term]] || run.units[term];
  const profileUnit = term => C.units[run.profiles[term].units] || run.profiles[term].units;
  const rate = F.rate;
  const periodMode = () => $("period-mode").value;
  const displayed = () => datasets.filter(item => $("show-" + item.reference.dataset)?.checked ?? true);
  const getState = () => ({runs: displayed(), order: datasets, start, end, timeIndex, pressureIndex, periodMode: periodMode(),
    independent: $("independent-y").checked, seek: player.seekPoint});
  const timeline = () => ({
    link: {group: "utc", seek: player.seekPoint},
    xaxis: C.timeAxis(run.time, start, end),
    shapes: [C.verticalMark(run.time[timeIndex])],
    uirevision: start + "/" + end
  });

  function options(id, items, value) {
    $(id).replaceChildren(...items.map(([key, label]) => new Option(label, key)));
    if (value !== undefined) $(id).value = value;
  }

  function drawVorticity() {
    const independent = $("vorticity-scale").value === "independent";
    const unit = "10⁻⁴ s⁻¹";
    const axisTitle = "ζ850 (" + unit + ")";
    const axes = {ERA5: {axis: "y", color: "#265875"}, WRF: {axis: "y2", color: "#994927"}};
    const traces = [];
    const markers = [];
    for (const item of datasets) {
      const name = item.reference.dataset;
      const wrf = name === "WRF";
      const {axis, color} = axes[name] ?? {axis: "y", color: P.terms[name]};
      const yaxis = independent ? axis : "y";
      const values = item.intensity.values.map(value => value * 1e4);
      const label = independent ? name + (wrf ? " · eixo direito" : " · eixo esquerdo") : name;
      traces.push(C.trace(item.time, values, label, "tendency", unit, {
        yaxis, line: {color, width: 2, dash: wrf ? "dash" : "solid"}
      }));
      for (const phase of BiguaTime.own(item)?.byPhase || []) {
        markers.push({x: phase.indices.map(i => item.time[i]), y: phase.indices.map(i => values[i]),
          yaxis, name: name + " · " + F.phaseName(phase), type: "scatter", mode: "markers", showlegend: false,
          marker: {color: F.phaseColor(phase), symbol: P.phase[phase.type].symbol, size: 7},
          hovertemplate: "%{x|%d/%m %H:%M} UTC<br>%{y:.5g} " + unit + "<extra>%{fullData.name}</extra>"});
      }
    }
    set("vorticity-scale-note", independent
      ? "Escalas independentes · ERA5 à esquerda e WRF à direita. Compare a evolução temporal em cada eixo."
      : "Escala compartilhada · comparação absoluta entre ERA5 e WRF.");
    const layout = {...timeline(), height: 325, margin: {l: 68, r: independent ? 68 : 20, t: 64, b: 60},
      yaxis: C.axis({title: axisTitle, tickformat: "~f", nticks: 5,
        ...(independent ? {tickfont: {color: axes.ERA5.color}} : {})})};
    layout.yaxis2 = C.axis({title: axisTitle, tickformat: "~f", nticks: 5, visible: independent,
      tickfont: {color: axes.WRF.color}, overlaying: "y", side: "right", showgrid: false, zeroline: false});
    return C.plot("vorticity-plot", [...traces, ...markers], layout);
  }

  function drawPhaseInfo() {
    const active = datasets.flatMap(item => {
      const phase = BiguaTime.own(item);
      return phase ? [{item, phase}] : [];
    });
    set("phase-source", datasets.map(item => item.reference.dataset + ": " +
      (BiguaTime.own(item) ? "fases próprias classificadas" : "classificação própria pendente")).join(" · "));
    C.table("phase-table", ["Conjunto", "Fase", "Início UTC", "Fim UTC", "Horários do LEC"], active.flatMap(({item, phase}) =>
      phase.byPhase.map(p => [item.reference.dataset, F.phaseName(p), C.shortTime(p.start), C.shortTime(p.end), p.n + "/" + p.expected])));
    set("phase-gaps", active.map(({item, phase}) => item.reference.dataset +
      (phase.unclassified.length ? " · horários sem fase: " + phase.unclassified.map(C.fullTime).join(", ") :
        " · " + item.time.length + " horários classificados")).join(" · "));
    $("phase-images").replaceChildren(...active.map(({item, phase}) => {
      const figure = document.createElement("figure");
      const image = document.createElement("img");
      const caption = document.createElement("figcaption");
      image.className = "source-figure";
      image.src = phase.figure;
      image.alt = "Curvas original e filtrada · " + item.reference.dataset;
      caption.textContent = item.reference.dataset + (phase.reference.cyclophaser.selection ?
        " · configuração padrão do CycloPhaser (teste 01)" : " · exportação original da sessão manual");
      figure.append(image, caption);
      return figure;
    }));
    C.table("phase-params", ["Conjunto", "Grupo", "Parâmetro", "Valor"], active.flatMap(({item, phase}) =>
      Object.entries(phase.parameters).flatMap(([group, entries]) =>
        Object.entries(entries).map(([key, value]) => [item.reference.dataset, group, key, String(value)]))));
    T.math($("vorticity-equation"), String.raw`\zeta=\widehat{\mathbf k}\cdot(\nabla\times\mathbf v_h)\quad(p=850\,\mathrm{hPa})`);
    T.para($("vorticity-equation"), "Mínimo de vorticidade relativa a 850 hPa nos pontos da caixa móvel de cada grade, extraído das tabelas nativas do LECTK.");
  }

  function equation(key) {
    const budget = run.budgets[key];
    const terms = Object.entries(budget.terms).map(([term, factor], i) =>
      (factor < 0 ? "-" : (i ? "+" : "")) + latexName(term));
    return String.raw`\frac{\mathrm d` + latexName(key) + String.raw`}{\mathrm dt}=` + terms.join("") + "+" + latexName(budget.residual);
  }
  const latexName = (key) => key.slice(0, -1) + "_{" + key.at(-1) + "}";

  function diagnosticTrace(item, term, label, color, factor = 1, axis = "y") {
    const i = datasets.indexOf(item);
    return C.trace(item.time, item.series[term].map(value => factor * value),
      label + " · " + item.reference.dataset, color, unit(term), {
        yaxis: axis, line: {color: P.terms[color], width: 1.7, dash: i ? "dash" : "solid"}
      });
  }

  function drawBudget() {
    const key = $("budget").value;
    const b = run.budgets[key];
    const terms = [[rate(key), "d" + key + "/dt", "tendency", 1],
      ...Object.entries(b.terms).map(([term, factor]) => [term, (factor < 0 ? "−" : "+") + term, term, factor]),
      [b.residual, b.residual, "residual", 1]];
    $("budget-identity").replaceChildren();
    T.math($("budget-identity"), equation(key));
    T.para($("budget-identity"), "O residual é a diferença entre a tendência e as contribuições sinalizadas. Linhas contínuas representam ERA5 e tracejadas representam WRF.");
    return C.plot("budget-plot", displayed().flatMap(item =>
      terms.map(args => diagnosticTrace(item, ...args))), {...timeline(),
      yaxis: C.axis({title: "W m⁻²", rangemode: "tozero"}), margin: {l: 62, r: 20, t: 95, b: 62}});
  }

  function drawAux() {
    const term = $("aux-term").value;
    const box = $("aux-equations");
    T.describe(box, [term], run);
    T.math(box, String.raw`M(p)=\langle D_{EW}+D_{NS}\rangle+\partial_p\langle\omega\rangle`);
    T.math(box, String.raw`M_{\rm col}=\big(\int_{p_t}^{p_b}\langle D_{EW}+D_{NS}\rangle\,dp+\langle\omega\rangle_{p_b}-\langle\omega\rangle_{p_t}\big)/g`);
    T.para(box, "Dₑw e Dₙs são as contribuições horizontais da divergência calculadas pelas faces da caixa. M(p) em s⁻¹ e M em coluna em kg m⁻² s⁻¹. Zero é a referência da continuidade. O sinal indica o sentido da discrepância entre a divergência e o movimento vertical.");
    return C.plot("aux-plot", displayed().flatMap(item => [
      diagnosticTrace(item, term, term, term), diagnosticTrace(item, "M", "M", "M", 1, "y2")
    ]), {...timeline(), height: 390, margin: {l: 70, r: 20, t: 58, b: 62},
      yaxis: C.axis({title: term + " · " + unit(term), domain: [.56, 1]}),
      yaxis2: C.axis({title: "M · " + unit("M"), domain: [0, .42], tickformat: ".2~s"})});
  }

  function facts() {
    const mapping = item => Object.values(item.reference.source.namelist).filter(field => field.units)
      .map(field => field.variable + " · " + field.units).join(", ");
    const grid = item => [...new Set(item.boxes.map(box => box.ny + " × " + box.nx))].join(", ");
    set("run-line", datasets.map(item => item.reference.id).join(" · "));
    C.table("run-facts", ["Configuração", ...datasets.map(item => item.reference.dataset)], [
      ["Série UTC", ...datasets.map(item => C.fullTime(item.time[0]) + " a " + C.fullTime(item.time.at(-1)))],
      ["Trajetória", ...datasets.map(item => item.reference.track_source)],
      ["Pontos por caixa", ...datasets.map(grid)],
      ["Camada efetiva", ...datasets.map(item => item.levelsPa.length + " níveis · " + item.levelsPa[0] / 100 +
        " a " + item.levelsPa.at(-1) / 100 + " hPa")],
      ["Toolkit", ...datasets.map(item => item.reference.toolkit_version + " · móvel com resíduos")],
      ["Campos atmosféricos", ...datasets.map(mapping)]
    ]);
    C.table("verification", ["Verificação", ...datasets.map(item => item.reference.dataset)], [
      ["Horários e perfis", ...datasets.map(item => item.time.length + " horários · " + Object.keys(item.profiles).length + " perfis")],
      ["Fases próprias", ...datasets.map(item => BiguaTime.own(item) ? BiguaTime.own(item).labels.filter(Boolean).length +
        " horários classificados" : "Pendente")],
      ["Saídas não finitas", ...datasets.map(item => item.checks.nonfinite)],
      ["Verificação exploratória", ...datasets.map(item => item.checks.exploratory_crosscheck ? "Concordante" : "Pendente")]
    ]);
    const checks = [["integration", "Integração", unit], ["splits", "Subtermos por pressão", profileUnit],
      ["integrated_splits", "Subtermos integrados", unit],
      ["tendency", "Tendência", term => unit(rate(term))], ["residual", "Resíduo", unit]];
    C.table("verification-errors", ["Verificação", "Termo", "Unidade", ...datasets.map(item => item.reference.dataset + " · erro máx.")],
      checks.flatMap(([key, label, getUnit]) => Object.keys(run.checks[key]).map(term => [
        label, term, getUnit(term), ...datasets.map(item => item.checks[key][term]?.toExponential(3) ?? "—")
      ])));
  }

  function drawEquations() {
    $("cycle-equations").replaceChildren();
    energy.forEach((key) => T.math($("cycle-equations"), equation(key)));
    T.para($("cycle-equations"), "A e K são os reservatórios potencial disponível e cinético. Os índices z e e indicam as componentes zonal e eddy. C indica conversão, B fluxo de fronteira e R resíduo. Cada parcela da identidade tem unidade W m⁻².");
  }

  let queue = Promise.resolve();
  function handle(work) {
    return queue = queue.then(work).catch(error => {
      console.error(error);
      set("selection", "Falha ao atualizar a visualização.");
    });
  }

  function listen(id, callback, event = "change") {
    $(id).addEventListener(event, () => handle(callback));
  }

  function updateAuxOptions() {
    options("aux-term", run.budgets[$("budget").value].aux.filter(term => term in run.series).map(term => [term, term]));
  }

  const diagnostics = () => $("budget-details").open ? Promise.all([drawBudget(), drawAux()]) : Promise.resolve();
  const drawCycles = () => BiguaCycle.draw(displayed(), periodMode(), $("cycle-box").value === "rate");
  const drawFamilies = () => Promise.all(families.map(family => F.update(family, getState())));
  const drawLps = () => lps(displayed(), timeIndex);
  function updateAll() {
    set("selection", C.fullTime(run.time[timeIndex]) + " · " + (end - start + 1) + " horários na janela de visualização.");
    return Promise.all([drawTrack(timeIndex), drawVorticity(), diagnostics(), drawFamilies(), drawLps()]);
  }

  let pending;
  const player = BiguaTime.mount($("time-control"), index => {
    timeIndex = index;
    if (pending) return pending;
    pending = handle(() => { pending = null; return updateAll(); });
    return pending;
  });
  const drawTrack = BiguaTrack.mount($("track-pair"), datasets, player.seekPoint);
  const lps = BiguaLps.mount(datasets, player, name => $("show-" + name)?.click(), handle);
  timeIndex = player.setRun(datasets);
  const times = run.time.map((t, i) => [i, C.shortTime(t) + " UTC"]);
  options("start", times, start);
  options("end", times, end);
  options("pressure", run.levelsPa.map((p, i) => [i, p / 100 + " hPa"]), pressureIndex);
  options("budget", energy.map(term => [term, term]), "Kz");
  updateAuxOptions();
  families.forEach(family => F.setup(family, run, node => handle(() => F.update(node, getState()))));

  const ownMode = $("period-mode").querySelector('[value="own"]');
  if (datasets.every(BiguaTime.own)) {
    ownMode.disabled = false;
    ownMode.textContent = "Fases próprias de cada conjunto";
  }
  const controls = $("dataset-visibility");
  if (datasets.length > 1) {
    for (const item of datasets) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = true;
      input.id = "show-" + item.reference.dataset;
      label.append(input, " " + item.reference.dataset);
      controls.append(label);
      input.addEventListener("change", () => {
        if (!displayed().length) input.checked = true;
        handle(() => Promise.all([drawFamilies(), drawCycles(), diagnostics(), drawLps()]));
      });
    }
  }

  for (const id of ["start", "end"]) listen(id, () => {
    start = Number($("start").value);
    end = Number($("end").value);
    if (end < start) {
      if (id === "start") $("end").value = end = start;
      else $("start").value = start = end;
    }
    C.resetLink("utc");
    return updateAll();
  });
  listen("reset", () => {
    $("start").value = start = 0;
    $("end").value = end = run.time.length - 1;
    C.resetLink("utc");
    return updateAll();
  }, "click");
  listen("pressure", () => { pressureIndex = Number($("pressure").value); return drawFamilies(); });
  listen("independent-y", drawFamilies);
  listen("vorticity-scale", drawVorticity);
  listen("period-mode", () => Promise.all([drawFamilies(), drawCycles()]));
  listen("cycle-box", drawCycles);
  listen("lps-mode", drawLps);
  listen("lps-phases", drawLps);
  listen("budget-details", diagnostics, "toggle");
  listen("budget", () => { updateAuxOptions(); return diagnostics(); });
  listen("aux-term", drawAux);

  facts();
  $("vorticity-scale-controls").hidden = !["ERA5", "WRF"].every(name =>
    datasets.some(item => item.reference.dataset === name));
  drawPhaseInfo();
  drawEquations();
  await Promise.all([updateAll(), drawCycles()]);
  document.documentElement.dataset.reportReady = "true";
})().catch(error => {
  console.error(error);
  document.getElementById("selection").textContent = "Falha ao carregar os dados do relatório.";
});
