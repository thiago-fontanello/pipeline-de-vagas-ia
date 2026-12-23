// MONTAGEM DE UMA PLANILHA NOVA.
// configurarPlanilha() cria, numa planilha vazia, todas as abas que o pipeline usa, com colunas,
// listas, filtros, cores e valores iniciais neutros. É assim que nasce a planilha modelo.
// Ela se recusa a rodar se alguma dessas abas já existir: nunca sobrescreve uma planilha em uso.

const FUSO_DO_MODELO = "America/Sao_Paulo";
const COR_DO_CABECALHO = "#1f3a5f";
const COR_EDITAVEL = "#0000ff";   // texto azul = você pode editar

const CABECALHO_DE_VAGAS = ["ID", "Data captura", "Fonte", "Empresa", "Cargo", "Local / modelo", "Faixa divulgada", "Link",
  "Job description", "Trilha", "Salário (1–5)", "Fit (1–5)", "Escopo (1–5)", "Empresa (1–5)", "Score", "Base da nota",
  "Motivo", "Gap / risco", "Case-âncora", "Status", "Data aplicação", "Próxima ação", "Data da próxima ação", "Contato",
  "Link CV usado", "Link dossiê", "Minha decisão", "Última atualização"];
const LARGURAS_DE_VAGAS = [110, 100, 90, 150, 280, 150, 200, 220, 240, 170, 80, 80, 80, 80, 70, 105, 300, 300, 240, 110,
  105, 320, 125, 140, 200, 200, 120, 125];
const LISTA_DE_STATUS = ["Nova", "Seguir", "Descartada", "Aplicada", "Em processo", "Oferta", "Encerrada", "Não passou"];

const CABECALHO_DO_LOG = ["Data e hora", "E-mails lidos", "Vagas extraídas", "Duplicadas", "Cortadas por filtro", "Gravadas",
  "Enviadas ao modelo", "Tokens de entrada", "Tokens de saída", "Erros", "Incompletas", "Locais cortados", "Triadas",
  "Custo (US$)", "Custo por vaga (US$)", "Etapa"];

// Linhas do topo da aba Config. O código acha os valores pelo texto da coluna A.
const CONFIG_INICIAL = [
  ["Configuração do pipeline", "", ""],
  ["", "", ""],
  ["Pesos do score", "Peso", "Nota"],
  ["Salário", 0.35, "Quanto cada nota pesa no Score."],
  ["Fit", 0.3, ""],
  ["Escopo", 0.2, ""],
  ["Empresa", 0.15, ""],
  ["Soma dos pesos", "", "Tem de dar 100%."],
  ["", "", ""],
  ["Pipeline", "Valor", "Nota"],
  ["Remetente dos alertas", "jobalerts-noreply@linkedin.com", "De onde chegam os alertas de vaga do LinkedIn."],
  ["Marcador do Gmail", "Vagas/Processado", "Aplicado a cada e-mail de alerta depois de lido."],
  ["Dias de e-mail a buscar", 30, "Janela da busca de alertas no Gmail."],
  ["Modelo da API", "claude-haiku-5-5", "A chave da API fica em Propriedades do script, nunca nesta planilha."],
  ["Triagem ligada", "Sim", "Interruptor geral. Mude para Não para parar na hora qualquer gasto com o modelo."],
  ["Preço de entrada (US$ por milhão de tokens)", 0.1, "Confira em platform.claude.com se mudar de modelo ou o preço mudar."],
  ["Preço de saída (US$ por milhão de tokens)", 0.5, "Idem."],
  ["Teto de gasto por dia (US$)", 0.5, "O código para antes de cada chamada se o gasto do dia já passou deste valor."],
  ["Teto de vagas por execução", 40, "Máximo de vagas enviadas ao modelo em cada execução."],
  ["Teto de chamadas por execução", 6, "Máximo de chamadas à API em cada execução."],
  ["Vagas por chamada", 10, "Quantas vagas vão juntas em cada chamada."],
  ["Máximo de tokens de saída por chamada", 2000, "Limite duro enviado à API."],
  ["Nomes a remover dos e-mails", "", "PREENCHA: seu nome e sobrenomes, separados por ; (saem do texto antes de um e-mail ir ao modelo)."],
  ["Dias sem resposta para avisar", 10, "Aplicação sem e-mail há este número de dias ganha um AGIR em Próxima ação."],
  ["", "", ""],
];

// Listas do pé da aba Config (cada coluna é uma lista independente).
const CABECALHO_DAS_LISTAS = ["Palavras proibidas no título", "Locais aceitos", "Nota", "Trilhas da triagem",
  "Quando usar (vai para o modelo)", "Empresa (como está na Vagas)", "Outros nomes ou domínios nos e-mails (separe com ;)",
  "Plataformas de recrutamento (domínio)"];
