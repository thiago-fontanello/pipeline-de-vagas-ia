// WEB APP PESSOAL: uma página só para o dono da planilha, com as vagas da aba Vagas.
// Roda como o dono do script e só ele acessa (veja "webapp" em appsscript.json).
// Lê as vagas e grava só a decisão dele sobre cada uma: Status, Motivo da decisão, Data aplicação
// e Última atualização. Toda escrita passa por comFiltroSuspenso.

// Colunas que a tela precisa. Se alguma faltar, a tela mostra o erro em vez de uma lista vazia.
const COLUNAS_DA_TELA_VAGAS = ["ID", "Empresa", "Cargo", "Local / modelo", "Link", "Trilha",
  "Salário (1–5)", "Fit (1–5)", "Escopo (1–5)", "Empresa (1–5)", "Score", "Status"];

// A página que o navegador abre.
function doGet() {
  return HtmlService.createHtmlOutputFromFile("Index")
    .setTitle("Pipeline de Vagas")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

// A planilha a que este script está vinculado. Se o Google não a entregar ao web app,
// use a propriedade do script PLANILHA_ID (o trecho da URL entre /d/ e /edit).
function planilhaDoWebApp() {
  const vinculada = SpreadsheetApp.getActiveSpreadsheet();
  if (vinculada) return vinculada;
  const id = PropertiesService.getScriptProperties().getProperty("PLANILHA_ID");
  if (id) return SpreadsheetApp.openById(id);
  throw new Error("O web app não achou a planilha. Em Propriedades do script, crie PLANILHA_ID com o ID da planilha.");
}

// Texto ou vazio: nunca devolve null, para a página não precisar tratar.
function textoDaCelula(valor) {
  return valor === null || valor === undefined ? "" : String(valor).trim();
}

// Número ou null. Célula vazia ou texto ("" do Score sem notas) vira null, e não zero.
function numeroDaCelula(valor) {
  if (valor === "" || valor === null || valor === undefined) return null;
  const n = Number(valor);
  return isNaN(n) ? null : n;
}

// Data da planilha no formato do campo de data da página (aaaa-mm-dd), ou vazio.
// Aceita a data de verdade e o texto "dd/mm/aaaa".
function diaParaTela(valor) {
  const escrita = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(textoDaCelula(valor));
  if (escrita) return escrita[3] + "-" + escrita[2] + "-" + escrita[1];
  if (Object.prototype.toString.call(valor) !== "[object Date]" || isNaN(valor)) return "";
  const dois = (n) => (n < 10 ? "0" : "") + n;
  return valor.getFullYear() + "-" + dois(valor.getMonth() + 1) + "-" + dois(valor.getDate());
}

// Transforma as linhas da aba Vagas em objetos simples (só texto e número, que o Google
// consegue entregar à página). Linha sem empresa e sem cargo é ignorada. Função pura: não lê a planilha.
function montarVagasParaWeb(cabecalho, linhas) {
  const col = {};
  cabecalho.forEach((nome, i) => { col[nome] = i; });
  const faltam = COLUNAS_DA_TELA_VAGAS.filter(nome => !(nome in col));
  if (faltam.length > 0) throw new Error("Faltam colunas na aba Vagas: " + faltam.join(", "));

  const vagas = [];
  linhas.forEach(linha => {
    const texto = (nome) => (nome in col ? textoDaCelula(linha[col[nome]]) : "");
    const empresa = texto("Empresa");
    const cargo = texto("Cargo");
    if (!empresa && !cargo) return;
    vagas.push({
      id: texto("ID"),
      empresa: empresa,
      cargo: cargo,
      local: texto("Local / modelo"),
      faixa: texto("Faixa divulgada"),
      link: texto("Link"),
      trilha: texto("Trilha"),
      sal: numeroDaCelula(linha[col["Salário (1–5)"]]),
      fit: numeroDaCelula(linha[col["Fit (1–5)"]]),
      esc: numeroDaCelula(linha[col["Escopo (1–5)"]]),
      emp: numeroDaCelula(linha[col["Empresa (1–5)"]]),
      score: numeroDaCelula(linha[col["Score"]]),
      base: texto("Base da nota"),
      motivo: texto("Motivo"),
      status: texto("Status") || "Nova",
      entrou: "Data captura" in col ? diaParaTela(linha[col["Data captura"]]) : "",
      motivoDecisao: texto("Motivo da decisão"),
      aplicadaEm: "Data aplicação" in col ? diaParaTela(linha[col["Data aplicação"]]) : "",
      // A descrição em si não vai para a página (é longa); só se existe uma. "O que mudou" explica a última reavaliação.
      descricao: "Job description" in col && texto("Job description") !== "",
      queMudou: texto("O que mudou").slice(0, 700),
      proxima: texto("Próxima ação").slice(0, 300),
      proximaData: "Data da próxima ação" in col ? diaParaTela(linha[col["Data da próxima ação"]]) : "",
    });
  });
  return vagas;
}

// Resumo da última execução do pipeline e do gasto de hoje, para a Visão geral.
// Só informação: se algo faltar, o campo vem vazio em vez de derrubar a tela.
//   cabecalho e linhas = aba Log (basta o final dela); config = linhas da aba Config;
//   formatar = transforma a data do Log em texto. Função pura: não lê a planilha.
function montarTriagemParaWeb(cabecalho, linhas, config, gastoHoje, formatar) {
  const col = {};
  cabecalho.forEach((nome, i) => { col[nome] = i; });
  const valor = (linha, nome) => (nome in col ? linha[col[nome]] : "");

  let ultima = null;
  for (let i = linhas.length - 1; i >= 0 && !ultima; i--) {
    if (valor(linhas[i], "Data e hora") === "" || valor(linhas[i], "Data e hora") === null) continue;
    ultima = {
      quando: formatar(valor(linhas[i], "Data e hora")),
      etapa: textoDaCelula(valor(linhas[i], "Etapa")),
      gravadas: numeroDaCelula(valor(linhas[i], "Gravadas")),
      triadas: numeroDaCelula(valor(linhas[i], "Triadas")),
      erros: textoDaCelula(valor(linhas[i], "Erros")).slice(0, 200),
      custo: numeroDaCelula(valor(linhas[i], "Custo (US$)")),
    };
  }

  const celula = (rotulo) => {
    const linha = config.find(l => l[0] === rotulo);
    return linha ? linha[1] : "";
  };
  return {
    ultima: ultima,
    gastoHoje: Number(gastoHoje) || 0,
    tetoDia: numeroDaCelula(celula("Teto de gasto por dia (US$)")),
    ligada: textoDaCelula(celula("Triagem ligada")).toLowerCase() === "sim",
  };
}

// Lê só o final do Log (30 linhas bastam) e junta com a Config e o gasto de hoje.
function lerTriagemParaWeb(planilha, config) {
  try {
    const aba = planilha.getSheetByName("Log");
    let cabecalho = [];
    let linhas = [];
    if (aba && aba.getLastRow() >= 1 && aba.getLastColumn() >= 1) {
      cabecalho = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
      const ultima = aba.getLastRow();
      if (ultima >= 2) {
        const primeira = Math.max(2, ultima - 29);
        linhas = aba.getRange(primeira, 1, ultima - primeira + 1, cabecalho.length).getValues();
      }
    }
    const fuso = Session.getScriptTimeZone();
    const formatar = (d) => (Object.prototype.toString.call(d) === "[object Date]" && !isNaN(d)
      ? Utilities.formatDate(d, fuso, "dd/MM/yyyy HH:mm") : textoDaCelula(d));
    return montarTriagemParaWeb(cabecalho, linhas, config, gastoDeHoje(), formatar);
  } catch (erro) {
    return null; // a Visão geral mostra "sem dados" nesse pedaço; as vagas continuam chegando
  }
}

// Linha do tempo de e-mails por vaga, para a tela Aplicações. Lê a aba Eventos (já gravada pela
// Fase 4) e devolve { idDaVaga: [ { data, tipo, resumo, acao, prazo, mudanca, de } ] }, do mais novo
// para o mais antigo, no máximo 20 por vaga. E-mail ambíguo ("a1, a2") aparece em cada vaga citada.
// Função pura: não lê a planilha.
function montarEventosParaWeb(cabecalho, linhas) {
  const col = {};
  cabecalho.forEach((nome, i) => { col[nome] = i; });
  const texto = (linha, nome, max) => (nome in col ? textoDaCelula(linha[col[nome]]).slice(0, max) : "");
  const porVaga = {};
  linhas.forEach(linha => {
    const ids = texto(linha, "ID da vaga", 200).split(",").map(x => x.trim()).filter(Boolean);
    if (ids.length === 0) return;
    const evento = {
      data: "Data do e-mail" in col ? diaParaTela(linha[col["Data do e-mail"]]) : "",
      tipo: texto(linha, "Tipo", 40),
      resumo: texto(linha, "Resumo", 300),
      acao: texto(linha, "Ação", 200),
      prazo: "Prazo" in col ? diaParaTela(linha[col["Prazo"]]) : "",
      mudanca: texto(linha, "Status (antes → depois)", 60),
      de: texto(linha, "Remetente", 80),
    };
    ids.forEach(id => { (porVaga[id] = porVaga[id] || []).push(evento); });
  });
  Object.keys(porVaga).forEach(id => {
    // ISO (aaaa-mm-dd) ordena como texto; mais novo primeiro. A ordem da planilha desempata (o mais recente fica mais abaixo).
    const itens = porVaga[id].map((e, i) => ({ e: e, i: i }));
    itens.sort((a, b) => (a.e.data === b.e.data ? b.i - a.i : (a.e.data < b.e.data ? 1 : -1)));
    porVaga[id] = itens.slice(0, 20).map(x => x.e);
  });
  return porVaga;
}

// Lê o final da aba Eventos (até 3000 linhas, mais do que a busca toda vai ter). Se falhar, devolve null: a tela continua sem o histórico.
function lerEventosParaWeb(planilha) {
  try {
    const aba = planilha.getSheetByName("Eventos");
    if (!aba || aba.getLastRow() < 2 || aba.getLastColumn() < 1) return {};
    const cabecalho = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
    const ultima = aba.getLastRow();
    const primeira = Math.max(2, ultima - 2999);
    return montarEventosParaWeb(cabecalho, aba.getRange(primeira, 1, ultima - primeira + 1, cabecalho.length).getValues());
  } catch (erro) {
    return null;
  }
}

// Resumo do Log por dia, para a tela Indicadores. Soma as linhas do mesmo dia e devolve os últimos
// 400 dias com atividade (a tela mostra "desde o início"), do mais antigo para o mais novo:
//   { dia (aaaa-mm-dd), custo, custoTriagem (só linhas que triaram vagas), triadas,
//     extraidas, duplicadas, cortadas, gravadas (só as linhas de captura preenchem estas quatro),
//     execucoes, comErro (linhas com algo na coluna Erros) }
// Função pura: não lê a planilha.
function montarLogParaWeb(cabecalho, linhas) {
  const col = {};
  cabecalho.forEach((nome, i) => { col[nome] = i; });
  if (!("Data e hora" in col)) return [];
  const numero = (linha, nome) => (nome in col ? (numeroDaCelula(linha[col[nome]]) || 0) : 0);
  const porDia = {};
  linhas.forEach(linha => {
    const dia = diaParaTela(linha[col["Data e hora"]]);
    if (!dia) return;
    const d = porDia[dia] = porDia[dia] || { dia: dia, custo: 0, custoTriagem: 0, triadas: 0, extraidas: 0, duplicadas: 0,
      cortadas: 0, gravadas: 0, execucoes: 0, comErro: 0 };
    const custo = numero(linha, "Custo (US$)");
    const triadas = numero(linha, "Triadas");
    d.custo += custo;
    if (triadas > 0) { d.custoTriagem += custo; d.triadas += triadas; }
    d.extraidas += numero(linha, "Vagas extraídas");
    d.duplicadas += numero(linha, "Duplicadas");
    d.cortadas += numero(linha, "Cortadas por filtro");
    d.gravadas += numero(linha, "Gravadas");
    d.execucoes += 1;
    if ("Erros" in col && textoDaCelula(linha[col["Erros"]]) !== "") d.comErro += 1;
  });
  const arredonda = (n) => Math.round(n * 1e6) / 1e6;
  return Object.keys(porDia).sort().slice(-400).map(dia => {
    const d = porDia[dia];
    d.custo = arredonda(d.custo);
    d.custoTriagem = arredonda(d.custoTriagem);
    return d;
  });
}

// Lê o final do Log (até 5000 linhas, mais do que a busca toda vai ter). Se falhar, devolve null: a tela mostra o resto sem os gráficos do Log.
function lerLogParaWeb(planilha) {
  try {
    const aba = planilha.getSheetByName("Log");
    if (!aba || aba.getLastRow() < 2 || aba.getLastColumn() < 1) return [];
    const cabecalho = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
    const ultima = aba.getLastRow();
    const primeira = Math.max(2, ultima - 4999);
    return montarLogParaWeb(cabecalho, aba.getRange(primeira, 1, ultima - primeira + 1, cabecalho.length).getValues());
  } catch (erro) {
    return null;
  }
}

// Monta o painel "Como ler a nota" com o que está escrito hoje na planilha: pesos, tetos e trilhas
// (aba Config) e o critério de cada nota (aba Perfil). O que não for achado fica de fora, sem erro:
// o painel é só informação e não pode derrubar a lista. Função pura: não lê a planilha.
function montarGuiaParaWeb(config, perfil) {
  const texto = (v) => textoDaCelula(v);

  const inicio = config.findIndex(l => l[0] === "Pesos do score");
  const brutos = inicio === -1 ? [] : ["Salário", "Fit", "Escopo", "Empresa"]
    .map((nome, k) => ({ nome: nome, linha: config[inicio + 1 + k] }))
    .filter(p => p.linha && p.linha[0] === p.nome && Number(p.linha[1]) > 0);
  const soma = brutos.reduce((total, p) => total + Number(p.linha[1]), 0);
  const pesos = brutos.map(p => ({ nome: p.nome, pct: Math.round(Number(p.linha[1]) / soma * 100) }));

  const tetos = [];
  const condicoes = { nivel1: "Escopo 1", nivel2: "Escopo 2", nivel3: "Escopo 3", fitBaixo: "Fit 1 ou 2" };
  Object.keys(ROTULOS_DOS_TETOS).forEach(chave => {
    const linha = config.find(l => l[0] === ROTULOS_DOS_TETOS[chave]);
    if (linha && typeof linha[1] === "number") tetos.push({ quando: condicoes[chave], maximo: linha[1] });
  });

  const cabecalho = config.findIndex(l => l[3] === "Trilhas da triagem");
  const trilhas = cabecalho === -1 ? [] : config.slice(cabecalho + 1)
    .map(l => ({ nome: texto(l[3]), quando: texto(l[4]) }))
    .filter(t => t.nome !== "");

  const campos = [["Salário", "Faixas salariais"], ["Fit com o perfil", "Nota de fit"],
    ["Escopo", "Nota de escopo"], ["Empresa", "Nota de empresa"]];
  const criterios = campos.map(([nome, campo]) => {
    const linha = perfil.find(l => texto(l[0]) === campo);
    return { nome: nome, texto: linha ? texto(linha[1]) : "" };
  }).filter(c => c.texto !== "");

  return { pesos: pesos, tetos: tetos, trilhas: trilhas, criterios: criterios };
}

// Valores de uma aba inteira, ou lista vazia se ela não existir.
function linhasDaAbaParaWeb(planilha, nome) {
  const aba = planilha.getSheetByName(nome);
  return aba ? aba.getDataRange().getValues() : [];
}

// O que a página pede ao abrir e ao clicar em Atualizar.
function dadosDoWebApp() {
  const planilha = planilhaDoWebApp();
  const aba = planilha.getSheetByName("Vagas");
  if (!aba) throw new Error("A planilha não tem a aba Vagas.");
  const { cabecalho } = lerCabecalho(aba);
  const ultima = aba.getLastRow();
  const linhas = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, cabecalho.length).getValues();
  const config = linhasDaAbaParaWeb(planilha, "Config");
  return {
    vagas: montarVagasParaWeb(cabecalho, linhas),
    guia: montarGuiaParaWeb(config, linhasDaAbaParaWeb(planilha, "Perfil")),
    triagem: lerTriagemParaWeb(planilha, config),
    eventos: lerEventosParaWeb(planilha),
    log: lerLogParaWeb(planilha),
    atualizadoEm: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm"),
  };
}

