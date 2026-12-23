// Tudo que lê ou escreve nas abas Vagas, Arquivo e Log.
// As colunas são achadas pelo NOME do cabeçalho (linha 1), não pela posição:
// se você mover ou inserir colunas na planilha, o código continua funcionando.

const COLUNAS_OBRIGATORIAS = [
  "ID", "Data captura", "Fonte", "Empresa", "Cargo", "Local / modelo", "Link",
  "Salário (1–5)", "Fit (1–5)", "Escopo (1–5)", "Empresa (1–5)", "Score", "Status", "Última atualização",
];

// Status das vagas que podem ir para a aba Arquivo.
// "Não passou": você participou do processo e foi recusado (Encerrada fica para a vaga que fechou).
const STATUS_PARA_ARQUIVAR = ["Descartada", "Encerrada", "Não passou"];

// Lê o cabeçalho (linha 1) de uma aba e devolve o mapa nome-da-coluna -> posição (começando em 0).
function lerCabecalho(aba) {
  const cabecalho = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
  const col = {};
  cabecalho.forEach((nome, i) => { col[nome] = i; });
  return { col: col, cabecalho: cabecalho };
}

// Abre a aba Vagas e devolve a aba, o mapa nome-da-coluna -> posição e a largura.
function abrirVagas() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Vagas");
  const { col, cabecalho } = lerCabecalho(aba);
  const faltam = COLUNAS_OBRIGATORIAS.filter(nome => !(nome in col));
  if (faltam.length > 0) {
    throw new Error("Faltam colunas na aba Vagas: " + faltam.join(", "));
  }
  return { aba: aba, col: col, totalColunas: cabecalho.length };
}

// Última linha que tem um ID preenchido (1 se só existir o cabeçalho).
function ultimaLinhaComId(aba, col) {
  const ids = aba.getRange(2, col["ID"] + 1, aba.getMaxRows() - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]).trim() !== "") return i + 2; // +2: o índice 0 é a linha 2
  }
  return 1;
}

// Lê os IDs e as chaves empresa+cargo de UMA aba.
function lerExistentesDe(aba) {
  const { col } = lerCabecalho(aba);
  const ids = new Set();
  const chaves = new Set();
  const ultima = ultimaLinhaComId(aba, col);
  if (ultima < 2) return { ids: ids, chaves: chaves };

  const dados = aba.getRange(2, 1, ultima - 1, aba.getLastColumn()).getValues();
  dados.forEach(linha => {
    const id = String(linha[col["ID"]]).trim();
    if (id) ids.add(id);
    const chave = chaveEmpresaCargo(linha[col["Empresa"]], linha[col["Cargo"]]);
    if (chave !== "|") chaves.add(chave);
  });
  return { ids: ids, chaves: chaves };
}

// A "memória" do robô: tudo que já está em Vagas OU em Arquivo. Vagas arquivadas não voltam.
function lerExistentesDeTodas() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const ids = new Set();
  const chaves = new Set();
  ["Vagas", "Arquivo"].forEach(nome => {
    const aba = planilha.getSheetByName(nome);
    if (!aba) return; // a aba Arquivo é opcional
    const lido = lerExistentesDe(aba);
    lido.ids.forEach(id => ids.add(id));
    lido.chaves.forEach(chave => chaves.add(chave));
  });
  return { ids: ids, chaves: chaves };
}

// 0 -> "A", 25 -> "Z", 26 -> "AA"
function letraDaColuna(indice) {
  let n = indice + 1;
  let letra = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    letra = String.fromCharCode(65 + resto) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
}

// Separador entre os argumentos de uma fórmula. Ao gravar com setValues, o Google lê a fórmula
// no idioma da planilha: numa planilha em português ela exige ";" (com "," dá erro de fórmula).
// Só os idiomas que usam vírgula como separador (inglês, japonês, chinês...) aceitam ",".
function separadorDeArgumentos() {
  const idioma = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetLocale(); // ex.: "pt_BR"
  return /^(en|ja|zh|ko|th|he|hi)/i.test(idioma) ? "," : ";";
}

