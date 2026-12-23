// ATUALIZAÇÃO DAS APLICAÇÕES (Fase 4, passo 4.3).
// Junta os passos anteriores: acha os e-mails novos, o modelo classifica, e o código grava:
//   - na aba Vagas: Status, Próxima ação, Data da próxima ação e Última atualização;
//   - na aba Eventos: uma linha por e-mail (é ela que impede classificar o mesmo e-mail duas vezes;
//     para reprocessar um e-mail, apague a linha dele);
//   - no Gmail: o marcador "Vagas/Atualização"; só confirmação sem ação e recusa ficam como lidas.
// Nada é respondido, enviado, arquivado ou apagado.

const MARCADOR_DE_ATUALIZACAO = "Vagas/Atualização";
const PREFIXO_DE_ACAO = "AGIR";                       // a planilha pinta a célula que começa assim
const PROPRIEDADE_DE_TENTATIVAS_DE_EMAILS = "tentativas_emails";
const COLUNAS_DE_EVENTOS = ["Data do e-mail", "ID da vaga", "Empresa", "Tipo", "Resumo", "Ação", "Prazo",
  "Status (antes → depois)", "Remetente", "ID da mensagem", "Registrado em"];
const COLUNAS_DA_ATUALIZACAO = ["Status", "Próxima ação", "Data da próxima ação", "Última atualização"];

// ---- Funções puras (testáveis sem Google) ----

function diaEMes(data) {
  const dois = (n) => (n < 10 ? "0" : "") + n;
  return dois(data.getDate()) + "/" + dois(data.getMonth() + 1);
}

// O que entra no começo de "Próxima ação" por causa de um e-mail, ou null se não entra nada.
// Só convite e próximo passo geram AGIR: sugestões do modelo em outros tipos são ignoradas.
function textoDaProximaAcao(c, dataDoEmail) {
  if (!c.sobre_candidatura) return null;
  if (c.tipo === "convite" || c.tipo === "proximo_passo") {
    const prazo = dataDaPrazo(c.prazo);
    const acao = (c.acao.trim() || c.resumo).replace(/\|/g, "/"); // "|" separa os itens da célula
    return textoSeguroParaPlanilha(PREFIXO_DE_ACAO + (prazo ? " até " + diaEMes(prazo) : "") + ": " + acao);
  }
  if (c.tipo === "recusa") return "Encerrada: recusa recebida em " + diaEMes(dataDoEmail);
  return null;
}