// ---- Gravações da tela ----

const COLUNAS_DA_DECISAO = ["Status", "Motivo da decisão", "Data aplicação", "Última atualização"];
const STATUS_DA_ACAO = { seguir: "Seguir", apliquei: "Aplicada", descartar: "Descartada", fechou: "Encerrada" };

// Texto digitado nunca vira fórmula na planilha.
function textoSemFormula(valor) {
  const texto = textoDaCelula(valor).slice(0, 500);
  return /^[=+@-]/.test(texto) ? "'" + texto : texto;
}

// O que gravar quando ele clica em uma opção. "antes" = { status, motivo, data } da linha.
// Coluna que não aparece no resultado fica como está. Função pura: não lê a planilha.
//   Descartar: grava o motivo escolhido (ou limpa o antigo, que era de outra decisão).
//   Apliquei: grava a data. Seguir ou Apliquei depois de descartada: limpa o motivo do descarte.
//   Seguir depois de "Aplicada" é correção de engano: limpa a data da aplicação.
function planejarDecisao(pedido, antes, hoje) {
  const status = STATUS_DA_ACAO[pedido.acao];
  if (!status) throw new Error("Ação desconhecida: " + pedido.acao);
  const novos = { "Status": status, "Última atualização": hoje };

  if (pedido.acao === "descartar") {
    novos["Motivo da decisão"] = textoSemFormula(pedido.motivo);
  } else if (antes.status === "Descartada" && pedido.acao !== "fechou") {
    novos["Motivo da decisão"] = "";
  }

  if (pedido.acao === "apliquei") {
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(textoDaCelula(pedido.data));
    const data = partes ? new Date(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])) : null;
    if (!data || data.getDate() !== Number(partes[3])) throw new Error("Informe a data da aplicação.");
    novos["Data aplicação"] = data;
  }
  if (pedido.acao === "seguir" && antes.status === "Aplicada") novos["Data aplicação"] = "";
  return novos;
}