// Fórmula do Score da linha "linha": média ponderada com os pesos da aba Config.
// Se a nota de Empresa estiver vazia, usa só as outras três e reescala os pesos.
// Com tetos na Config, o resultado é limitado: a coluna Escopo mede o NÍVEL da vaga (1 = diretor,
// 2 = liderança, 3 = sênior), e fit 1 ou 2 também limita. Célula de teto vazia = sem limite.
function formulaDoScore(linha, col, pesos, sep) {
  const celula = (nome) => letraDaColuna(col[nome]) + linha;
  const sal = celula("Salário (1–5)");
  const fit = celula("Fit (1–5)");
  const esc = celula("Escopo (1–5)");
  const emp = celula("Empresa (1–5)");
  const soma = sal + "*" + pesos.salario + "+" + fit + "*" + pesos.fit + "+" + esc + "*" + pesos.escopo +
               "+IF(" + emp + '=""' + sep + "0" + sep + emp + "*" + pesos.empresa + ")";
  const total = pesos.salario + "+" + pesos.fit + "+" + pesos.escopo +
                "+IF(" + emp + '=""' + sep + "0" + sep + pesos.empresa + ")";
  const media = "ROUND((" + soma + ")/(" + total + ")" + sep + "2)";
  const tetos = pesos.tetos || {};
  // 5 é o maior score possível, então "senão 5" quer dizer "sem limite"
  const limite = (condicao, celulaDoTeto) =>
    "IF(AND(" + condicao + sep + "ISNUMBER(" + celulaDoTeto + "))" + sep + celulaDoTeto + sep + "5)";
  const limites = [];
  if (tetos.nivel1) limites.push(limite(esc + "=1", tetos.nivel1));
  if (tetos.nivel2) limites.push(limite(esc + "=2", tetos.nivel2));
  if (tetos.nivel3) limites.push(limite(esc + "=3", tetos.nivel3));
  if (tetos.fitBaixo) limites.push(limite(fit + "<=2", tetos.fitBaixo));
  const resultado = limites.length === 0 ? media : "MIN(" + [media].concat(limites).join(sep) + ")";
  return "=IF(COUNT(" + sal + sep + fit + sep + esc + ')<3' + sep + '""' + sep + resultado + ")";
}

// Meia-noite do dia da data recebida (a planilha só mostra o dia).
function diaDe(data) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate());
}

// Escreve as vagas novas no fim da tabela, de uma vez só (uma chamada, não uma por linha).
// novas: [{ vaga, data }]
function gravarVagas(aba, col, totalColunas, novas, pesos) {
  const primeira = ultimaLinhaComId(aba, col) + 1;
  const ultimaNecessaria = primeira + novas.length - 1;
  if (ultimaNecessaria > aba.getMaxRows()) {
    aba.insertRowsAfter(aba.getMaxRows(), ultimaNecessaria - aba.getMaxRows());
  }

  const hoje = diaDe(new Date());
  const sep = separadorDeArgumentos();
  const matriz = novas.map((item, i) => {
    const v = item.vaga;
    const linha = new Array(totalColunas).fill("");
    linha[col["ID"]] = v.id;
    linha[col["Data captura"]] = diaDe(item.data);
    linha[col["Fonte"]] = "Alerta LinkedIn";
    linha[col["Empresa"]] = v.empresa;
    linha[col["Cargo"]] = v.cargo;
    linha[col["Local / modelo"]] = v.local;
    if ("Faixa divulgada" in col) linha[col["Faixa divulgada"]] = v.faixa || "";
    linha[col["Link"]] = v.link;
    linha[col["Score"]] = formulaDoScore(primeira + i, col, pesos, sep);
    linha[col["Status"]] = "Nova";
    linha[col["Última atualização"]] = hoje;
    return linha;
  });

  // As linhas novas ainda têm o Status vazio, e o filtro pode estar escondendo justamente elas.
  comFiltroSuspenso(aba, () => {
    // Coluna do ID como texto puro, para o Sheets não transformar "4459685812" em número.
    aba.getRange(primeira, col["ID"] + 1, novas.length, 1).setNumberFormat("@");
    aba.getRange(primeira, 1, novas.length, totalColunas).setValues(matriz);
  });
  conferirVagasGravadas(aba, col, totalColunas, primeira, novas.length);
  return primeira;
}

// Relê as linhas novas. Se faltar data ou a fórmula do Score, falha em voz alta (o erro vai para o Log
// e o Google avisa), em vez de deixar vagas fora do ranking sem ninguém perceber.
function conferirVagasGravadas(aba, col, totalColunas, primeira, quantidade) {
  const area = aba.getRange(primeira, 1, quantidade, totalColunas);
  const valores = area.getValues();
  const formulas = area.getFormulas();
  const vazio = (v) => String(v) === "";
  const ruins = [];
  valores.forEach((l, i) => {
    if (vazio(l[col["Data captura"]]) || vazio(l[col["Última atualização"]]) || vazio(formulas[i][col["Score"]])) {
      ruins.push(primeira + i);
    }
  });
  if (ruins.length > 0) {
    throw new Error("Vagas gravadas sem data ou sem a fórmula do Score nas linhas " + ruins.join(", ") + " da aba Vagas.");
  }
}

