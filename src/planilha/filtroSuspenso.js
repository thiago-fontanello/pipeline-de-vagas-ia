// O filtro de uma aba esconde linhas, e o Google pode ignorar parte do que o script grava em linhas
// escondidas. Em 27/11/2026 as vagas novas (Status ainda vazio, portanto escondidas) ficaram sem
// "Data captura", sem a fórmula do Score, sem "Última atualização" e com o ID virando número.
// Por isso toda escrita na aba Vagas passa por aqui: o filtro é retirado e, no fim, recriado.

// Roda "escrever" com o filtro da aba desligado e devolve o que ela devolver.
// O filtro volta com os mesmos critérios, mesmo que a escrita dê erro. Sem filtro, só escreve.
function comFiltroSuspenso(aba, escrever) {
  const filtro = aba.getFilter();
  if (!filtro) return escrever();

  const area = filtro.getRange();
  const linha = area.getRow();
  const coluna = area.getColumn();
  const linhas = area.getNumRows();
  const colunas = area.getNumColumns();
  const criterios = [];
  for (let c = coluna; c < coluna + colunas; c++) {
    const criterio = filtro.getColumnFilterCriteria(c);
    if (criterio) criterios.push({ coluna: c, criterio: criterio.copy().build() });
  }

  filtro.remove();
  try {
    const resultado = escrever();
    SpreadsheetApp.flush(); // garante que tudo foi gravado antes de o filtro voltar a esconder linhas
    return resultado;
  } finally {
    // o filtro cresce se entraram linhas depois do fim dele, sem passar do tamanho da aba
    const necessarias = Math.max(linhas, aba.getLastRow() - linha + 1);
    const novo = aba.getRange(linha, coluna, Math.min(necessarias, aba.getMaxRows() - linha + 1), colunas).createFilter();
    criterios.forEach(x => novo.setColumnFilterCriteria(x.coluna, x.criterio));
  }
}

// TESTE: reproduz o problema numa aba temporária (apagada no fim). Não toca nas suas abas.
// Grava duas linhas escondidas por um filtro, uma sem e outra com a proteção acima, e compara.
function testarGravacaoComFiltro() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const nome = "Teste do filtro";
  if (planilha.getSheetByName(nome)) planilha.deleteSheet(planilha.getSheetByName(nome));
  const aba = planilha.insertSheet(nome);
  try {
    aba.getRange(1, 1, 1, 4).setValues([["ID", "Data", "Fórmula", "Status"]]);
    const filtro = aba.getRange(1, 1, 6, 4).createFilter();
    filtro.setColumnFilterCriteria(4, SpreadsheetApp.newFilterCriteria().setHiddenValues([""]).build());
    SpreadsheetApp.flush();
    Logger.log("Antes de gravar, linha 2 escondida: " + aba.isRowHiddenByFilter(2) + " | linha 3: " + aba.isRowHiddenByFilter(3));

    const gravar = (linha) => {
      aba.getRange(linha, 1).setNumberFormat("@");
      aba.getRange(linha, 1, 1, 4).setValues([["4487027820", new Date(), "=1+1", "Nova"]]);
    };
    gravar(2);
    SpreadsheetApp.flush();
    comFiltroSuspenso(aba, () => gravar(3));
    SpreadsheetApp.flush();

    [[2, "SEM proteção"], [3, "COM proteção"]].forEach(([linha, rotulo]) => {
      const area = aba.getRange(linha, 1, 1, 4);
      const v = area.getValues()[0];
      const formula = area.getFormulas()[0][2];
      Logger.log(rotulo + " | ID como texto: " + (typeof v[0] === "string" && v[0] !== "") +
        " | data gravada: " + (v[1] !== "") + " | fórmula gravada: " + (formula !== "") + " | Status: " + v[3]);
    });
    Logger.log("Depois, o filtro continua ligado: " + (aba.getFilter() !== null));
  } finally {
    planilha.deleteSheet(aba);
  }
}