// O Google não deixa mandar datas entre a página e o script: elas viajam como número.
function paraTransporte(valor) {
  return Object.prototype.toString.call(valor) === "[object Date]" ? { dia: valor.getTime() } : { valor: valor };
}
function deTransporte(pacote) {
  return "dia" in pacote ? new Date(pacote.dia) : pacote.valor;
}

// Número da única linha com esse ID. Procura pelo ID porque a posição das linhas muda.
function linhaDaVagaPeloId(ids, id) {
  const alvo = textoDaCelula(id);
  if (!alvo) throw new Error("Essa vaga não tem ID: mude o status direto na planilha.");
  const achadas = [];
  ids.forEach((valor, i) => { if (textoDaCelula(valor) === alvo) achadas.push(i + 2); });
  if (achadas.length === 0) throw new Error("Não achei essa vaga na aba Vagas (pode ter ido para o Arquivo). Clique em Atualizar.");
  if (achadas.length > 1) throw new Error("Há mais de uma linha com esse ID: mude o status direto na planilha.");
  return achadas[0];
}

// Abre a aba Vagas com a trava do pipeline, acha a vaga e roda "alterar" com os valores atuais.
// colunas: as que "alterar" lê e pode escrever (por padrão, as da decisão: status, motivo e data).
function naLinhaDaVaga(id, alterar, colunas) {
  colunas = colunas || COLUNAS_DA_DECISAO;
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error("O pipeline está rodando agora. Tente de novo em alguns minutos.");
  try {
    const aba = planilhaDoWebApp().getSheetByName("Vagas");
    if (!aba) throw new Error("A planilha não tem a aba Vagas.");
    const { col } = lerCabecalho(aba);
    const faltam = ["ID"].concat(colunas).filter(nome => !(nome in col));
    if (faltam.length > 0) throw new Error("Faltam colunas na aba Vagas: " + faltam.join(", "));

    const ids = aba.getRange(2, col["ID"] + 1, Math.max(aba.getLastRow() - 1, 1), 1).getValues().map(l => l[0]);
    const linha = linhaDaVagaPeloId(ids, id);
    const atuais = {};
    colunas.forEach(nome => { atuais[nome] = aba.getRange(linha, col[nome] + 1).getValue(); });

    const novos = alterar(atuais);
    comFiltroSuspenso(aba, () => {
      Object.keys(novos).forEach(nome => aba.getRange(linha, col[nome] + 1).setValue(novos[nome]));
    });
    return { atuais: atuais, finais: Object.assign({}, atuais, novos) };
  } finally {
    trava.releaseLock();
  }
}

