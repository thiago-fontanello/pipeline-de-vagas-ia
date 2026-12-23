// Teste de ligação: só LÊ, não escreve nada na planilha.
// Mostra no log a qual planilha este script está preso e quais abas ela tem.
function ola() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet(); // a planilha a que este script está vinculado
  const abas = planilha.getSheets().map(aba => aba.getName());
  Logger.log("Planilha: " + planilha.getName());
  Logger.log("Fuso da planilha: " + planilha.getSpreadsheetTimeZone());
  Logger.log("Abas: " + abas.join(" | "));
}

// PASSO 1.2 (modo teste): lê os e-mails dos últimos N dias (N vem da aba Config).
// Não escreve nada: só mostra no log o que o código enxergou.
function testarLeitura() {
  mostrarLeitura(lerConfig().dias, 10);
}

// Igual ao anterior, mas olha 120 dias para trás.
function testarLeituraHistorico() {
  mostrarLeitura(120, 5);
}

function mostrarLeitura(dias, limiteDeConversas) {
  const cfg = lerConfig();
  // true = também lê os e-mails já marcados como processados (aqui é só leitura)
  const { consulta, mensagens } = buscarAlertas(cfg, dias, limiteDeConversas, true);
  Logger.log("Busca no Gmail: " + consulta);
  Logger.log("E-mails encontrados: " + mensagens.length);

  let total = 0;
  let incompletas = 0;
  const idsUnicos = {}; // a mesma vaga chega em vários e-mails; aqui contamos cada ID uma vez só
  mensagens.forEach(msg => {
    const vagas = extrairVagas(msg.getPlainBody());
    total += vagas.length;
    vagas.forEach(v => { idsUnicos[v.id] = true; });
    const data = Utilities.formatDate(msg.getDate(), Session.getScriptTimeZone(), "dd/MM/yyyy");
    Logger.log("- " + data + " | " + msg.getSubject() + " | vagas: " + vagas.length);
    vagas.forEach(v => {
      if (!v.completa) incompletas++;
      Logger.log("    " + v.id + " | " + v.cargo + " | " + v.empresa + " | " + v.local + (v.completa ? "" : "  <-- INCOMPLETA"));
    });
  });

  const unicas = Object.keys(idsUnicos).length;
  Logger.log("Total de vagas extraídas: " + total + " (incompletas: " + incompletas + ")");
  Logger.log("IDs únicos: " + unicas + " | repetidas entre e-mails: " + (total - unicas));
  Logger.log("Modo teste: nada foi escrito na planilha nem alterado no Gmail.");
}

// ---------------------------------------------------------------------------
// FASE 1: ler os alertas, gravar as vagas novas, marcar os e-mails e registrar no Log.
// As quatro funções abaixo só diferem em dois interruptores:
//   dryRun            true = só mostra o que faria; false = grava, marca e registra no Log
//   incluirProcessados true = lê também os e-mails já marcados "Vagas/Processado"

// Modo teste: mostra o que seria gravado. Não escreve nada, não marca e-mails, não mexe no Log.
function testarGravacao() {
  processarAlertas({ dryRun: true, incluirProcessados: false });
}

// Só a leitura dos alertas (o gatilho diário usa rodadaDiaria, em rodada.js, que também faz a triagem):
// lê os e-mails ainda não marcados, grava as vagas novas, marca os e-mails e registra uma linha no Log.
function executarFase1() {
  processarAlertas({ dryRun: false, incluirProcessados: false });
}

// Use depois de mudar filtros na Config: relê também os e-mails já marcados.
// Vagas que já estão na planilha (ou no Arquivo) não duplicam. Esta é a versão de teste.
function testarReavaliacao() {
  processarAlertas({ dryRun: true, incluirProcessados: true });
}

// Igual à anterior, mas grava de verdade.
function reavaliarTodos() {
  processarAlertas({ dryRun: false, incluirProcessados: true });
}

// Se algo der errado numa execução de verdade, o erro vai para o Log (e a função falha de novo,
// para o Google avisar). No modo teste só falha.
function processarAlertas(opcoes) {
  try {
    return processarAlertasSemTratarErro(opcoes);
  } catch (erro) {
    if (!opcoes.dryRun) {
      try {
        registrarLog({ "Data e hora": new Date(), "Erros": "ERRO: " + String(erro.message).slice(0, 300) });
      } catch (erroDoLog) {
        // se nem o Log funcionar, o erro original continua sendo o que importa
      }
    }
    throw erro;
  }
}

