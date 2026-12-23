// RODADA DIÁRIA (passo 2.4): a função que o gatilho da manhã chama.
// Faz em sequência: 1) lê os alertas e grava as vagas novas; 2) atualiza as aplicações pelos e-mails
// de processos; 3) avisa as aplicações sem resposta; 4) tria as vagas sem nota; 5) aprofunda descrições
// que você colou e não rodou pelo menu.
// Se uma etapa falhar, as outras rodam mesmo assim. No fim, a execução termina com ERRO,
// e é esse erro que faz o Google avisar você por e-mail.

// Uso normal (gatilho diário). Não receba parâmetros aqui: o gatilho envia um objeto próprio.
function rodadaDiaria() {
  executarRodada(false);
}

// Modo teste: não grava na planilha nem marca e-mails, mas faz chamadas reais ao modelo.
function testarRodadaDiaria() {
  executarRodada(true);
}

// Diz se o resultado de uma triagem merece aviso. Devolve a frase do problema, ou null.
// Uma falha isolada, com outras vagas avaliadas, fica só no Log: a próxima rodada tenta de novo.
function problemaDaTriagem(resumo) {
  if (resumo.interrompida) return "execução interrompida (" + resumo.interrompida + "), veja o Log";
  if (resumo.escolhidas > 0 && resumo.triadas === 0) {
    return "nenhuma das " + resumo.escolhidas + " vaga(s) enviada(s) foi avaliada, veja o Log";
  }
  return null;
}

// desligar o modelo na Config é uma escolha sua, não um problema
function modeloDesligado() {
  if (lerConfigDaApi().triagemLigada) return false;
  Logger.log('Etapa pulada: "Triagem ligada" está diferente de Sim na aba Config.');
  return true;
}

function etapaDeTriagem(teste, comDescricao) {
  if (modeloDesligado()) return null;
  return problemaDaTriagem(triarVagas({ teste: teste, comDescricao: comDescricao }));
}

function etapaDeAcompanhamento(teste) {
  if (modeloDesligado()) return null;
  const resumo = atualizarAplicacoes({ teste: teste });
  if (resumo.interrompida) return "execução interrompida (" + resumo.interrompida + "), veja o Log";
  if (resumo.enviados > 0 && resumo.classificados === 0) {
    return "nenhum dos " + resumo.enviados + " e-mail(s) enviado(s) foi classificado, veja o Log";
  }
  return null;
}

function executarRodada(teste) {
  const etapas = [
    { nome: "Leitura dos alertas", fazer: () => { processarAlertas({ dryRun: teste, incluirProcessados: false }); return null; } },
    // antes da triagem: se o teto de gasto apertar, os e-mails de processos vêm primeiro
    { nome: "Acompanhamento", fazer: () => etapaDeAcompanhamento(teste) },
    // logo depois do acompanhamento, para já contar os e-mails que acabaram de entrar (não usa o modelo)
    { nome: "Sem resposta", fazer: () => { avisarSemResposta({ teste: teste }); return null; } },
    { nome: "Triagem", fazer: () => etapaDeTriagem(teste, false) },
    { nome: "Aprofundamento", fazer: () => etapaDeTriagem(teste, true) },
  ];

  const problemas = [];
  etapas.forEach(etapa => {
    Logger.log("=== " + etapa.nome + " ===");
    try {
      const problema = etapa.fazer();
      if (problema) problemas.push(etapa.nome + ": " + problema);
    } catch (erro) {
      problemas.push(etapa.nome + ": " + erro.message);
    }
  });

  if (problemas.length > 0) {
    throw new Error("Rodada diária com problema(s). " + problemas.join(" | "));
  }
  Logger.log("Rodada diária concluída sem problemas.");
}