// O que a página precisa saber da linha depois de gravar.
function decisaoParaTela(valores) {
  return {
    status: textoDaCelula(valores["Status"]) || "Nova",
    motivoDecisao: textoDaCelula(valores["Motivo da decisão"]).replace(/^'/, ""),
    aplicadaEm: diaParaTela(valores["Data aplicação"]),
  };
}

// Chamada pela página. pedido = { id, acao: "seguir"|"apliquei"|"descartar"|"fechou", motivo, data }.
function mudarStatusDaVaga(pedido) {
  const r = naLinhaDaVaga(pedido.id, atuais => planejarDecisao(pedido,
    { status: textoDaCelula(atuais["Status"]), motivo: atuais["Motivo da decisão"], data: atuais["Data aplicação"] },
    diaDe(new Date())));
  const resposta = decisaoParaTela(r.finais);
  resposta.anterior = {};
  COLUNAS_DA_DECISAO.forEach(nome => { resposta.anterior[nome] = paraTransporte(r.atuais[nome]); });
  return resposta;
}

// Botão "Desfazer": devolve os valores de antes, só se a vaga não mudou de status nesse meio tempo.
function desfazerStatusDaVaga(pedido) {
  const r = naLinhaDaVaga(pedido.id, atuais => {
    if (textoDaCelula(atuais["Status"]) !== pedido.statusGravado) {
      throw new Error("A vaga mudou depois disso. Ajuste direto na planilha.");
    }
    const antes = {};
    COLUNAS_DA_DECISAO.forEach(nome => { antes[nome] = deTransporte(pedido.anterior[nome]); });
    const status = textoDaCelula(antes["Status"]);
    if (status !== "" && LISTA_DE_STATUS.indexOf(status) === -1) throw new Error("Status desconhecido: " + status);
    antes["Motivo da decisão"] = textoSemFormula(antes["Motivo da decisão"]);
    return antes;
  });
  return decisaoParaTela(r.finais);
}

// ---- Colar a descrição da vaga ----
// A tela guarda o texto na coluna "Job description" e já pede a nota nova DESSA vaga: quem cola não espera
// a rodada diária. É uma chamada ao modelo por clique (fração de centavo), com os mesmos freios da rodada
// (interruptor e teto de gasto do dia). Se a nota não sair, o texto fica salvo e a rodada tenta de novo.

const COLUNAS_DA_DESCRICAO = ["Status", "Base da nota", "Job description"];
const MINIMO_DA_DESCRICAO = 100;    // abaixo disto é provável que tenha colado o texto errado
const MAXIMO_DA_DESCRICAO = 20000;  // o modelo lê só os primeiros LIMITE_DA_DESCRICAO caracteres

// O que gravar quando ele cola a descrição. atuais = valores atuais de COLUNAS_DA_DESCRICAO.
// Devolve { novos, cortou, nova }: novos = colunas a escrever; cortou = o texto passou do máximo;
// nova = a última tentativa tinha falhado, então a base volta para "Título" e a vaga entra de novo na fila.
// Função pura: não lê a planilha.
function planejarDescricao(pedido, atuais) {
  const texto = textoDaCelula(pedido.descricao).replace(/\r\n?/g, "\n");
  if (texto.length < MINIMO_DA_DESCRICAO) {
    throw new Error("A descrição está curta demais. Cole o texto completo da vaga (responsabilidades e requisitos).");
  }
  // A etapa Aprofundamento só pega Status escrito "Nova" ou "Seguir"; em branco ela ignora a vaga.
  const status = textoDaCelula(atuais["Status"]);
  if (STATUS_QUE_PODEM_APROFUNDAR.indexOf(status) === -1) {
    throw new Error(status === ""
      ? "Esta vaga está sem Status na planilha. Marque como Nova ou Seguir e cole a descrição de novo."
      : "Só dá para colar a descrição de vagas Nova ou Seguir (esta está como " + status + ").");
  }
  const base = textoDaCelula(atuais["Base da nota"]);
  if (base === BASE_DESCRICAO) {
    throw new Error('Esta vaga já foi avaliada com a descrição. Para avaliar de novo, apague a célula "Base da nota" dela na planilha e cole a nova descrição.');
  }
  const cortou = texto.length > MAXIMO_DA_DESCRICAO;
  const gravar = texto.slice(0, MAXIMO_DA_DESCRICAO);
  const novos = { "Job description": /^[=+@-]/.test(gravar) ? "'" + gravar : gravar };
  const nova = base === BASE_DESCRICAO_FALHOU;
  if (nova) novos["Base da nota"] = BASE_TITULO;
  return { novos: novos, cortou: cortou, nova: nova };
}

// Chamada pela página. pedido = { id, descricao }.
function salvarDescricaoDaVaga(pedido) {
  let plano = null;
  const r = naLinhaDaVaga(pedido.id, atuais => {
    plano = planejarDescricao(pedido, atuais);
    return plano.novos;
  }, COLUNAS_DA_DESCRICAO);
  const resposta = { descricao: true, base: textoDaCelula(r.finais["Base da nota"]), cortou: plano.cortou, nova: plano.nova };
  const id = textoDaCelula(pedido.id);
  try {
    const resumo = triarVagas({ teste: false, comDescricao: true, somenteId: id });
    if (resumo.triadas === 0) resposta.aviso = "a IA não devolveu uma nota válida agora.";
  } catch (erro) {
    resposta.aviso = String(erro.message).slice(0, 200);
  }
  SpreadsheetApp.flush(); // o Score é fórmula: garante o valor novo antes de ler
  resposta.vaga = vagaDaPlanilha(id);
  return resposta;
}

// Uma vaga só, no mesmo formato de dadosDoWebApp. null se não achar.
function vagaDaPlanilha(id) {
  const aba = planilhaDoWebApp().getSheetByName("Vagas");
  const { cabecalho } = lerCabecalho(aba);
  const ultima = aba.getLastRow();
  const linhas = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, cabecalho.length).getValues();
  return montarVagasParaWeb(cabecalho, linhas).filter(v => v.id === id)[0] || null;
}