const PALAVRAS_INICIAIS = ["estágio", "estagiário", "trainee"];
const LOCAIS_INICIAIS = ["São Paulo", "Remoto", "Remote", "Brasil"];
const NOTA_DAS_LISTAS = "Uma por linha; ajuste à sua busca. Maiúsculas e acentos não importam. Em \"Empresa\" (colunas F e G), " +
  "acrescente as empresas onde você se candidatou quando o e-mail vier com outro nome ou domínio.";
const TRILHAS_INICIAIS = [
  ["A · Alvo principal", "O cargo que você mais quer, com salário na sua faixa."],
  ["B · Alternativa", "Cargo próximo do alvo, que você também aceitaria."],
  ["Plano B", "Cargo do alvo com salário provavelmente abaixo da faixa (nota salario 1 ou 2)."],
  ["Fora do alvo", "Área sem relação com o que você procura."],
];
const PLATAFORMAS_INICIAIS = ["gupy.com.br", "gupy.io", "greenhouse.io", "greenhouse-mail.io", "ashbyhq.com", "lever.co",
  "predictiveindex.com", "myworkday.com", "smartrecruiters.com", "successfactors.com", "inhire.app"];

// Aba Perfil: [campo, texto inicial, como preencher]. Os campos vazios precisam ser preenchidos.
const PERFIL_INICIAL = [
  ["Quem você é", "", "OBRIGATÓRIO. Poucas palavras; completa a frase \"Você faz a triagem de vagas de emprego para ...\". Ex.: um analista de dados pleno"],
  ["Resumo do perfil", "", "OBRIGATÓRIO. Experiência, pontos fortes, resultados, idiomas e onde aceita trabalhar. Este texto vai para a API: não escreva nome, telefone, e-mail nem nome de empregador."],
  ["Cargos-alvo e níveis", "", "OBRIGATÓRIO. Que cargos você procura e em quais níveis. Ex.: Data Analyst e Analytics Engineer, nos níveis pleno e sênior."],
  ["Faixas salariais", "", "OBRIGATÓRIO. O que vale cada nota, de 5 a 2. Ex.: 5 = faixa provável de R$X/mês ou mais; 4 = R$Y a X; 3 = R$Z a Y; 2 = abaixo de R$Z."],
  ["Nota de fit", "5 = o trabalho é o forte do perfil; 3 = parcial; 1 = fora.", "O quanto o trabalho combina com você: o que é 5, 3 e 1."],
  ["Nota de escopo", "5 = dono de uma área, produto ou programa com impacto grande; 3 = responsabilidade delimitada; 1 = execução.", "O tamanho da responsabilidade: o que é 5, 3 e 1."],
  ["Nota de empresa", "5 = referência de mercado em remuneração e cultura; 3 = empresa sólida; 1 = alocação em cliente evidente ou empresa desconhecida.", "Que tipo de empresa você valoriza: o que é 5, 3 e 1."],
  ["Regras próprias", "", "Opcional. Uma regra por linha (Alt+Enter quebra a linha na célula). Ex.: Cargo de estágio: fit no máximo 1. Se citar uma trilha, escreva o nome como está na Config."],
];

// ---- Montagem ----

// Rode UMA vez, numa planilha nova.
function configurarPlanilha() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const abas = ["Vagas", "Config", "Perfil", "Log", "Eventos", "Arquivo"];
  const jaExistem = abas.filter(nome => planilha.getSheetByName(nome));
  if (jaExistem.length > 0) {
    throw new Error("Esta planilha já tem a(s) aba(s) " + jaExistem.join(", ") + ". Nada foi alterado: " +
      "configurarPlanilha só monta uma planilha nova.");
  }
  planilha.setSpreadsheetLocale("pt_BR");
  planilha.setSpreadsheetTimeZone(FUSO_DO_MODELO);

  montarAbaDeVagas(planilha.insertSheet("Vagas"));
  montarAbaConfig(planilha.insertSheet("Config"));
  montarAbaPerfil(planilha.insertSheet("Perfil"));
  montarAbaLog(planilha.insertSheet("Log"));
  montarAbaEventos(planilha.insertSheet("Eventos"));
  const arquivo = planilha.insertSheet("Arquivo");
  montarAbaDeVagas(arquivo);
  arquivo.setTabColor("#999999");

  // apaga só a aba em branco que vem com a planilha nova
  planilha.getSheets()
    .filter(aba => /^(Página|Planilha|Sheet)\s?\d*$/.test(aba.getName()) && aba.getLastRow() === 0)
    .forEach(aba => planilha.deleteSheet(aba));

  Logger.log("Planilha montada: " + abas.join(", ") + ".");
  Logger.log("Agora preencha a aba Perfil e, na Config, \"Nomes a remover dos e-mails\".");
}

