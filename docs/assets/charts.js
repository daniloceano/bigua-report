"use strict";

window.BiguaCharts = (() => {
  const ink = "#1a1a1a";
  const grid = "#e4e8eb";
  const color = BiguaPalettes.terms;
  const units = {
    "J/m**2": "J m⁻²", "W/m**2": "W m⁻²", "kg/m**2/s": "kg m⁻² s⁻¹",
    "J/m**2/Pa": "J m⁻² Pa⁻¹", "W/m**2/Pa": "W m⁻² Pa⁻¹", "m**2/s**2": "m² s⁻²",
    "W/kg": "W kg⁻¹", "m/Pa/K": "m Pa⁻¹ K⁻¹", "K*Pa/s": "K Pa s⁻¹", "1/s": "s⁻¹"
  };
  const fmt = (n, digits = 5) => new Intl.NumberFormat("pt-BR", {
    maximumSignificantDigits: digits
  }).format(n);
  const shortTime = (t) => t.slice(8, 10) + "/" + t.slice(5, 7) + " " + t.slice(11, 16);
  const fullTime = (t) => t.slice(0, 10).split("-").reverse().join("/") + " " + t.slice(11, 16) + " UTC";
  const axis = (extra = {}) => ({
    showgrid: true, gridcolor: grid, linecolor: "#98a1a7", showline: true,
    ticks: "outside", tickcolor: "#98a1a7", automargin: true,
    zeroline: true, zerolinecolor: "#8d969c", zerolinewidth: 1, ...extra
  });
  const timeAxis = (time, start, end) => {
    const pad = start === end ? 3600000 : 0;
    return axis({ type: "date", range: [Date.parse(time[start]) - pad, Date.parse(time[end]) + pad],
      title: "UTC", tickformat: "%d/%m<br>%H:%M", hoverformat: "%d/%m %H:%M UTC", nticks: 6 });
  };
  const verticalMark = (x, xref = "x", yref = "paper") => ({
    type: "line", xref, yref, x0: x, x1: x, y0: 0, y1: 1, layer: "below",
    line: {color: "#6a7e8d", dash: "dot", width: 1}
  });
  const trace = (x, y, name, key, unit, extra = {}) => ({
    x, y, name, type: "scatter", mode: "lines+markers", line: {color: color[key], width: 1.7},
    marker: {size: 4},
    hovertemplate: "%{x|%d/%m %H:%M} UTC<br>" + name + " %{y:.5g} " + unit + "<extra></extra>",
    ...extra
  });

  const links = new Map();
  const revisions = new Map();

  function resetLink(group) {
    links.delete(group);
    revisions.set(group, (revisions.get(group) || 0) + 1);
  }

  function bindLink(element, options, state) {
    if (element.biguaLink) {
      element.removeListener("plotly_relayout", element.biguaLink.relayout);
      element.removeListener("plotly_click", element.biguaLink.click);
    }
    element.dataset.plotLink = options.group;
    const axes = options.axes || ["xaxis"];
    const relayout = async (event) => {
      if (state.updating) return;
      const changes = {};
      for (const key of axes) {
        const range = event[key + ".range"] ??
          (event[key + ".range[0]"] !== undefined ? [event[key + ".range[0]"], event[key + ".range[1]"]] : null);
        if (Array.isArray(range) && range.length === 2 && range.every(value => value != null)) {
          state.ranges[key] = range;
          changes[key + ".range"] = range;
        } else if (event[key + ".autorange"]) {
          delete state.ranges[key];
          changes[key + ".autorange"] = event[key + ".autorange"];
        }
      }
      if (!Object.keys(changes).length) return;
      state.updating = true;
      try {
        const panels = [...document.querySelectorAll("[data-plot-link]")].filter(peer =>
          peer.dataset.plotLink === options.group && peer._fullLayout);
        await Promise.all(panels.map(peer => {
          const patch = {...changes};
          for (const axis of axes) {
            if (patch[axis + ".autorange"] && peer.biguaLink?.base[axis]?.range) {
              delete patch[axis + ".autorange"];
              patch[axis + ".range"] = peer.biguaLink.base[axis].range;
            }
          }
          return peer === element && !axes.some(axis => changes[axis + ".autorange"])
            ? null : Plotly.relayout(peer, patch);
        }));
      } finally {
        state.updating = false;
      }
    };
    const click = ({points}) => { if (options.seek) options.seek(points[0]); };
    element.biguaLink = {relayout, click, base: options.base};
    element.on("plotly_relayout", relayout);
    element.on("plotly_click", click);
  }

  async function plot(id, traces, options) {
    const element = document.getElementById(id);
    const {link, ...layout} = options;
    const base = {};
    let state;
    if (link) {
      if (!links.has(link.group)) links.set(link.group, {ranges: {}});
      state = links.get(link.group);
      for (const key of link.axes || ["xaxis"]) {
        base[key] = layout[key];
        layout[key] = {...layout[key], uirevision: revisions.get(link.group) || 0};
        if (state.ranges[key]) layout[key] = {...layout[key], range: state.ranges[key], autorange: false};
      }
    } else if (element.biguaLink) {
      element.removeListener("plotly_relayout", element.biguaLink.relayout);
      element.removeListener("plotly_click", element.biguaLink.click);
      delete element.biguaLink;
      delete element.dataset.plotLink;
    }
    await Plotly.react(element, traces, {
      height: 320, font: {family: "Arial, Helvetica, sans-serif", color: ink, size: 12},
      paper_bgcolor: "#fff", plot_bgcolor: "#fff", margin: {l: 64, r: 20, b: 60, t: 32},
      separators: ",.", hovermode: "closest", legend: {orientation: "h", y: 1.05, yanchor: "bottom"},
      ...layout
    }, {
      responsive: true, displaylogo: false, showTips: false,
      modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d"],
      toImageButtonOptions: {format: "svg", filename: "bigua-" + id, scale: 1}
    });
    if (link) bindLink(element, {...link, base}, state);
    return element;
  }

  function table(id, headers, rows, numeric = []) {
    const element = document.getElementById(id);
    const table = document.createElement("table");
    const insert = (parent, values, head) => {
      const row = parent.insertRow();
      values.forEach((value, i) => {
        const th = head || i === 0;
        const cell = document.createElement(th ? "th" : "td");
        if (th) cell.scope = head ? "col" : "row";
        if (numeric.includes(i)) cell.className = "numeric";
        cell.textContent = value;
        row.append(cell);
      });
    };
    insert(table.createTHead(), headers, true);
    const body = table.createTBody();
    rows.forEach((row) => insert(body, row, false));
    element.replaceChildren(table);
  }
  return {color, units, fmt, shortTime, fullTime, axis, timeAxis, verticalMark, trace, plot, table, resetLink};
})();