function processarAlertasSemTratarErro(opcoes) {
  const dryRun = opcoes.dryRun;
  const cfg = lerConfig();
  const { consulta, conversas } = buscarAlertas(cfg, cfg.dias, 100, opcoes.incluirProcessados);

  // Lê cada e-mail. Uma conversa só é marcada como processada se TODOS os e-mails dela
  // tiveram vagas reconhecidas e completas; senão fica sem marcador para você ver.
  const itens = [];
  const conversasParaMarcar = [];
  let totalDeEmails = 0;
  let emailsSemVagas = 0;
  conversas.forEach(conversa => {
    let tudoCerto = true;
    conversa.getMessages().forEach(msg => {
      totalDeEmails++;
      const vagas = extrairVagas(msg.getPlainBody());
      vagas.forEach(vaga => itens.push({ vaga: vaga, data: msg.getDate() }));
      if (vagas.length === 0) emailsSemVagas++;
      if (vagas.length === 0 || vagas.some(v => !v.completa)) tudoCerto = false;
    });
    if (tudoCerto) conversasParaMarcar.push(conversa);
  });
  // Do e-mail mais antigo para o mais novo: a primeira aparição de uma vaga vira a "Data captura".
  itens.sort((a, b) => a.data - b.data);

  const { aba, col, totalColunas } = abrirVagas();
  const existentes = lerExistentesDeTodas(); // Vagas + Arquivo
  const { novas, descartadas, contagem, locaisCortados } = classificarVagas(itens, existentes, cfg);

  const avisos = [];
  if (emailsSemVagas > 0) avisos.push(emailsSemVagas + " e-mail(s) sem vagas reconhecidas (não marcados)");
  if (contagem.incompletas > 0) avisos.push(contagem.incompletas + " vaga(s) incompleta(s) (e-mail não marcado)");

  Logger.log((dryRun ? "[MODO TESTE] " : "") + "Busca no Gmail: " + consulta);
  Logger.log("E-mails lidos: " + totalDeEmails + " | Vagas extraídas: " + contagem.extraidas);
  Logger.log("  repetidas entre e-mails: " + contagem.repetidas);
  Logger.log("  já na planilha (mesmo ID): " + contagem.jaNaPlanilha);
  Logger.log("  duplicadas por empresa+cargo: " + contagem.duplicadasEmpresaCargo);
  Logger.log("  cortadas por palavra proibida: " + contagem.cortadasPalavra + " | por local: " + contagem.cortadasLocal);
  Logger.log("  incompletas: " + contagem.incompletas);
  Logger.log("  " + (dryRun ? "SERIAM GRAVADAS" : "GRAVADAS") + ": " + contagem.gravadas);
  if (locaisCortados.length > 0) Logger.log("Locais cortados: " + locaisCortados.join("; "));
  if (avisos.length > 0) Logger.log("Avisos: " + avisos.join("; "));

  Logger.log("Vagas novas (" + novas.length + "):");
  novas.forEach(n => {
    const dia = Utilities.formatDate(n.data, Session.getScriptTimeZone(), "dd/MM/yyyy");
    Logger.log("  + " + n.vaga.id + " | " + n.vaga.cargo + " | " + n.vaga.empresa + " | " + n.vaga.local + " | captura " + dia);
  });
  Logger.log("Descartadas que merecem atenção (" + descartadas.length + "):");
  descartadas.forEach(d => Logger.log("  - " + d));
  Logger.log("Conversas que seriam/foram marcadas como " + cfg.marcador + ": " + conversasParaMarcar.length + " de " + conversas.length);

  if (dryRun) {
    Logger.log("Modo teste: nada foi escrito na planilha, nenhum e-mail foi marcado e o Log não foi alterado.");
    return contagem;
  }

  // 1) grava as vagas, 2) marca os e-mails (só depois de gravar com sucesso), 3) registra no Log
  if (novas.length > 0) {
    const primeiraLinha = gravarVagas(aba, col, totalColunas, novas, enderecosDosPesos());
    Logger.log("Gravadas " + novas.length + " linhas na aba Vagas, a partir da linha " + primeiraLinha + ".");
  } else {
    Logger.log("Nada novo para gravar.");
  }
  marcarComoProcessadas(conversasParaMarcar, cfg.marcador);
  registrarLog(montarRegistroDoLog(contagem, totalDeEmails, locaisCortados, avisos, new Date()));
  Logger.log("Marcadas " + conversasParaMarcar.length + " conversas e registrada 1 linha no Log.");
  return contagem;
}

