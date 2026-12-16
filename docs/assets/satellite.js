"use strict";

window.mountBiguaSatellite = ({makePanel, paint, overlays, drawContours, drawVectors,
  pressures, datasets, runTracks, track, zoomControls}) => {
  const section = document.getElementById("imagens-de-satelite");
  const satellite = window.BIGUA_SATELLITE;
  const $ = id => document.getElementById("sat-" + id);
  const product = $("product"), palette = $("palette"), pressure = $("level");
  const legend = $("scale"), status = $("time");
  const overlaysOn = name => $(name).checked;
  const images = new Map();
  let frame, selected, sequence = 0;
  const panels = datasets.map(data => makePanel($("grid"), "sat-map-" + data.dataset.toLowerCase(), data));
  pressure.replaceChildren(...pressures.map(level => new Option(level + " hPa", level)));
  zoomControls.push($("zoom"));
  $("zoom").replaceChildren(...[...zoomControls[0].options].map(option => option.cloneNode(true)));

  function imageFor(filename) {
    if (!images.has(filename)) {
      const image = new Image();
      image.src = "../data/satellite/" + filename;
      images.set(filename, image.decode().then(() => image).catch(error => {
        images.delete(filename);
        throw error;
      }));
      if (images.size > 8) images.delete(images.keys().next().value);
    }
    return images.get(filename);
  }

  function draw() {
    if (!frame) return;
    const {image, data, level, i, name, scene} = frame;
    const [west, east, south, north] = satellite.extent;
    const reference = Math.max(...datasets.map(dataset => dataset.scales[level].speed_max_ms)) / 2;
    panels.forEach((panel, k) => {
      const scale = panel.dataset.scales[level];
      paint(panel, (ctx, p) => {
        ctx.fillStyle = "#edf0f3";
        ctx.fillRect(p.left, p.top, p.mapWidth, p.mapHeight);
        ctx.strokeStyle = "#b2bdcd";
        ctx.lineWidth = .75;
        ctx.beginPath();
        for (let offset = -p.mapHeight; offset < p.mapWidth; offset += 7) {
          ctx.moveTo(p.left + offset, p.top + p.mapHeight);
          ctx.lineTo(p.left + offset + p.mapHeight, p.top);
        }
        ctx.stroke();
        if (image) {
          ctx.globalAlpha = Number($("image-opacity").value) / 100;
          ctx.drawImage(image, p.x(west), p.y(north), p.x(east) - p.x(west), p.y(south) - p.y(north));
        }
        ctx.globalAlpha = Number($("layer-opacity").value) / 100;
        if (overlaysOn("height") && data[k]) drawContours(ctx, p, data[k].lines, scale);
        if (overlaysOn("vectors") && data[k]) drawVectors(ctx, p, data[k].fields, reference, panel.dataset.grid);
        overlays(ctx, p, i, runTracks[k], overlaysOn, track);
      });
      panel.node.querySelector("h3").textContent = panel.dataset.dataset + " · " + level + " hPa";
      panel.node.querySelector("figcaption").textContent = [
        overlaysOn("height") ? "HGT a cada " + scale.contour_interval_m + " m" : "",
        overlaysOn("vectors") ? "Vetor de 15 px = " + BiguaCharts.fmt(reference) + " m s⁻¹" : ""
      ].filter(Boolean).join(" · ");
      if (!panel.projection) return;
      Object.assign(panel.node.dataset, {time: satellite.time[i], level, product: name, image: scene.image || "",
        start: scene.start || "", bounds: JSON.stringify([panel.projection.inverse(panel.projection.left,
          panel.projection.top), panel.projection.inverse(panel.projection.left + panel.projection.mapWidth,
          panel.projection.top + panel.projection.mapHeight)])});
    });
  }

  function showLegend(name) {
    const scale = satellite.legends[name];
    $("scalar").hidden = !scale;
    $("rgb").hidden = Boolean(scale);
    if (!scale) return;
    $("units").textContent = scale.units;
    legend.style.setProperty("--scale", "linear-gradient(to right," +
      scale.stops.map(([at, color]) => color + " " + at * 100 + "%").join(",") + ")");
    const [min, max] = scale.limits;
    legend.replaceChildren(...[0, .25, .5, .75, 1].map(part => {
      const tick = document.createElement("span");
      tick.textContent = BiguaCharts.fmt(min + part * (max - min));
      return tick;
    }));
  }

  async function refresh(i) {
    selected = i;
    const token = ++sequence;
    const level = pressure.value;
    const name = product.value === "ch13" ? palette.value : product.value;
    const scene = satellite.scenes[i][name];
    const stamp = BiguaCharts.fullTime(satellite.time[i]);
    const timeMessage = "Modelo · " + stamp;
    section.setAttribute("aria-busy", "true");
    $("palette-control").hidden = product.value !== "ch13";
    frame = null;
    panels.forEach(panel => {
      panel.canvas.getContext("2d").clearRect(0, 0, panel.canvas.width, panel.canvas.height);
      delete panel.node.dataset.time;
    });
    status.textContent = timeMessage + " · Carregando…";
    try {
      const [image, data] = await Promise.all([
        scene.image ? imageFor(scene.image) : null,
        overlaysOn("height") || overlaysOn("vectors") ?
          Promise.all(datasets.map(dataset => BiguaFrames.load(dataset, i, level))) : []
      ]);
      if (token !== sequence) return;
      frame = {image, data, i, level, name, scene};
      showLegend(name);
      draw();
      const reason = {
        night: "Visível indisponível por falta de iluminação solar.",
        unavailable: "Imagem indisponível na janela de ±7 min.",
        incompatible: "Varreduras incompatíveis entre os canais do RGB."
      };
      const acquisition = new Intl.DateTimeFormat("pt-BR", {
        timeZone: "UTC", dateStyle: "short", timeStyle: "medium"
      });
      const offset = scene.delta_s;
      status.textContent = timeMessage + (scene.image ? " · GOES-16 · " +
        acquisition.format(new Date(scene.start)) + " UTC · Δt " + (offset >= 0 ? "+" : "−") +
        BiguaCharts.fmt(Math.abs(offset)) + " s" : " · " + reason[scene.reason]);
    } catch (error) {
      if (token === sequence) status.textContent = timeMessage + " · Falha ao carregar as imagens ou os campos.";
      console.error(error);
    } finally {
      if (token === sequence) section.setAttribute("aria-busy", "false");
    }
  }

  function resetLevel() {
    const initial = ["ch08", "airmass"].includes(product.value) ? 250 : 850;
    pressure.value = String(pressures.reduce((best, p) =>
      Math.abs(p - initial) < Math.abs(best - initial) ? p : best));
  }

  resetLevel();
  product.addEventListener("change", () => { resetLevel(); refresh(selected); });
  [pressure, palette].forEach(control => control.addEventListener("change", () => refresh(selected)));
  for (const input of section.querySelectorAll("input")) {
    if (input.type === "range") input.addEventListener("input", draw);
    else input.addEventListener("change", () => {
      if (frame && (overlaysOn("height") || overlaysOn("vectors")) && !frame.data.length) refresh(selected);
      else draw();
    });
  }
  const resize = new ResizeObserver(draw);
  panels.forEach(panel => resize.observe(panel.node.querySelector(".synoptic-panel-head")));
  return {refresh, draw};
};
