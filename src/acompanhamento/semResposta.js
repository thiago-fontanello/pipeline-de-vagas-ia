// AVISO DE APLICAÇÃO SEM RESPOSTA (Fase 4, passo 4.4). Só código, sem IA e sem custo.
// Vaga "Aplicada" ou "Em processo" sem e-mail há N dias (N vem da Config) ganha, em "Próxima ação",
// "AGIR: sem resposta desde dd/mm, avaliar follow-up". Cada período de silêncio avisa UMA vez:
// o aviso fica registrado na aba Eventos, então apagar o AGIR não faz ele voltar no dia seguinte.
// O código só enxerga e-mails: contato por telefone ou LinkedIn não conta.

const TIPO_SEM_RESPOSTA = "sem_resposta";

// ---- Funções puras (testáveis sem Google) ----

// O último e-mail da vaga na aba Eventos ou, se não houver, a data da aplicação. null se não há data.
// eventos: [{ vagaId, tipo, data, idDaMensagem }]
function ultimoContato(aplicacao, eventos) {
  const datas = eventos
    // um e-mail "ambíguo" lista várias vagas ("a1, a2") e conta como contato para todas elas
    .filter(e => e.vagaId.split(", ").indexOf(aplicacao.id) !== -1 && e.tipo !== TIPO_SEM_RESPOSTA && e.data instanceof Date)
    .map(e => diaDe(e.data));
  if (aplicacao.desde) datas.push(aplicacao.desde);
  return datas.length === 0 ? null : datas.sort((a, b) => b - a)[0];
}

// Diz se a aplicação merece aviso, e por quê. comEmailPendente: { idDaVaga: true } para vagas com
// e-mail que chegou e ainda não foi processado.
function avaliarSilencio(aplicacao, proximaAcao, eventos, comEmailPendente, hoje, limite) {
  const ultimo = ultimoContato(aplicacao, eventos);
  const nao = (motivo, dias) => ({ avisar: false, motivo: motivo, ultimo: ultimo, dias: dias });
  if (!ultimo) return nao("sem data de aplicação nem e-mail", null);
  const dias = Math.round((diaDe(hoje) - ultimo) / 86400000);
  if (dias < limite) return nao("ainda dentro do prazo", dias);
  if (comEmailPendente[aplicacao.id]) return nao("há e-mail ainda não processado", dias);
  if (String(proximaAcao).indexOf(PREFIXO_DE_ACAO) === 0) return nao("já há uma ação sua pendente", dias);
  const dois = (n) => (n < 10 ? "0" : "") + n;
  const marcador = "sem-resposta:" + aplicacao.id + ":" + ultimo.getFullYear() + "-" + dois(ultimo.getMonth() + 1) + "-" + dois(ultimo.getDate());
  if (eventos.some(e => e.idDaMensagem === marcador)) return nao("já avisada deste período", dias);
  return {
    avisar: true, motivo: "sem resposta", ultimo: ultimo, dias: dias, marcador: marcador,
    texto: PREFIXO_DE_ACAO + ": sem resposta desde " + diaEMes(ultimo) + ", avaliar follow-up",
  };
}

// ---- Planilha ----

function lerEventosRegistrados(eventos) {
  const ultima = eventos.aba.getLastRow();
  if (ultima < 2) return [];
  return eventos.aba.getRange(2, 1, ultima - 1, eventos.cabecalho.length).getValues().map(l => ({
    vagaId: String(l[eventos.col["ID da vaga"]]).trim(),
    tipo: String(l[eventos.col["Tipo"]]).trim(),
    data: l[eventos.col["Data do e-mail"]],
    idDaMensagem: String(l[eventos.col["ID da mensagem"]]).trim(),
  }));
}

// E-mails que chegaram e ainda não estão na Eventos (ex.: o modelo falhou hoje). Sem isto, uma
// resposta não processada viraria um aviso falso de "sem resposta".
function vagasComEmailPendente(registrados) {
  const feitos = {};
  registrados.forEach(e => { feitos[e.idDaMensagem] = true; });
  const pendentes = {};
  buscarEmailsDeProcessos().resultados
    .filter(r => r.situacao !== "ignorado" && !feitos[r.mensagem.getId()])
    .forEach(r => r.vagas.forEach(v => { pendentes[v.id] = true; }));
  return pendentes;
}

// opcoes.teste = true: mostra a situação de cada aplicação e NÃO escreve nada.
// Devolve quantas aplicações foram (ou seriam) avisadas.
function avisarSemResposta(opcoes) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error("Já existe uma execução do pipeline em andamento. Espere ela terminar.");
  try {
    const marca = opcoes.teste ? "[MODO TESTE] " : "";
    const limite = lerDiasSemResposta();
    const aplicacoes = lerAplicacoes();
    Logger.log(marca + "Aplicações acompanhadas: " + aplicacoes.length + " | avisar a partir de " + limite + " dias sem e-mail");
    if (aplicacoes.length === 0) return 0;

    const eventos = abrirEventos();
    const registrados = lerEventosRegistrados(eventos);
    const pendentes = vagasComEmailPendente(registrados);
    const { aba, col } = abrirVagas();
    const faltam = ["Próxima ação", "Última atualização"].filter(nome => !(nome in col));
    if (faltam.length > 0) throw new Error("Faltam colunas na aba Vagas: " + faltam.join(", "));

    const agora = new Date();
    const avisos = [];
    aplicacoes.forEach(a => {
      const proximaAcao = String(aba.getRange(a.linha, col["Próxima ação"] + 1).getValue() || "");
      const r = avaliarSilencio(a, proximaAcao, registrados, pendentes, agora, limite);
      Logger.log(marca + a.empresa + " | último contato " + (r.ultimo ? diaEMes(r.ultimo) : "(sem data)") +
        (r.dias === null ? "" : " (" + r.dias + " dia(s))") + " -> " + (r.avisar ? r.texto : "sem aviso: " + r.motivo));
      if (r.avisar) avisos.push({ aplicacao: a, proximaAcao: proximaAcao, avaliacao: r });
    });

    if (opcoes.teste) {
      Logger.log("Modo teste: nada foi escrito na planilha.");
      return avisos.length;
    }
    if (avisos.length === 0) return 0;

    comFiltroSuspenso(aba, () => {
      avisos.forEach(x => {
        const texto = x.avaliacao.texto + (x.proximaAcao ? " | " + x.proximaAcao : ""); // sua anotação continua lá
        aba.getRange(x.aplicacao.linha, col["Próxima ação"] + 1).setValue(texto);
        aba.getRange(x.aplicacao.linha, col["Última atualização"] + 1).setValue(diaDe(agora));
      });
    });
    gravarEventos(eventos, avisos.map(x => ({
      "ID da vaga": x.aplicacao.id,
      "Empresa": textoSeguroParaPlanilha(x.aplicacao.empresa),
      "Tipo": TIPO_SEM_RESPOSTA,
      "Resumo": "Sem resposta há " + x.avaliacao.dias + " dias (último contato em " + diaEMes(x.avaliacao.ultimo) + ").",
      "Ação": "Avaliar follow-up",
      "Status (antes → depois)": "não muda",
      "ID da mensagem": x.avaliacao.marcador,
      "Registrado em": agora,
    })));
    registrarLog({ "Data e hora": agora, "Etapa": "Sem resposta (" + avisos.length + " aviso(s))" });
    return avisos.length;
  } finally {
    trava.releaseLock();
  }
}

// Modo teste: mostra há quantos dias cada aplicação está sem e-mail. Não escreve nada.
function testarSemResposta() {
  avisarSemResposta({ teste: true });
}