// ---------------------------------------------------------------------------
// ARQUIVO: tira da aba Vagas as linhas Descartada, Encerrada e Não passou, sem perder a memória.

// Modo teste: lista as linhas que seriam movidas. Não move nada.
function testarArquivamento() {
  moverParaArquivo(true);
}

// Move as linhas Descartada, Encerrada e Não passou para a aba Arquivo. Rode quando quiser limpar a Vagas.
function arquivarEncerradas() {
  moverParaArquivo(false);
}

// ---------------------------------------------------------------------------
// FASE 2 (passo 2.2): triagem das vagas com o modelo.

// Modo teste: mostra o plano e a estimativa, faz UMA chamada real com o primeiro lote de vagas
// e mostra o que o modelo respondeu. NÃO grava nada na planilha. Custa uma fração de centavo.
function testarTriagem() {
  triarVagas({ teste: true });
}

// Triagem de verdade: manda as vagas "Nova" sem notas ao modelo (respeitando os tetos da aba Config)
// e grava Trilha, Salário, Fit, Escopo, Empresa, Motivo e Gap. O Status não muda.
function executarTriagem() {
  triarVagas({ teste: false });
}

// PASSO 2.3 (modo teste): reavalia, sem gravar, até 5 vagas em que você colou a descrição.
function testarAprofundamento() {
  triarVagas({ teste: true, comDescricao: true });
}

// Reavalia com a descrição colada e grava. É o mesmo que o menu Pipeline > Aprofundar triagem.
function aprofundarTriagem() {
  triarVagas({ teste: false, comDescricao: true });
}

// ---------------------------------------------------------------------------
// FASE 2 (passo 2.1): teste da chamada ao modelo.

// Texto e formato de resposta SÓ deste teste (a triagem de verdade, do passo 2.2, terá os dela).
const SISTEMA_DO_TESTE = "Você ajuda a triar vagas de emprego. Para cada vaga recebida, estime a senioridade " +
  "provável pelo título e devolva apenas o JSON pedido. Seja breve.";
const ESQUEMA_DO_TESTE = {
  type: "object",
  properties: {
    itens: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          senioridade: { type: "string", enum: ["junior", "pleno", "senior", "gestao", "outro"] },
          comentario: { type: "string" },
        },
        required: ["id", "senioridade", "comentario"],
        additionalProperties: false,
      },
    },
  },
  required: ["itens"],
  additionalProperties: false,
};

// Envia 2 vagas "Nova" sem notas ao modelo e mostra no log a resposta, os tokens e o custo.
// NÃO escreve nada na planilha. Gasta uma fração de centavo.
function testarApi() {
  const cfgApi = lerConfigDaApi();
  const vagas = lerVagasParaTriagem(2);
  if (vagas.length === 0) {
    Logger.log("Não há vagas Nova sem notas para testar.");
    return;
  }

  const mensagem = "Vagas:\n" + JSON.stringify(vagas.map(v => ({ id: v.id, cargo: v.cargo, empresa: v.empresa, local: v.local })));
  Logger.log("Modelo: " + cfgApi.modeloDaApi + " | max_tokens: " + cfgApi.maxTokensDeSaida);
  Logger.log("Gasto de hoje antes da chamada: US$ " + gastoDeHoje().toFixed(6) + " (teto US$ " + cfgApi.tetoDiario.toFixed(2) + ")");

  const r = chamarClaude(cfgApi, SISTEMA_DO_TESTE, mensagem, ESQUEMA_DO_TESTE);

  Logger.log("Resposta do modelo (" + r.parada + "): " + r.texto);
  const itens = JSON.parse(r.texto).itens;
  const idsEnviados = vagas.map(v => v.id).sort().join(",");
  const idsRecebidos = itens.map(i => i.id).sort().join(",");
  Logger.log("Vagas enviadas: " + vagas.length + " | itens recebidos: " + itens.length + " | IDs conferem: " + (idsEnviados === idsRecebidos));
  Logger.log("Tokens: entrada " + (r.uso.input_tokens || 0) + ", saída " + (r.uso.output_tokens || 0) +
    ", cache escrito " + (r.uso.cache_creation_input_tokens || 0) + ", cache lido " + (r.uso.cache_read_input_tokens || 0));
  Logger.log("Custo desta chamada: US$ " + r.custo.toFixed(6) + " | gasto de hoje: US$ " + gastoDeHoje().toFixed(6));
  Logger.log("Teste da API: nada foi escrito na planilha.");
}