// Escolhe, entre as linhas de dados, as vagas que ainda precisam de triagem:
// Status "Nova" e nenhuma das três notas (Salário, Fit, Escopo) preenchida.
// "dados" são as linhas sem o cabeçalho; a primeira é a linha 2 da planilha.
function selecionarParaTriagem(dados, col, limite) {
  const vazio = (v) => String(v).trim() === "";
  const escolhidas = [];
  for (let i = 0; i < dados.length && escolhidas.length < limite; i++) {
    const l = dados[i];
    const semNotas = vazio(l[col["Salário (1–5)"]]) && vazio(l[col["Fit (1–5)"]]) && vazio(l[col["Escopo (1–5)"]]);
    // vagas que falharam na triagem duas vezes ficam de fora; para tentar de novo, apague o texto do Motivo
    const jaFalhou = col["Motivo"] !== undefined && String(l[col["Motivo"]]).indexOf(PREFIXO_TRIAGEM_FALHOU) === 0;
    if (String(l[col["Status"]]).trim() === "Nova" && semNotas && !jaFalhou && !vazio(l[col["ID"]])) {
      escolhidas.push({
        linha: i + 2,
        id: String(l[col["ID"]]).trim(),
        cargo: l[col["Cargo"]],
        empresa: l[col["Empresa"]],
        local: l[col["Local / modelo"]],
        faixa: col["Faixa divulgada"] !== undefined ? l[col["Faixa divulgada"]] : "",
      });
    }
  }
  return escolhidas;
}

// Lê a aba Vagas e devolve até "limite" vagas que ainda precisam de triagem. Só leitura.
function lerVagasParaTriagem(limite) {
  const { aba, col, totalColunas } = abrirVagas();
  const ultima = ultimaLinhaComId(aba, col);
  if (ultima < 2) return [];
  const dados = aba.getRange(2, 1, ultima - 1, totalColunas).getValues();
  return selecionarParaTriagem(dados, col, limite);
}

// ---- Aprofundar triagem: vagas em que você colou a descrição ----

// Só estas vagas podem ser reavaliadas (as Aplicadas e encerradas nunca são sobrescritas).
const STATUS_QUE_PODEM_APROFUNDAR = ["Nova", "Seguir"];

// Escolhe as vagas com texto em "Job description", Status Nova ou Seguir, e que ainda não foram
// reavaliadas ("Base da nota" diferente de Descrição). Para reavaliar de novo, apague essa célula.
// A descrição é cortada em LIMITE_DA_DESCRICAO caracteres, para o custo não fugir.
function selecionarParaAprofundar(dados, col, limite) {
  const texto = (v) => String(v).trim();
  const escolhidas = [];
  for (let i = 0; i < dados.length && escolhidas.length < limite; i++) {
    const l = dados[i];
    const descricao = texto(l[col["Job description"]]);
    if (descricao === "" || STATUS_QUE_PODEM_APROFUNDAR.indexOf(texto(l[col["Status"]])) === -1) continue;
    const base = texto(l[col["Base da nota"]]);
    if (base === BASE_DESCRICAO || base === BASE_DESCRICAO_FALHOU) continue;
    escolhidas.push({
      linha: i + 2,
      id: texto(l[col["ID"]]) || "linha-" + (i + 2), // vaga digitada à mão sem ID
      cargo: l[col["Cargo"]],
      empresa: l[col["Empresa"]],
      local: l[col["Local / modelo"]],
      faixa: col["Faixa divulgada"] !== undefined ? l[col["Faixa divulgada"]] : "",
      descricao: descricao.slice(0, LIMITE_DA_DESCRICAO),
      notaEmpresa: l[col["Empresa (1–5)"]], // não vai ao modelo: serve para manter a nota na gravação
      antes: { // também não vai ao modelo: serve para comparar e explicar o que mudou
        salario: l[col["Salário (1–5)"]], fit: l[col["Fit (1–5)"]], escopo: l[col["Escopo (1–5)"]],
        empresa: l[col["Empresa (1–5)"]], score: l[col["Score"]],
      },
    });
  }
  return escolhidas;
}

// Lê a aba Vagas inteira (uma linha pode ter só descrição, sem ID) e escolhe as que dá para aprofundar.
function lerVagasParaAprofundar(limite) {
  const { aba, col, totalColunas } = abrirVagas();
  const faltam = ["Job description", "Base da nota"].filter(nome => !(nome in col));
  if (faltam.length > 0) throw new Error("Faltam colunas na aba Vagas: " + faltam.join(", "));
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  const dados = aba.getRange(2, 1, ultima - 1, totalColunas).getValues();
  return selecionarParaAprofundar(dados, col, limite);
}