// "2026-11-28" -> Date, ou null se vazio.
function dataDaPrazo(prazo) {
  const m = String(prazo || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// "28/11" -> a data com esse dia e mês mais perto da referência (cuida da virada do ano).
function dataPerto(dia, mes, referencia) {
  const ano = referencia.getFullYear();
  const candidatas = [ano - 1, ano, ano + 1].map(a => new Date(a, mes - 1, dia));
  return candidatas.sort((a, b) => Math.abs(a - referencia) - Math.abs(b - referencia))[0];
}

// Entre os AGIR do começo da célula, o de prazo mais próximo vem primeiro; os sem prazo ficam depois.
// Só reordena esse bloco inicial: suas anotações e uma recusa ("Encerrada...") ficam onde estão.
function ordenarAcoes(texto, referencia) {
  const partes = texto.split(" | ");
  let fim = 0;
  while (fim < partes.length && partes[fim].indexOf(PREFIXO_DE_ACAO) === 0) fim++;
  const prazoDe = (parte) => {
    const m = parte.match(/^AGIR até (\d{1,2})\/(\d{1,2}):/);
    return m ? dataPerto(Number(m[1]), Number(m[2]), referencia).getTime() : Number.MAX_SAFE_INTEGER;
  };
  // o sort mantém a ordem original entre itens empatados
  const bloco = partes.slice(0, fim).sort((a, b) => prazoDe(a) - prazoDe(b));
  return bloco.concat(partes.slice(fim)).join(" | ");
}

// Calcula o novo estado de UMA vaga a partir dos e-mails dela, do mais antigo para o mais novo.
// atual: { status, proximaAcao, dataProxima }. Só mexe em quem está Aplicada ou Em processo.
// Devolve o estado final, se mudou, e o status antes/depois de cada e-mail.
function planejarVaga(atual, eventos) {
  const estado = { status: atual.status, proximaAcao: String(atual.proximaAcao || ""), dataProxima: atual.dataProxima || "" };
  let mudou = false;
  const passos = eventos.map(e => {
    const antes = estado.status;
    if (STATUS_ACOMPANHADOS.indexOf(estado.status) !== -1) {
      const efeito = decidirEfeito(e.classificacao);
      const linha = textoDaProximaAcao(e.classificacao, e.data);
      // o texto novo entra na frente; o que você escreveu continua lá
      if (linha && estado.proximaAcao.indexOf(linha) === -1) {
        estado.proximaAcao = ordenarAcoes(linha + (estado.proximaAcao ? " | " + estado.proximaAcao : ""), e.data);
        mudou = true;
      }
      const prazo = linha && linha.indexOf(PREFIXO_DE_ACAO) === 0 ? dataDaPrazo(e.classificacao.prazo) : null;
      if (prazo && (!(estado.dataProxima instanceof Date) ? estado.dataProxima === "" : prazo < estado.dataProxima)) {
        estado.dataProxima = prazo;
        mudou = true;
      }
      if (efeito.status && efeito.status !== estado.status) {
        estado.status = efeito.status;
        mudou = true;
      }
    }
    return { antes: antes, depois: estado.status };
  });
  return { estado: estado, mudou: mudou, passos: passos };
}

// Monta a linha da aba Eventos como objeto { coluna: valor }.
function linhaDeEvento(r, vagaId, empresa, c, status, agora) {
  return {
    "Data do e-mail": r.email.data,
    "ID da vaga": vagaId,
    "Empresa": textoSeguroParaPlanilha(empresa),
    "Tipo": c.tipo,
    "Resumo": textoSeguroParaPlanilha(c.resumo),
    "Ação": c.acao ? textoSeguroParaPlanilha(c.acao) : "",
    "Prazo": dataDaPrazo(c.prazo) || "",
    "Status (antes → depois)": status,
    "Remetente": textoSeguroParaPlanilha(lerRemetente(r.email.de).dominio),
    "ID da mensagem": r.mensagem.getId(),
    "Registrado em": agora,
  };
}

function resumoDaAtualizacao(resumo) {
  if (resumo.novos === 0) return "Nenhum e-mail novo de processo seletivo.";
  let frase = resumo.novos + " e-mail(s) novo(s); " + resumo.vagasAtualizadas + " vaga(s) atualizada(s)";
  if (resumo.paraAgir > 0) frase += "; " + resumo.paraAgir + " pede(m) ação sua";
  frase += ". Custo: US$ " + resumo.custo.toFixed(4) + ".";
  if (resumo.ambiguos > 0) frase += " " + resumo.ambiguos + " ambíguo(s): veja a aba Eventos.";
  if (resumo.falhas > 0) frase += " " + resumo.falhas + " com falha (veja o Log).";
  if (resumo.interrompida) frase += " Execução interrompida: " + resumo.interrompida + ".";
  return frase;
}

// ---- Planilha e Gmail ----

function abrirEventos() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Eventos");
  if (!aba) throw new Error('Não achei a aba "Eventos".');
  const { col, cabecalho } = lerCabecalho(aba);
  const faltam = COLUNAS_DE_EVENTOS.filter(nome => !(nome in col));
  if (faltam.length > 0) throw new Error("Faltam colunas na aba Eventos: " + faltam.join(", "));
  return { aba: aba, col: col, cabecalho: cabecalho };
}

function lerIdsDeEventos(eventos) {
  const ultima = eventos.aba.getLastRow();
  const ids = {};
  if (ultima < 2) return ids;
  eventos.aba.getRange(2, eventos.col["ID da mensagem"] + 1, ultima - 1, 1).getValues()
    .forEach(l => { ids[String(l[0]).trim()] = true; });
  return ids;
}

function gravarEventos(eventos, linhas) {
  if (linhas.length === 0) return;
  const primeira = eventos.aba.getLastRow() + 1;
  const ultimaNecessaria = primeira + linhas.length - 1;
  if (ultimaNecessaria > eventos.aba.getMaxRows()) {
    eventos.aba.insertRowsAfter(eventos.aba.getMaxRows(), ultimaNecessaria - eventos.aba.getMaxRows());
  }
  eventos.aba.getRange(primeira, 1, linhas.length, eventos.cabecalho.length)
    .setValues(linhas.map(linha => eventos.cabecalho.map(nome => (nome in linha ? linha[nome] : ""))));
}

// Marca a conversa e, quando a regra permite, marca a mensagem como lida.
function marcarNoGmail(marcacoes) {
  if (marcacoes.length === 0) return;
  const etiqueta = GmailApp.getUserLabelByName(MARCADOR_DE_ATUALIZACAO) || GmailApp.createLabel(MARCADOR_DE_ATUALIZACAO);
  marcacoes.forEach(m => {
    m.mensagem.getThread().addLabel(etiqueta);
    if (m.marcarLido) m.mensagem.markRead();
  });
}

// ---- Orquestração ----

// opcoes.teste = true: chama o modelo, mostra o que seria gravado e NÃO escreve nada.
function atualizarAplicacoes(opcoes) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error("Já existe uma execução do pipeline em andamento. Espere ela terminar.");
  try {
    return atualizarSemTratarErro(opcoes);
  } catch (erro) {
    if (!opcoes.teste) {
      try {
        registrarLog({ "Data e hora": new Date(), "Erros": "ERRO no acompanhamento: " + String(erro.message).slice(0, 300), "Etapa": "Acompanhamento" });
      } catch (erroDoLog) {
        // se nem o Log funcionar, o erro original continua sendo o que importa
      }
    }
    throw erro;
  } finally {
    trava.releaseLock();
  }
}