// Deixa a aba com a quantidade exata de colunas e escreve o cabeçalho.
function montarCabecalho(aba, nomes, larguras) {
  const sobram = aba.getMaxColumns() - nomes.length;
  if (sobram > 0) aba.deleteColumns(nomes.length + 1, sobram);
  if (sobram < 0) aba.insertColumnsAfter(aba.getMaxColumns(), -sobram);
  aba.getRange(1, 1, 1, nomes.length).setValues([nomes]);
  pintarCabecalho(aba.getRange(1, 1, 1, nomes.length));
  larguras.forEach((largura, i) => aba.setColumnWidth(i + 1, largura));
  aba.setFrozenRows(1);
}

function pintarCabecalho(intervalo) {
  intervalo.setFontWeight("bold").setFontColor("#ffffff").setBackground(COR_DO_CABECALHO)
    .setWrap(true).setVerticalAlignment("middle");
}

function montarAbaDeVagas(aba) {
  montarCabecalho(aba, CABECALHO_DE_VAGAS, LARGURAS_DE_VAGAS);
  const linhas = aba.getMaxRows() - 1;
  const coluna = (nome) => aba.getRange(2, CABECALHO_DE_VAGAS.indexOf(nome) + 1, linhas, 1);
  const faixa = (de, ate) => {
    const inicio = CABECALHO_DE_VAGAS.indexOf(de) + 1;
    return aba.getRange(2, inicio, linhas, CABECALHO_DE_VAGAS.indexOf(ate) + 2 - inicio);
  };

  aba.getRange(2, 1, linhas, CABECALHO_DE_VAGAS.length).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  coluna("ID").setNumberFormat("@");
  ["Data captura", "Data aplicação", "Data da próxima ação", "Última atualização"]
    .forEach(nome => coluna(nome).setNumberFormat("dd/mm/yyyy"));
  coluna("Score").setNumberFormat("0.00").setHorizontalAlignment("center");
  coluna("Base da nota").setHorizontalAlignment("center");

  const notas = SpreadsheetApp.newDataValidation().requireNumberBetween(1, 5).setAllowInvalid(false).build();
  faixa("Salário (1–5)", "Empresa (1–5)").setDataValidation(notas).setHorizontalAlignment("center").setFontColor(COR_EDITAVEL);
  const lista = (itens) => SpreadsheetApp.newDataValidation().requireValueInList(itens, true).setAllowInvalid(false).build();
  coluna("Status").setDataValidation(lista(LISTA_DE_STATUS));
  coluna("Minha decisão").setDataValidation(lista(["Seguir", "Descartar"]));
  faixa("Status", "Última atualização").setFontColor(COR_EDITAVEL);

  // grupos recolhidos: ID/Data/Fonte e a descrição da vaga (clique no + para abrir)
  aba.getRange(1, 1, 1, 3).shiftColumnGroupDepth(1);
  aba.getRange(1, CABECALHO_DE_VAGAS.indexOf("Job description") + 1).shiftColumnGroupDepth(1);
  aba.getColumnGroup(1, 1).collapse();
  aba.getColumnGroup(CABECALHO_DE_VAGAS.indexOf("Job description") + 1, 1).collapse();
  aba.setFrozenColumns(5);
  aba.getRange(1, 1, aba.getMaxRows(), CABECALHO_DE_VAGAS.length).createFilter();
  aba.setConditionalFormatRules(regrasDeCor(aba, linhas));
}

// A ordem importa: a regra do AGIR vem antes da cor da linha, para a célula ficar laranja.
function regrasDeCor(aba, linhas) {
  const regra = () => SpreadsheetApp.newConditionalFormatRule();
  const tabela = aba.getRange(2, 1, linhas, CABECALHO_DE_VAGAS.length);
  const doStatus = (status) => regra().whenFormulaSatisfied('=$T2="' + status + '"').setRanges([tabela]);
  const proximaAcao = aba.getRange(2, CABECALHO_DE_VAGAS.indexOf("Próxima ação") + 1, linhas, 1);
  return [
    regra().whenTextStartsWith("AGIR").setBackground("#ffb84d").setBold(true).setRanges([proximaAcao]).build(),
    doStatus("Aplicada").setBackground("#d9ead3").build(),
    doStatus("Em processo").setBackground("#cfe2f3").build(),
    doStatus("Oferta").setBackground("#ffe599").build(),
    doStatus("Encerrada").setFontColor("#999999").build(),
    doStatus("Descartada").setFontColor("#999999").build(),
    doStatus("Não passou").setFontColor("#999999").build(),
  ];
}