// TESTE: roda no editor (não precisa publicar o web app). Mostra no Log quantas vagas a página receberia.
// Não escreve em nada.
function testarWebApp() {
  const dados = dadosDoWebApp();
  const porStatus = {};
  dados.vagas.forEach(v => { porStatus[v.status] = (porStatus[v.status] || 0) + 1; });
  const semScore = dados.vagas.filter(v => v.score === null).length;
  Logger.log("[WEB] " + dados.vagas.length + " vaga(s) | sem score: " + semScore + " | por status: " + JSON.stringify(porStatus));
  if (dados.vagas.length > 0) Logger.log("[WEB] primeira: " + JSON.stringify(dados.vagas[0]));
  Logger.log("[WEB] painel: " + dados.guia.pesos.length + " peso(s), " + dados.guia.tetos.length + " teto(s), " +
    dados.guia.trilhas.length + " trilha(s), " + dados.guia.criterios.length + " critério(s)");
  const comAcao = dados.vagas.filter(v => v.proxima !== "").length;
  Logger.log("[WEB] vagas com próxima ação: " + comAcao + " | com data da próxima ação: " + dados.vagas.filter(v => v.proximaData !== "").length);
  Logger.log("[WEB] triagem: " + JSON.stringify(dados.triagem));
  Logger.log("[WEB] com descrição colada: " + dados.vagas.filter(v => v.descricao).length +
    " | com \"O que mudou\": " + dados.vagas.filter(v => v.queMudou !== "").length);
  const lg = dados.log;
  Logger.log("[WEB] log por dia: " + (lg === null ? "não consegui ler a aba Log" : lg.length + " dia(s) com atividade" +
    (lg.length ? " | de " + lg[0].dia + " a " + lg[lg.length - 1].dia + " | último: " + JSON.stringify(lg[lg.length - 1]) : "")));
  const ev = dados.eventos;
  Logger.log("[WEB] eventos: " + (ev === null ? "não consegui ler a aba Eventos" : Object.keys(ev).length + " vaga(s) com e-mail registrado | " +
    Object.keys(ev).reduce((n, id) => n + ev[id].length, 0) + " evento(s)"));
  return dados;
}