// Se a planilha for ordenada ou ganhar linhas enquanto o modelo responde, o número da linha muda.
// Antes de escrever, procura de novo cada vaga pelo ID. Devolve { encontrados, sumidos }.
function localizarPeloId(aba, col, itens) {
  const ultima = ultimaLinhaComId(aba, col);
  const ids = ultima < 2 ? [] : aba.getRange(2, col["ID"] + 1, ultima - 1, 1).getValues();
  const linhaDoId = {};
  ids.forEach((l, i) => { const id = String(l[0]).trim(); if (id) linhaDoId[id] = i + 2; });
  const encontrados = [];
  const sumidos = [];
  itens.forEach(item => {
    const id = item.vaga.id;
    if (id.indexOf("linha-") === 0) { encontrados.push(item); return; } // sem ID: mantém a linha lida
    if (!(id in linhaDoId)) { sumidos.push(item); return; }
    encontrados.push(Object.assign({}, item, { vaga: Object.assign({}, item.vaga, { linha: linhaDoId[id] }) }));
  });
  return { encontrados: encontrados, sumidos: sumidos };
}

// Marca as vagas cuja reavaliação falhou duas vezes, sem mexer nas notas que já existiam.
function marcarAprofundamentoFalhou(aba, col, linhas) {
  comFiltroSuspenso(aba, () => {
    linhas.forEach(linha => { aba.getRange(linha, col["Base da nota"] + 1).setValue(BASE_DESCRICAO_FALHOU); });
  });
}

// Colunas que a triagem preenche. O Score fica de fora: é fórmula e se calcula sozinho.
const COLUNAS_DA_TRIAGEM = ["Trilha", "Salário (1–5)", "Fit (1–5)", "Escopo (1–5)", "Empresa (1–5)", "Base da nota", "Motivo", "Gap / risco", "Última atualização"];

// Escreve o resultado da triagem. itens: [{ linha, valores: { "nome da coluna": valor } }].
// Junta linhas vizinhas em blocos e colunas vizinhas em faixas, para fazer poucas escritas
// e sem encostar nas colunas do meio (como o Score, que é fórmula).
function gravarTriagem(aba, col, itens) {
  const faltam = COLUNAS_DA_TRIAGEM.filter(nome => !(nome in col));
  if (faltam.length > 0) throw new Error("Faltam colunas na aba Vagas: " + faltam.join(", "));

  const linhas = itens.map(i => i.linha).sort((a, b) => a - b);
  const valoresPorLinha = {};
  itens.forEach(i => { valoresPorLinha[i.linha] = i.valores; });

  // faixas de colunas vizinhas, em ordem: [{ inicio, nomes: [...] }]
  const nomePorIndice = {};
  COLUNAS_DA_TRIAGEM.forEach(nome => { nomePorIndice[col[nome]] = nome; });
  const indices = Object.keys(nomePorIndice).map(Number).sort((a, b) => a - b);
  const faixas = [];
  indices.forEach(ix => {
    const ultima = faixas[faixas.length - 1];
    if (ultima && ix === ultima.inicio + ultima.nomes.length) ultima.nomes.push(nomePorIndice[ix]);
    else faixas.push({ inicio: ix, nomes: [nomePorIndice[ix]] });
  });

  comFiltroSuspenso(aba, () => {
    agruparEmBlocos(linhas).forEach(bloco => {
      faixas.forEach(faixa => {
        const matriz = [];
        for (let k = 0; k < bloco.quantidade; k++) {
          const valores = valoresPorLinha[bloco.inicio + k];
          matriz.push(faixa.nomes.map(nome => valores[nome]));
        }
        aba.getRange(bloco.inicio, faixa.inicio + 1, bloco.quantidade, faixa.nomes.length).setValues(matriz);
      });
    });
  });
}

// Marca no Motivo as vagas que falharam na triagem; elas saem da fila até você apagar essa marca.
// itens: [{ linha, motivo }]
function marcarTriagemFalhou(aba, col, itens) {
  if (!("Motivo" in col)) throw new Error("Falta a coluna Motivo na aba Vagas.");
  comFiltroSuspenso(aba, () => {
    itens.forEach(i => {
      aba.getRange(i.linha, col["Motivo"] + 1).setValue(PREFIXO_TRIAGEM_FALHOU + ": " + String(i.motivo).slice(0, 100));
    });
  });
}