function montarAbaConfig(aba) {
  const colunas = CABECALHO_DAS_LISTAS.length;
  [270, 240, 480, 230, 560, 240, 300, 280].forEach((largura, i) => aba.setColumnWidth(i + 1, largura));
  aba.getRange(1, 1, CONFIG_INICIAL.length, 3).setValues(CONFIG_INICIAL);
  aba.getRange(1, 1).setFontWeight("bold");

  const linhaDe = (rotulo) => CONFIG_INICIAL.findIndex(l => l[0] === rotulo) + 1;
  const pesos = linhaDe("Pesos do score");
  const pipeline = linhaDe("Pipeline");
  aba.getRange(linhaDe("Soma dos pesos"), 2).setFormula("=SUM(B" + (pesos + 1) + ":B" + (pesos + 4) + ")");
  aba.getRange(pesos + 1, 2, 5, 1).setNumberFormat("0%");
  aba.getRange(pesos + 1, 2, 4, 1).setFontColor(COR_EDITAVEL);
  aba.getRange(pipeline + 1, 2, CONFIG_INICIAL.length - pipeline - 1, 1).setFontColor(COR_EDITAVEL);
  [pesos, pipeline].forEach(linha => pintarCabecalho(aba.getRange(linha, 1, 1, 3)));

  const inicio = CONFIG_INICIAL.length + 1;
  const tamanho = Math.max(PALAVRAS_INICIAIS.length, LOCAIS_INICIAIS.length, TRILHAS_INICIAIS.length, PLATAFORMAS_INICIAIS.length);
  const corpo = [];
  for (let i = 0; i < tamanho; i++) {
    const trilha = TRILHAS_INICIAIS[i] || ["", ""];
    corpo.push([PALAVRAS_INICIAIS[i] || "", LOCAIS_INICIAIS[i] || "", i === 0 ? NOTA_DAS_LISTAS : "", trilha[0], trilha[1],
      "", "", PLATAFORMAS_INICIAIS[i] || ""]);
  }
  aba.getRange(inicio, 1, 1, colunas).setValues([CABECALHO_DAS_LISTAS]);
  pintarCabecalho(aba.getRange(inicio, 1, 1, colunas));
  aba.getRange(inicio + 1, 1, tamanho, colunas).setValues(corpo);
  aba.getRange(inicio + 1, 1, tamanho + 15, colunas).setFontColor(COR_EDITAVEL);
  aba.getRange(inicio + 1, 3, tamanho + 15, 1).setFontColor("#000000");
  aba.getRange(1, 1, inicio + tamanho + 15, colunas).setWrap(true).setVerticalAlignment("top");
}

function montarAbaPerfil(aba) {
  montarCabecalho(aba, ["Campo", "Seu texto (pode editar)", "Como preencher"], [200, 640, 360]);
  aba.getRange(2, 1, PERFIL_INICIAL.length, 3).setValues(PERFIL_INICIAL).setWrap(true).setVerticalAlignment("top");
  aba.getRange(2, 1, PERFIL_INICIAL.length, 1).setFontWeight("bold");
  aba.getRange(2, 2, PERFIL_INICIAL.length, 1).setFontColor(COR_EDITAVEL).setBackground("#fff2cc");
  aba.getRange(2, 3, PERFIL_INICIAL.length, 1).setFontStyle("italic");
}

function montarAbaLog(aba) {
  montarCabecalho(aba, CABECALHO_DO_LOG, [150, 120, 120, 120, 120, 120, 120, 120, 120, 320, 110, 320, 120, 120, 120, 140]);
  const linhas = aba.getMaxRows() - 1;
  aba.getRange(2, 1, linhas, 1).setNumberFormat("dd/mm/yyyy hh:mm:ss");
  aba.getRange(2, CABECALHO_DO_LOG.indexOf("Custo (US$)") + 1, linhas, 2).setNumberFormat("0.000000");
}

function montarAbaEventos(aba) {
  montarCabecalho(aba, COLUNAS_DE_EVENTOS, [140, 140, 140, 140, 320, 320, 160, 160, 160, 160, 160]);
  const linhas = aba.getMaxRows() - 1;
  const coluna = (nome) => aba.getRange(2, COLUNAS_DE_EVENTOS.indexOf(nome) + 1, linhas, 1);
  aba.getRange(2, 1, linhas, COLUNAS_DE_EVENTOS.length).setWrap(true).setVerticalAlignment("top");
  ["Data do e-mail", "Registrado em"].forEach(nome => coluna(nome).setNumberFormat("dd/mm/yyyy hh:mm"));
  coluna("Prazo").setNumberFormat("dd/mm/yyyy");
  ["ID da vaga", "ID da mensagem"].forEach(nome => coluna(nome).setNumberFormat("@"));
  aba.getRange(1, 1, aba.getMaxRows(), COLUNAS_DE_EVENTOS.length).createFilter();
}
