// "O QUE MUDOU": no aprofundamento, explica na planilha por que a nota mudou.
// Só vale se a aba Vagas tiver a coluna "O que mudou".
//   - O modelo justifica as notas pelo texto do anúncio (ele NÃO recebe as notas antigas).
//   - O código compara antes e depois e escreve só o que mudou.
//   - Sem motivo no anúncio, a nota não muda: o nível fica como estava se a descrição não falar dele;
//     o salário só muda se o anúncio informar o valor ou se o nível mudar.

const COLUNA_DO_QUE_MUDOU = "O que mudou";

// ---- Funções puras (testáveis sem Google) ----

function temNota(valor) {
  return valor !== undefined && valor !== null && String(valor).trim() !== "";
}

// Aplica as regras acima sobre a resposta do modelo. item: { vaga: { antes }, valores }
function manterNotasSemMotivo(item) {
  const antes = item.vaga.antes || {};
  const v = Object.assign({}, item.valores);
  if (temNota(antes.escopo) && String(v.por_escopo || "").trim() === "") v.escopo = antes.escopo;
  const nivelMudou = temNota(antes.escopo) && Number(v.escopo) !== Number(antes.escopo);
  if (temNota(antes.salario) && v.salario_informado !== true && !nivelMudou) v.salario = antes.salario;
  return { vaga: item.vaga, valores: v };
}

function scoreEmTexto(score) {
  return typeof score === "number" ? score.toFixed(2).replace(".", ",") : "-";
}

// Diz qual teto da Config segurou o score, ou "".
function tetoAplicado(notas, score, tetos) {
  const casos = [
    { vale: Number(notas.escopo) <= 3, valor: tetos["nivel" + Number(notas.escopo)], nome: "teto de nível " + Number(notas.escopo) },
    { vale: Number(notas.fit) <= 2, valor: tetos.fitBaixo, nome: "teto de fit baixo" },
  ];
  return casos.filter(c => c.vale && typeof c.valor === "number" && score === c.valor).map(c => c.nome).join(" e ");
}

// O texto da célula. depois: as notas que serão gravadas. scoreDepois null = ainda não calculado (modo teste).
function textoDoQueMudou(antes, depois, scoreDepois, tetos) {
  const novoScore = scoreDepois === null ? "(calculado ao gravar)" : scoreEmTexto(scoreDepois);
  if (!antes || !temNota(antes.fit)) return "Primeira avaliação, pela descrição: " + novoScore;

  const teto = scoreDepois === null ? "" : tetoAplicado(depois, scoreDepois, tetos);
  const linhas = [scoreEmTexto(antes.score) + " → " + novoScore + (teto ? " (" + teto + ")" : "")];
  const motivoDe = (texto, reserva) => (String(texto || "").trim() ? textoSeguroParaPlanilha(texto) : reserva);
  [
    { chave: "fit", nome: "fit", motivo: () => motivoDe(depois.por_fit, "sem trecho específico no anúncio") },
    { chave: "escopo", nome: "nível", motivo: () => motivoDe(depois.por_escopo, "sem trecho específico no anúncio") },
    { chave: "salario", nome: "salário", motivo: () => (depois.salario_informado === true
      ? "salário informado: " + motivoDe(depois.por_salario, "ver anúncio")
      : "estimativa revista pelo nível; anúncio não informa") },
    { chave: "empresa", nome: "empresa", motivo: () => "revista pela descrição" },
  ].forEach(n => {
    if (temNota(antes[n.chave]) && Number(antes[n.chave]) !== Number(depois[n.chave])) {
      linhas.push(n.nome + " " + antes[n.chave] + "→" + depois[n.chave] + ": " + n.motivo());
    }
  });
  if (linhas.length === 1) linhas.push("nenhuma nota mudou");
  return linhas.join("\n");
}

// ---- Planilha ----

// Escreve o texto nas linhas já gravadas. itens: [{ vaga: { linha, antes }, valores }]
function gravarOQueMudou(aba, col, itens) {
  SpreadsheetApp.flush(); // garante que a fórmula do Score já recalculou com as notas novas
  const tetos = lerValoresDosTetos();
  comFiltroSuspenso(aba, () => {
    itens.forEach(item => {
      const score = aba.getRange(item.vaga.linha, col["Score"] + 1).getValue();
      aba.getRange(item.vaga.linha, col[COLUNA_DO_QUE_MUDOU] + 1)
        .setValue(textoDoQueMudou(item.vaga.antes, item.valores, score, tetos));
    });
  });
}
