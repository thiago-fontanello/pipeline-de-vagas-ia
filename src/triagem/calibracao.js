// CALIBRAÇÃO DAS NOTAS.
// Reavalia uma amostra de vagas com o texto e os pesos da aba "Calibração" e mostra, no registro,
// como cada nota estava e como ficaria. NÃO escreve nada na planilha e não muda a triagem diária,
// que continua usando a aba "Perfil" e os pesos da Config.
// Quando o resultado agradar: copie os textos para "Perfil" e os pesos para a Config.

const ABA_EM_TESTE = "Calibração";

// ---- Funções puras (testáveis sem Google) ----

// Média ponderada das quatro notas, como a fórmula do Score.
function scoreComPesos(notas, pesos) {
  const total = pesos.salario + pesos.fit + pesos.escopo + pesos.empresa;
  return (notas.salario * pesos.salario + notas.fit * pesos.fit + notas.escopo * pesos.escopo +
    notas.empresa * pesos.empresa) / total;
}

// Acha na aba Vagas as vagas pedidas. Devolve { amostra, faltando }.
function selecionarAmostra(dados, col, ids) {
  const porId = {};
  dados.forEach(l => { porId[String(l[col["ID"]]).trim()] = l; });
  const amostra = [];
  const faltando = [];
  ids.forEach(id => {
    const l = porId[id];
    if (!l) { faltando.push(id); return; }
    const descricao = String(l[col["Job description"]]).trim().slice(0, LIMITE_DA_DESCRICAO);
    const vaga = { id: id, cargo: l[col["Cargo"]], empresa: l[col["Empresa"]], local: l[col["Local / modelo"]],
      faixa: col["Faixa divulgada"] !== undefined ? l[col["Faixa divulgada"]] : "" };
    if (descricao !== "") {
      vaga.descricao = descricao;
      vaga.notaEmpresa = l[col["Empresa (1–5)"]]; // como no aprofundamento: a nota de empresa é mantida
    }
    amostra.push({
      vaga: vaga,
      antes: {
        salario: l[col["Salário (1–5)"]], fit: l[col["Fit (1–5)"]], escopo: l[col["Escopo (1–5)"]],
        empresa: l[col["Empresa (1–5)"]], score: l[col["Score"]],
      },
    });
  });
  return { amostra: amostra, faltando: faltando };
}

function numero2(valor) {
  return typeof valor === "number" ? valor.toFixed(2) : "-";
}

// Duas linhas de registro por vaga.
function linhaDaComparacao(item, depois, score) {
  const nota = (nome, rotulo) => {
    const antes = item.antes[nome] === "" ? "-" : item.antes[nome];
    return rotulo + " " + antes + "→" + depois[nome];
  };
  return numero2(score) + " (antes " + numero2(item.antes.score) + ") | " + item.vaga.empresa + " | " + item.vaga.cargo +
    (item.vaga.descricao ? " [com descrição]" : " [só título]") + "\n      " +
    [nota("salario", "sal"), nota("fit", "fit"), nota("escopo", "nível"), nota("empresa", "emp")].join(" | ") +
    " | gap: " + depois.gap;
}

// ---- Leitura e execução ----

// Pesos (em pontos que somam 100) e IDs da amostra, na aba "Calibração".
function lerTesteDeCalibracao() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_EM_TESTE);
  if (!aba) throw new Error('Não achei a aba "' + ABA_EM_TESTE + '".');
  const linhas = aba.getDataRange().getValues();
  const valorDe = (campo) => {
    const linha = linhas.find(l => String(l[0]).trim() === campo);
    if (!linha) throw new Error('Não achei o campo "' + campo + '" na aba ' + ABA_EM_TESTE + '.');
    return linha[1];
  };
  const peso = (campo) => {
    const n = Number(valorDe(campo));
    if (!(n >= 0)) throw new Error('"' + campo + '" precisa ser um número.');
    return n;
  };
  const pesos = { salario: peso("Peso Salário"), fit: peso("Peso Fit"), escopo: peso("Peso Escopo"), empresa: peso("Peso Empresa") };
  const soma = pesos.salario + pesos.fit + pesos.escopo + pesos.empresa;
  if (Math.abs(soma - 100) > 0.001) throw new Error("Os pesos da aba " + ABA_EM_TESTE + " somam " + soma + "; precisam somar 100.");
  const ids = String(valorDe("IDs da amostra")).split(";").map(i => i.trim()).filter(i => i !== "");
  if (ids.length === 0) throw new Error('A lista "IDs da amostra" está vazia.');
  return { pesos: pesos, ids: ids };
}

// Chama o modelo de verdade (custa uma fração de centavo) e não escreve nada.
function testarCalibracao() {
  const cfgApi = lerConfigDaApi();
  verificarFreios(cfgApi);
  const perfil = lerPerfil(ABA_EM_TESTE);
  const teste = lerTesteDeCalibracao();
  const trilhas = lerTrilhasDaTriagem();
  const nomes = trilhas.map(t => t.nome);

  const { aba, col, totalColunas } = abrirVagas();
  const dados = aba.getRange(2, 1, aba.getLastRow() - 1, totalColunas).getValues();
  const { amostra, faltando } = selecionarAmostra(dados, col, teste.ids);
  const antesPorId = {};
  amostra.forEach(item => { antesPorId[item.vaga.id] = item; });
  Logger.log("[CALIBRAÇÃO] " + amostra.length + " vaga(s) na amostra | pesos: salário " + teste.pesos.salario + ", fit " +
    teste.pesos.fit + ", nível " + teste.pesos.escopo + ", empresa " + teste.pesos.empresa);
  if (faltando.length > 0) Logger.log("Não estão na aba Vagas: " + faltando.join(", "));

  const resultados = [];
  const falhas = [];
  let custo = 0;
  let parar = false;
  [false, true].forEach(comDescricao => {
    const vagas = amostra.map(i => i.vaga).filter(v => !!v.descricao === comDescricao);
    const porChamada = comDescricao ? Math.min(cfgApi.vagasPorChamada, VAGAS_POR_CHAMADA_COM_DESCRICAO) : cfgApi.vagasPorChamada;
    const sistema = montarSistemaDaTriagem(trilhas, comDescricao, perfil);
    dividirEmLotes(vagas, porChamada).forEach(lote => {
      if (parar) return;
      try {
        const r = chamarClaude(cfgApi, sistema, montarMensagemDoLote(lote), montarEsquemaDaTriagem(nomes));
        custo += r.custo;
        const v = validarLote(r.texto, lote, nomes);
        v.validos.forEach(x => resultados.push(manterNotaDaEmpresa(x)));
        v.falhas.forEach(f => falhas.push(f.vaga.cargo + ": " + f.motivo));
      } catch (erro) {
        falhas.push(String(erro.message).slice(0, 150));
        if (ehErroFatal(erro)) parar = true;
      }
    });
  });

  // do maior para o menor score novo: é a ordem em que você veria as vagas
  resultados
    .map(x => ({ x: x, score: scoreComPesos(x.valores, teste.pesos) }))
    .sort((a, b) => b.score - a.score)
    .forEach((r, i) => Logger.log((i + 1) + ". " + linhaDaComparacao(antesPorId[r.x.vaga.id], r.x.valores, r.score)));
  falhas.forEach(f => Logger.log("FALHA | " + f));
  Logger.log("Reavaliadas: " + resultados.length + " de " + amostra.length + ". Custo: US$ " + custo.toFixed(6) +
    ". Nada foi escrito na planilha.");
}
