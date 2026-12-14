"use strict";

const sectionLinks = document.querySelector("#section-links");
if (sectionLinks) {
  const sections = document.querySelectorAll("main > section[id], .synoptic-explorer > section[id]");
  for (const section of sections) {
    const link = document.createElement("a");
    link.href = "#" + section.id;
    link.textContent = section.querySelector("h2").textContent;
    const item = document.createElement("li");
    item.hidden = section.hidden;
    item.append(link);
    sectionLinks.append(item);
  }
}

// File origins can have separate storage. The timestamp travels with report links.
window.BiguaNavigation = {
  timestamp: () => new URL(location.href).searchParams.get("utc"),
  update(timestamp) {
    const here = new URL(location.href);
    if (timestamp) here.searchParams.set("utc", timestamp);
    else here.searchParams.delete("utc");
    if (here.href !== location.href) history.replaceState(null, "", here.href);
    for (const link of document.querySelectorAll('a[href*=".html"]')) {
      const target = new URL(link.href);
      if (target.protocol !== here.protocol || target.host !== here.host) continue;
      if (timestamp) target.searchParams.set("utc", timestamp);
      else target.searchParams.delete("utc");
      link.href = target.href;
    }
  }
};
if (BiguaNavigation.timestamp()) BiguaNavigation.update(BiguaNavigation.timestamp());
