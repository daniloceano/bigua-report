"use strict";

window.BiguaTime = (() => {
  const {phase, phaseName} = BiguaPalettes;
  const unknown = {type: "unclassified", cycle: 1};
  const own = (run) => run.ownPhases ??
    (run.phases?.reference && run.phases.reference.dataset !== run.reference.dataset ? null : run.phases);
  const periods = (run, mode) => mode === "own" ? own(run)?.byPhase || [] :
    run.phases?.[mode === "reference" ? "byPhase" : "byDay"] || [];
  const periodName = (item, mode) => mode === "day" ? item.id.split("-").reverse().join("/") : phaseName(item);
  const coverage = (item) => item.n + "/" + item.expected + " · " +
    (item.n ? BiguaCharts.shortTime(item.first) + " a " + BiguaCharts.shortTime(item.last) + " UTC" : "sem observações");
  const phaseAt = (run, index) => {
    const classification = own(run);
    return classification?.byPhase.find((p) => p.id === classification.labels[index]) || unknown;
  };

  function background(run) {
    const count = run.time.length;
    const stops = [];
    for (let i = 0; i < count; i++) {
      const color = phase[phaseAt(run, i).type].color;
      const left = count === 1 ? 0 : 100 * Math.max(0, (i - .5) / (count - 1));
      const right = count === 1 ? 100 : 100 * Math.min(1, (i + .5) / (count - 1));
      stops.push(color + " " + left + "% " + right + "%");
    }
    return "linear-gradient(to right, " + stops.join(", ") + ")";
  }

  function mount(root, onChange) {
    root.classList.add("timeline");
    root.innerHTML = `
      <div class="timeline-heading">
        <output aria-live="polite"></output>
        <div class="timeline-controls">
          <button type="button" data-back aria-label="Horário anterior">‹</button>
          <button type="button" data-play aria-label="Reproduzir sequência" aria-pressed="false">Reproduzir</button>
          <button type="button" data-forward aria-label="Próximo horário">›</button>
          <label>Velocidade <select aria-label="Velocidade de reprodução">
            <option value="0.5">0,5×</option><option value="1" selected>1×</option><option value="2">2×</option>
          </select></label>
        </div>
      </div>
      <div class="timeline-comparison">
        <div class="timeline-names"></div>
        <div class="timeline-tracks">
          <div class="timeline-stripes" aria-hidden="true"></div>
          <div class="timeline-marker" aria-hidden="true"></div>
          <input class="timeline-range" type="range" min="0" step="1" aria-label="Horário da trajetória">
        </div>
      </div>
      <div class="timeline-extents" aria-hidden="true"><span></span><span></span></div>`;
    const range = root.querySelector("input");
    const output = root.querySelector("output");
    const previous = root.querySelector("[data-back]");
    const next = root.querySelector("[data-forward]");
    const play = root.querySelector("[data-play]");
    const speed = root.querySelector("select");
    const [first, last] = root.querySelectorAll(".timeline-extents span");
    let run, views, index, timer, playing, generation = 0;

    function render() {
      const current = phaseAt(views[0], index);
      range.value = index;
      root.style.setProperty("--cursor", index / Math.max(1, run.time.length - 1) * 100 + "%");
      const label = BiguaCharts.fullTime(run.time[index]) + " · " + views.map(item =>
        item.reference.dataset + ": " + (item.phases ? phaseName(phaseAt(item, index)) : "fases pendentes")).join(" · ");
      if (output.textContent !== label) output.textContent = label;
      output.style.setProperty("--phase", phase[current.type].color);
      range.setAttribute("aria-valuetext", label);
      previous.disabled = index === 0;
      next.disabled = index === run.time.length - 1;
      play.disabled = run.time.length < 2;
      play.textContent = playing ? "Pausar" : "Reproduzir";
      play.setAttribute("aria-label", playing ? "Pausar sequência" : "Reproduzir sequência");
      play.setAttribute("aria-pressed", String(Boolean(playing)));
    }

    function pause() {
      generation++;
      playing = false;
      clearTimeout(timer);
      render();
    }

    function select(value) {
      if (value === index) return Promise.resolve();
      index = value;
      render();
      BiguaNavigation.update(run.time[index]);
      return Promise.resolve(onChange(index));
    }

    function schedule(token) {
      if (!playing || token !== generation) return;
      if (index === run.time.length - 1) {
        pause();
        return;
      }
      timer = setTimeout(async () => {
        await select(index + 1);
        schedule(token);
      }, 850 / Number(speed.value));
    }

    function seek(value) {
      pause();
      return select(value);
    }

    range.addEventListener("input", () => seek(Number(range.value)));
    previous.addEventListener("click", () => seek(index - 1));
    next.addEventListener("click", () => seek(index + 1));
    play.addEventListener("click", async () => {
      if (playing) return pause();
      playing = true;
      const token = ++generation;
      render();
      if (index === run.time.length - 1) await select(0);
      schedule(token);
    });
    speed.addEventListener("change", () => {
      if (!playing) return;
      clearTimeout(timer);
      schedule(++generation);
    });
    window.addEventListener("pagehide", () => { if (run) pause(); });
    return {
      setRun(value, preferred = BiguaNavigation.timestamp()) {
        const datasets = Array.isArray(value) ? value : [value];
        run = datasets[0];
        views = datasets.map(item => ({...item, phases: own(item)}));
        root.querySelector(".timeline-names").replaceChildren(...views.map(item => {
          const label = document.createElement("span");
          label.textContent = item.reference.dataset;
          return label;
        }));
        root.querySelector(".timeline-stripes").replaceChildren(...views.map(item => {
          const stripe = document.createElement("span");
          stripe.dataset.dataset = item.reference.dataset;
          stripe.dataset.phaseStatus = item.phases ? "classified" : "pending";
          stripe.style.background = background(item);
          return stripe;
        }));
        index = Math.max(0, run.time.indexOf(preferred));
        pause();
        range.max = run.time.length - 1;
        first.textContent = BiguaCharts.shortTime(run.time[0]);
        last.textContent = BiguaCharts.shortTime(run.time.at(-1)) + " UTC";
        render();
        return index;
      },
      seek,
      seekPoint(point) {
        if (Number.isInteger(point?.customdata)) return seek(point.customdata);
        const x = point?.x;
        const utc = typeof x === "string" && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(x) ? x.replace(" ", "T") + "Z" : x;
        const time = typeof utc === "number" ? utc : Date.parse(utc);
        const match = run.time.findIndex(date => Date.parse(date) === time);
        if (match >= 0) return seek(match);
      }
    };
  }

  return {mount, own, periods, periodName, coverage, phaseAt};
})();
