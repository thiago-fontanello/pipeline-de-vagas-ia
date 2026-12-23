// Menu "Pipeline" na planilha: o que vale rodar na hora, sem esperar a rodada da manhã.
// A triagem das vagas novas não está aqui: elas só entram pela leitura dos alertas,
// e a rodada diária (rodada.js) já tria logo em seguida.
// O Google chama onOpen sozinho toda vez que a planilha é aberta.
// (Menus assim não aparecem no aplicativo de celular.)

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Pipeline")
    .addItem("Aprofundar triagem (descrições coladas)", "menuAprofundar")
    .addItem("Atualizar Status Email (manual)", "menuAtualizar")
    .addToUi();
}

function menuAtualizar() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  planilha.toast("Lendo os e-mails de processos. Não ordene a planilha até terminar.", "Pipeline", 30);
  try {
    let frase = resumoDaAtualizacao(atualizarAplicacoes({ teste: false }));
    const semResposta = avisarSemResposta({ teste: false });
    if (semResposta > 0) frase += " " + semResposta + " aplicação(ões) sem resposta: veja Próxima ação.";
    planilha.toast(frase, "Pipeline", 20);
  } catch (erro) {
    const ui = SpreadsheetApp.getUi();
    ui.alert("Pipeline", "Não deu certo: " + erro.message, ui.ButtonSet.OK);
  }
}

function menuAprofundar() {
  executarPeloMenu({ teste: false, comDescricao: true });
}

// Roda a triagem e mostra o resultado num aviso na própria planilha.
function executarPeloMenu(opcoes) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  planilha.toast("Enviando ao modelo. Não ordene a planilha até terminar.", "Pipeline", 30);
  try {
    const resumo = triarVagas(opcoes);
    planilha.toast(resumoParaOUsuario(resumo, opcoes.comDescricao), "Pipeline", 20);
  } catch (erro) {
    const ui = SpreadsheetApp.getUi();
    ui.alert("Pipeline", "Não deu certo: " + erro.message, ui.ButtonSet.OK);
  }
}
