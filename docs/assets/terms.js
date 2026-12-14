"use strict";

window.BiguaTerms = (() => {
  const T = String.raw;
  const I = T`\int_{p_t}^{p_b}`;
  const entries = {
    Az: [T`\langle(T^\dagger)^2\rangle/(2\sigma)`, "Energia potencial disponível do contraste térmico entre a média zonal e a média da caixa."],
    Ae: [T`\langle(T')^2\rangle/(2\sigma)`, "Energia potencial disponível dos desvios da média zonal na caixa."],
    Kz: [T`\langle[u]^2+[v]^2\rangle/(2g)`, "Energia cinética da circulação média zonal. A tabela nativa por nível omite 1/(2g)."],
    Ke: [T`\langle (u')^2+(v')^2\rangle/(2g)`, "Energia cinética dos desvios zonais, que incluem o sistema e seu ambiente. A tabela nativa por nível omite 1/(2g)."],
    Ca: [T`-(C_{a,1}+C_{a,2})`, "Redistribuição de energia potencial disponível pelos fluxos eddy meridional e vertical de calor."],
    Ce: [T`-\frac{R}{gp}\langle\omega'T'\rangle`, "Conversão baroclínica pela covariância entre a temperatura e o movimento vertical eddy."],
    Cz: [T`-\frac{R}{gp}\langle\omega^\dagger T^\dagger\rangle`, "Conversão entre os reservatórios zonais pela covariância dos desvios da média zonal em relação à caixa."],
    Ck: [T`\tfrac1g\sum_{i=1}^5 C_{k,i}`, "Conversão entre as energias cinéticas eddy e zonal por interação entre fluxos de momento e vento médio. A tabela nativa por nível omite 1/g."],
    Gz: [T`\langle Q^\dagger T^\dagger\rangle/(c_p\sigma)`, "Geração diabática da energia potencial disponível zonal. Q é diagnosticado pela equação termodinâmica."],
    Ge: [T`\langle Q'T'\rangle/(c_p\sigma)`, "Geração diabática da energia potencial disponível eddy. Q é diagnosticado pela equação termodinâmica."],
    C_overturning: [T`-\frac{R\langle T\rangle\langle\omega\rangle}{gp}`, "Trabalho de pressão do movimento vertical médio da caixa. Positivo na ascensão média (ω < 0). Fica fora das identidades de Az e Kz."],
    Ca_1: [T`\langle v'T'\partial_\phi T^\dagger\rangle/(a\sigma)`, "Fluxo meridional eddy de calor, antes do sinal da soma."],
    Ca_2: [T`\langle \omega'T'\partial_p T^\dagger\rangle/\sigma`, "Fluxo vertical eddy de calor, antes do sinal da soma."],
    Cz_1: [T`R/(pg)`, "Fator dependente da pressão."],
    Cz_2: [T`\langle\omega^\dagger T^\dagger\rangle`, "Covariância dos desvios das médias zonais em relação à média de área."],
    Ce_1: [T`R/(pg)`, "Fator dependente da pressão."],
    Ce_2: [T`\langle \omega'T'\rangle`, "Covariância da velocidade vertical e da temperatura eddy."],
    Ck_1: [T`\langle u'v'\,\cos\phi\,\partial_\phi([u]/\cos\phi)\rangle/a`, "A · Fluxo meridional de momento zonal e cisalhamento horizontal de [u], com correção esférica."],
    Ck_2: [T`\langle(v')^2\partial_\phi[v]\rangle/a`, "B · Variância de v′ e cisalhamento horizontal de [v]."],
    Ck_3: [T`\langle\tan\phi\,(u')^2[v]\rangle/a`, "C · Curvatura em coordenadas esféricas, com variância de u′ e vento meridional médio."],
    Ck_4: [T`\langle\omega'u'\partial_p[u]\rangle`, "D · Fluxo vertical de momento zonal e cisalhamento vertical de [u]."],
    Ck_5: [T`\langle\omega'v'\partial_p[v]\rangle`, "E · Fluxo vertical de momento meridional e cisalhamento vertical de [v]."]
  };
  const flux = {
    BAz: [T`(u(2T^\dagger T'+(T^\dagger)^2),\ 2T^\dagger[v'T']+[v](T^\dagger)^2,\ 2T^\dagger[\omega'T']+[\omega](T^\dagger)^2)/(2\sigma)`, "Transporte de energia potencial disponível zonal."],
    BAe: [T`(u(T')^2,\ [v(T')^2],\ \omega(T')^2)/(2\sigma)`, "Transporte de energia potencial disponível eddy."],
    BKz: [T`(uS_z,\ [vS_z],\ \omega S_z)/(2g)`, "Transporte de energia cinética zonal."],
    BKe: [T`(uS_e,\ [vS_e],\ \omega S_e)/(2g)`, "Transporte de energia cinética eddy."],
    "BΦZ": [T`([u]\Phi'+\Phi^\dagger u',\ [v]\Phi^\dagger,\ \omega^\dagger\Phi^\dagger)/g`, "Trabalho de pressão zonal na fronteira, independente do zero do geopotencial."],
    "BΦE": [T`(u'\Phi',\ [v'\Phi'],\ \omega'\Phi')/g`, "Trabalho de pressão eddy na fronteira."]
  };
  const transfers = {Ca: ["Az", "Ae"], Ce: ["Ae", "Ke"], Cz: ["Az", "Kz"], Ck: ["Ke", "Kz"]};
  const symbols = "⟨ ⟩ média de área ponderada por cos φ, [ ] média zonal, X′ = X − [X], X† = [X] − ⟨X⟩. T é temperatura, u e v são ventos zonal e meridional, ω = dp/dt, φ latitude, a raio terrestre, σ estabilidade estática, R constante do ar seco, cₚ calor específico e g gravidade. pₜ e pᵦ são os níveis do topo e da base, em Pa.";

  function math(parent, tex) {
    const node = document.createElement("div");
    node.className = "formula";
    katex.render(tex, node, {displayMode: true, throwOnError: true});
    parent.append(node);
  }
  function para(parent, value) {
    const node = document.createElement("p");
    node.textContent = value;
    parent.append(node);
  }
  function description(term) {
    return (entries[term] || flux[term] || [null, term])[1];
  }
  function interpretation(term) {
    if (transfers[term]) return "Positivo: " + transfers[term].join(" → ") + ". Negativo: transferência no sentido inverso.";
    if (term in flux) return term.startsWith("BΦ") ? "Positivo: trabalho que adiciona energia cinética. Negativo: trabalho que a reduz." : "Positivo: importação líquida. Negativo: exportação líquida.";
    if (term.startsWith("G")) return "Positivo: geração. Negativo: destruição de energia potencial disponível.";
    if (["Az", "Ae", "Kz", "Ke"].includes(term)) return "Reservatório não negativo.";
    return "";
  }

  function describe(parent, terms, run) {
    parent.replaceChildren();
    if (terms.some((term) => term in flux)) {
      math(parent, T`\mathcal B(F_\lambda,F_\phi,F_p)=
        c_1\int\!\!\int \Delta_{EW}F_\lambda\,d\phi\,dp
        +c_2\int\!\Delta_{NS}(\cos\phi F_\phi)\,dp
        -\Delta_{bt}\langle F_p\rangle`);
      math(parent, T`c_1=-[a\,\Delta\lambda\,\Delta\sin\phi]^{-1},\quad c_2=-[a\,\Delta\sin\phi]^{-1},
        \quad S_e=(u')^2+(v')^2,\quad S_z=u^2+v^2-S_e`);
      para(parent, "Os saltos são leste menos oeste, norte menos sul e base menos topo. Φ é o geopotencial. As triplas abaixo dão os fluxos usados nas três direções.");
    }
    for (const term of terms) {
      const entry = entries[term] || flux[term];
      const native = run.profiles[term];
      if (!entry) continue;
      const heading = document.createElement("strong");
      heading.textContent = term;
      parent.append(heading);
      if (term in flux) math(parent, T`\mathcal B\!\left[` + entry[0] + T`\;\right]`);
      else if (native.part_of) math(parent, entry[0]);
      else {
        math(parent, I + T`\!\left[` + entry[0] + T`\right]dp`);
      }
      const unit = BiguaCharts.units;
      const column = run.units[term] ? " Coluna em " + unit[run.units[term]] + "." : "";
      const profile = native ? " Tabela por pressão em " + unit[native.units] + "." : "";
      para(parent, entry[1] + column + profile + " " + interpretation(term));
    }
    para(parent, symbols);
    if (terms.some((term) => term === "Gz" || term === "Ge")) {
      math(parent, T`Q/c_p=\partial_t T+\mathbf v_h\cdot\nabla_p T - S_p\omega,\qquad S_p=RT/(c_pp)-\partial_p T`);
      para(parent, "Q é o aquecimento diabático residual, em J kg⁻¹ s⁻¹, estimado com o vento horizontal vₕ, gradiente isobárico e movimento vertical. Inclui erro de diagnóstico.");
    }
  }
  return {math, para, describe, description, interpretation, transfers};
})();