function atualizarSemTratarErro(opcoes) {
  const teste = opcoes.teste;
  const marca = teste ? "[MODO TESTE] " : "";
  const resumo = { novos: 0, enviados: 0, classificados: 0, vagasAtualizadas: 0, paraAgir: 0, ambiguos: 0, falhas: 0, custo: 0, interrompida: null };

  const eventos = abrirEventos();
  const jaFeitos = lerIdsDeEventos(eventos);
  const novos = buscarEmailsDeProcessos().resultados
    .filter(r => r.situacao !== "ignorado" && !jaFeitos[r.mensagem.getId()]);
  const ligados = novos.filter(r => r.situacao === "ligado");
  const ambiguos = novos.filter(r => r.situacao === "ambíguo");
  resumo.novos = novos.length;
  resumo.ambiguos = ambiguos.length;
  Logger.log(marca + "E-mails novos de processos: " + novos.length + " (ambíguos: " + ambiguos.length + ")");
  if (novos.length === 0) return resumo;

  // 1) o modelo classifica os e-mails ligados a uma vaga
  let r = { validos: [], falhas: [], avisos: [], entrada: 0, saida: 0, custo: 0, interrompida: null };
  if (ligados.length > 0) {
    const cfgApi = lerConfigDaApi();
    verificarFreios(cfgApi);
    const itens = prepararEmails(ligados, lerNomesARemover());
    resumo.enviados = itens.length;
    r = classificarEmails(cfgApi, itens);
  }
  resumo.classificados = r.validos.length;
  resumo.falhas = r.falhas.length;
  resumo.custo = r.custo;
  resumo.interrompida = r.interrompida;
  const avisos = r.avisos.slice();

  // 2) calcula o que muda em cada vaga, lendo a planilha AGORA (depois da resposta do modelo)
  const { aba, col, totalColunas } = abrirVagas();
  const faltam = COLUNAS_DA_ATUALIZACAO.filter(nome => !(nome in col));
  if (faltam.length > 0) throw new Error("Faltam colunas na aba Vagas: " + faltam.join(", "));
  const dados = aba.getLastRow() < 2 ? [] : aba.getRange(2, 1, aba.getLastRow() - 1, totalColunas).getValues();
  const linhaDaVaga = {};
  dados.forEach((l, i) => { linhaDaVaga[String(l[col["ID"]]).trim() || "linha-" + (i + 2)] = i + 2; });

  const porVaga = {};
  r.validos.forEach(x => {
    const vaga = x.item.origem.vagas[0];
    porVaga[vaga.id] = porVaga[vaga.id] || { vaga: vaga, eventos: [] };
    porVaga[vaga.id].eventos.push({ origem: x.item.origem, classificacao: x.classificacao, data: x.item.origem.email.data });
  });

  const agora = new Date();
  const escritas = [];     // mudanças na aba Vagas
  const novasLinhas = [];  // linhas da aba Eventos
  const marcacoes = [];    // o que fazer no Gmail
  Object.keys(porVaga).forEach(id => {
    const grupo = porVaga[id];
    const linha = linhaDaVaga[id];
    if (!linha) {
      avisos.push("vaga " + id + " não está mais na aba Vagas; os e-mails dela ficam para a próxima execução");
      return;
    }
    const l = dados[linha - 2];
    const plano = planejarVaga({
      status: String(l[col["Status"]]).trim(),
      proximaAcao: l[col["Próxima ação"]],
      dataProxima: l[col["Data da próxima ação"]],
    }, grupo.eventos);
    if (plano.mudou) {
      const valores = {
        "Status": plano.estado.status,
        "Próxima ação": plano.estado.proximaAcao,
        "Data da próxima ação": plano.estado.dataProxima,
      };
      // só entram as células que realmente mudam: o resto da linha não é tocado
      Object.keys(valores).forEach(nome => { if (String(valores[nome]) === String(l[col[nome]] || "")) delete valores[nome]; });
      escritas.push({ linha: linha, estado: plano.estado, valores: valores });
    }

    grupo.eventos.forEach((e, i) => {
      const passo = plano.passos[i];
      const texto = textoDaProximaAcao(e.classificacao, e.data);
      if (texto && texto.indexOf(PREFIXO_DE_ACAO) === 0) resumo.paraAgir++;
      novasLinhas.push(linhaDeEvento(e.origem, id, grupo.vaga.empresa, e.classificacao, passo.antes + " → " + passo.depois, agora));
      marcacoes.push({ mensagem: e.origem.mensagem, marcarLido: decidirEfeito(e.classificacao).marcarLido });
      Logger.log(marca + diaEMes(e.data) + " | " + grupo.vaga.empresa + " | " + e.classificacao.tipo + " | " +
        passo.antes + " → " + passo.depois + (texto ? " | " + texto : "") +
        " | " + (decidirEfeito(e.classificacao).marcarLido ? "marcar como lido" : "não mexer na leitura"));
    });
  });
  resumo.vagasAtualizadas = escritas.length;

  // ambíguos: registrados para você decidir, sem chamar o modelo e sem marcar como lidos
  ambiguos.forEach(a => {
    novasLinhas.push(linhaDeEvento(a, a.vagas.map(v => v.id).join(", "), a.vagas[0].empresa,
      { tipo: "ambíguo", resumo: "E-mail pode ser de mais de uma vaga: " + a.email.assunto, acao: "", prazo: "" }, "não muda", agora));
    marcacoes.push({ mensagem: a.mensagem, marcarLido: false });
    Logger.log(marca + "AMBÍGUO | " + a.email.assunto + " | vagas: " + a.vagas.map(v => v.id).join(", "));
  });

  // e-mails que o modelo não conseguiu classificar: tentam de novo; depois do limite, ficam registrados
  const comId = (x) => ({ vaga: { id: x.item.origem.mensagem.getId() }, item: x.item, motivo: x.motivo });
  const propriedades = lerTentativas(PROPRIEDADE_DE_TENTATIVAS_DE_EMAILS);
  const tentativas = atualizarTentativas(propriedades, r.validos.map(comId), r.falhas.map(comId), MAXIMO_DE_TENTATIVAS_POR_VAGA);
  tentativas.esgotadas.forEach(f => {
    const origem = f.item.origem;
    novasLinhas.push(linhaDeEvento(origem, origem.vagas[0].id, origem.vagas[0].empresa,
      { tipo: "falha", resumo: "Não foi possível classificar: " + origem.email.assunto, acao: "", prazo: "" }, "não muda", agora));
    marcacoes.push({ mensagem: origem.mensagem, marcarLido: false });
    avisos.push("1 e-mail registrado como falha após " + MAXIMO_DE_TENTATIVAS_POR_VAGA + " tentativas");
  });
  r.falhas.forEach(f => Logger.log(marca + "FALHA | " + f.item.origem.email.assunto + ": " + f.motivo));
  if (r.interrompida) avisos.push("execução interrompida: " + r.interrompida);

  escritas.forEach(e => Logger.log(marca + "Linha " + e.linha + " da Vagas: Status " + e.estado.status +
    " | Próxima ação: " + e.estado.proximaAcao.slice(0, 160)));
  Logger.log(marca + resumoDaAtualizacao(resumo));
  if (avisos.length > 0) Logger.log("Avisos: " + avisos.join("; "));
  if (teste) {
    Logger.log("Modo teste: nada foi escrito na planilha nem alterado no Gmail.");
    return resumo;
  }

  // 3) grava: primeiro a Vagas, depois a Eventos (que marca o e-mail como feito) e por último o Gmail.
  // Se algo falhar no meio, o pior caso é o e-mail ser processado de novo, sem repetir o texto na célula.
  comFiltroSuspenso(aba, () => {
    escritas.forEach(e => {
      const valores = Object.assign({ "Última atualização": diaDe(agora) }, e.valores);
      Object.keys(valores).forEach(nome => aba.getRange(e.linha, col[nome] + 1).setValue(valores[nome]));
    });
  });
  gravarEventos(eventos, novasLinhas);
  salvarTentativas(tentativas.tentativas, PROPRIEDADE_DE_TENTATIVAS_DE_EMAILS);
  try {
    marcarNoGmail(marcacoes);
  } catch (erro) {
    avisos.push("a planilha foi atualizada, mas o Gmail não foi marcado: " + String(erro.message).slice(0, 150));
    Logger.log("Avisos: " + avisos[avisos.length - 1]);
  }

  registrarLog({
    "Data e hora": agora,
    "E-mails lidos": resumo.novos,
    "Enviadas ao modelo": resumo.enviados,
    "Tokens de entrada": r.entrada,
    "Tokens de saída": r.saida,
    "Erros": avisos.join("; "),
    "Custo (US$)": Number(r.custo.toFixed(6)),
    "Etapa": "Acompanhamento",
  });
  return resumo;
}

// Modo teste: chama o modelo (custa uma fração de centavo) e mostra o que seria gravado.
function testarAtualizacao() {
  atualizarAplicacoes({ teste: true });
}

// De verdade. É o mesmo que o menu Pipeline > Atualizar Status Email (manual).
function executarAtualizacao() {
  atualizarAplicacoes({ teste: false });
}