// Acrescenta UMA linha no fim da aba Log. "registro" é um objeto { "nome da coluna": valor }.
// Colunas do Log que não aparecem no registro ficam vazias.
function registrarLog(registro) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Log");
  const { cabecalho } = lerCabecalho(aba);
  const faltam = Object.keys(registro).filter(nome => cabecalho.indexOf(nome) === -1);
  if (faltam.length > 0) {
    throw new Error("Faltam colunas na aba Log: " + faltam.join(", "));
  }
  aba.appendRow(cabecalho.map(nome => (nome in registro ? registro[nome] : "")));
}

// Põe o marcador do Gmail (ex.: "Vagas/Processado") nas conversas já lidas e gravadas.
// Cria o marcador se ele ainda não existir. Só adiciona o marcador: não marca como lida,
// não arquiva e não apaga nada.
function marcarComoProcessadas(conversas, nomeDoMarcador) {
  const etiqueta = GmailApp.getUserLabelByName(nomeDoMarcador) || GmailApp.createLabel(nomeDoMarcador);
  conversas.forEach(conversa => conversa.addLabel(etiqueta));
}

// Move para a aba Arquivo as vagas com Status Descartada, Encerrada ou Não passou.
// O Arquivo guarda tudo (todas as colunas) e continua sendo consultado contra duplicadas,
// então uma vaga arquivada não volta a aparecer como "Nova".
// Copia primeiro, confere que tudo chegou e só então apaga da aba Vagas.
// dryRun = true só mostra no log o que seria movido.
function moverParaArquivo(dryRun) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const { aba, col, totalColunas } = abrirVagas();
  const arquivo = planilha.getSheetByName("Arquivo");
  if (!arquivo) throw new Error('Não achei a aba "Arquivo".');

  const cabecalhoVagas = aba.getRange(1, 1, 1, totalColunas).getValues()[0].join("|");
  const cabecalhoArquivo = arquivo.getRange(1, 1, 1, totalColunas).getValues()[0].join("|");
  if (cabecalhoVagas !== cabecalhoArquivo) {
    throw new Error("O cabeçalho da aba Arquivo é diferente do da aba Vagas. Nada foi movido.");
  }

  const ultima = ultimaLinhaComId(aba, col);
  const dados = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, totalColunas).getValues();
  const linhas = linhasParaArquivar(dados, col["Status"], STATUS_PARA_ARQUIVAR, 2);

  Logger.log((dryRun ? "[MODO TESTE] " : "") + "Vagas com Status " + STATUS_PARA_ARQUIVAR.join(" ou ") + ": " + linhas.length);
  linhas.forEach(n => {
    const l = dados[n - 2];
    Logger.log("  linha " + n + " | " + l[col["Status"]] + " | " + l[col["Empresa"]] + " | " + l[col["Cargo"]]);
  });
  if (dryRun || linhas.length === 0) {
    Logger.log(dryRun ? "Modo teste: nada foi movido." : "Nada para arquivar.");
    return linhas.length;
  }

  const blocos = agruparEmBlocos(linhas);
  const primeiraDestino = ultimaLinhaComId(arquivo, col) + 1;
  const ultimaNecessaria = primeiraDestino + linhas.length - 1;
  if (ultimaNecessaria > arquivo.getMaxRows()) {
    arquivo.insertRowsAfter(arquivo.getMaxRows(), ultimaNecessaria - arquivo.getMaxRows());
  }

  // As linhas a mover costumam estar escondidas pelo filtro, então ele sai enquanto isso.
  comFiltroSuspenso(aba, () => {
    // 1) copia para o Arquivo (valores, fórmulas, formatos e listas suspensas)
    let destino = primeiraDestino;
    blocos.forEach(b => {
      aba.getRange(b.inicio, 1, b.quantidade, totalColunas).copyTo(arquivo.getRange(destino, 1));
      destino += b.quantidade;
    });
    SpreadsheetApp.flush();

    // 2) confere que os mesmos IDs, na mesma ordem, chegaram ao Arquivo
    const idsOrigem = linhas.map(n => String(dados[n - 2][col["ID"]]).trim());
    const idsDestino = arquivo.getRange(primeiraDestino, col["ID"] + 1, linhas.length, 1)
      .getValues().map(l => String(l[0]).trim());
    if (JSON.stringify(idsOrigem) !== JSON.stringify(idsDestino)) {
      throw new Error("A cópia para o Arquivo não conferiu. Nada foi apagado da aba Vagas.");
    }

    // 3) só agora apaga da aba Vagas, de baixo para cima para as linhas não se deslocarem
    blocos.slice().reverse().forEach(b => aba.deleteRows(b.inicio, b.quantidade));
  });
  Logger.log("Movidas " + linhas.length + " linhas para a aba Arquivo (a partir da linha " + primeiraDestino + ").");
  return linhas.length;
}
