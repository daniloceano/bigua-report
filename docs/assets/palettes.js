"use strict";

window.BiguaPalettes = (() => {
  const terms = {
    ERA5: "#215779", WRF: "#b35328", "MPAS-A": "#216853", "GFS-FNL": "#665194",
    Az: "#215779", Ae: "#1d776f", Kz: "#9d462e", Ke: "#694d89",
    Ca: "#36713c", Ce: "#146f86", Cz: "#ad5723", Ck: "#784690",
    Gz: "#527b29", Ge: "#12776f", BAz: "#666f76", BAe: "#666f76",
    BKz: "#666f76", BKe: "#666f76", "BΦZ": "#9c602b", "BΦE": "#9c602b",
    "C_overturning": "#765593", M: "#6b4c75",
    residual: "#a32647", tendency: "#1a1a1a"
  };
  // Phase markers use redundant shapes and distinct colour-vision-accessible hues.
  const phase = {
    incipient: {label: "Incipiente", color: "#0072b2", symbol: "circle"},
    intensification: {label: "Intensificação", color: "#b36b00", symbol: "diamond"},
    mature: {label: "Maturação", color: "#a23c79", symbol: "square"},
    decay: {label: "Decaimento", color: "#008263", symbol: "triangle-up"},
    unclassified: {label: "Sem fase", color: "#646b72", symbol: "x"}
  };
  const rgb = {...window.BIGUA_SCM, lajolla_r: [...window.BIGUA_SCM.lajolla].reverse()};
  const maps = Object.fromEntries(Object.entries(rgb).map(([name, table]) => [
    name, table.map(([r, g, b], i) => [i / (table.length - 1), "rgb(" +
      [r, g, b].map((value) => Math.round(255 * value)).join(",") + ")"])
  ]));
  const phaseName = (period) => phase[period.type].label + (period.cycle > 1 ? " " + period.cycle : "");
  const phaseColor = (period) => phase[period.type].color;
  const rgb8 = Object.fromEntries(Object.entries(rgb).map(([name, colors]) =>
    [name, colors.map(color => color.map(component => Math.round(255 * component)))]));
  const dry = [255, 255, 255], missing = [156, 166, 176];
  const rainColor = (value, limit, palette = "lajolla_r") => Number.isFinite(value) ?
    value === 0 ? dry : rgb8[palette][Math.min(255, Math.round(255 * Math.sqrt(value / limit)))] : missing;
  return {maps, rgb8, dry, missing, rainColor, phaseName, phaseColor, terms: {...terms, BAz: "#215779", BAe: "#1d776f", BKz: "#9d462e", BKe: "#694d89",
    "BΦE": "#275b7d"}, phase,
    parts: ["#0072b2", "#d55e00", "#009e73", "#a54584", "#997225"],
    sign: {positive: "#155680", negative: "#a84c14"},
    dashes: ["solid", "dash", "dot", "dashdot"]};
})();
