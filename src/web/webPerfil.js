// WEB APP PESSOAL, tela Configurações: ler e editar pela página os mesmos campos da aba Perfil.
// Não existe cópia: a página lê e grava direto na coluna B da aba Perfil, a mesma que a triagem
// lê (lerPerfil, em config.js). A página só muda o TEXTO; os nomes dos campos (coluna A) nunca mudam.
// Antes de cada gravação, o texto antigo vai para a aba "Histórico de configurações", para poder voltar atrás.
// Depende de web.js (textoDaCelula, planilhaDoWebApp, linhasDaAbaParaWeb, montarGuiaParaWeb)
// e de planilha/filtroSuspenso.js (comFiltroSuspenso).

// Os campos que a triagem lê (lerPerfil). Só "Regras próprias" pode ficar vazio.
const CAMPOS_DO_PERFIL = [
  { campo: "Quem você é", obrigatorio: true },
  { campo: "Resumo do perfil", obrigatorio: true },
  { campo: "Cargos-alvo e níveis", obrigatorio: true },
  { campo: "Faixas salariais", obrigatorio: true },
  { campo: "Nota de fit", obrigatorio: true },
  { campo: "Nota de escopo", obrigatorio: true },
  { campo: "Nota de empresa", obrigatorio: true },
  { campo: "Regras próprias", obrigatorio: false },
];
const LIMITE_DO_TEXTO_DO_PERFIL = 4000;
const ABA_DE_VERSOES_DO_PERFIL = "Histórico de configurações";

// Quebra de linha igual em qualquer origem, sem espaços nas pontas.
function textoDoPerfil(valor) {
  return textoDaCelula(valor).replace(/\r\n?/g, "\n");
}

// Linhas da aba Perfil -> o que a página mostra. Campo que não existir na aba vai em "faltando"
// (a página avisa) em vez de derrubar a tela. Função pura: não lê a planilha.
function montarPerfilParaWeb(linhas) {
  const campos = [];
  const faltando = [];
  CAMPOS_DO_PERFIL.forEach(c => {
    const linha = linhas.find(l => textoDaCelula(l[0]) === c.campo);
    if (!linha) { faltando.push(c.campo); return; }
    campos.push({ campo: c.campo, obrigatorio: c.obrigatorio, texto: textoDoPerfil(linha[1]), ajuda: textoDaCelula(linha[2]) });
  });
  return { campos: campos, faltando: faltando };
}

// Confere um texto que a tela vai gravar e devolve o texto limpo. Se algo estiver errado, lança um erro
// em português que cita o campo. Vale para todo texto que vai para a IA (Perfil e trilhas).
function conferirTextoDaTela(rotulo, texto, obrigatorio, limite) {
  const depois = textoDoPerfil(texto);
  if (obrigatorio && depois === "") throw new Error('Preencha "' + rotulo + '": a triagem precisa dele.');
  if (depois.length > limite) {
    throw new Error('"' + rotulo + '" tem ' + depois.length + " caracteres; o máximo é " + limite + ".");
  }
  // Este texto vai para a API da IA. Um e-mail é o erro mais provável e é fácil de pegar.
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(depois)) {
    throw new Error('"' + rotulo + '" parece ter um e-mail. Este texto vai para a IA: tire dados de contato.');
  }
  // Texto que começa assim o Google trataria como conta, e não como texto.
  if (/^[=+@]|^-[\d(.,]/.test(depois)) {
    throw new Error('"' + rotulo + '" não pode começar com = + @ nem com "-" colado a um número. Comece com uma palavra.');
  }
  return depois;
}

// Confere os textos que a página mandou e diz o que mudou. Se algo estiver errado, lança um erro
// em português que cita o campo. Função pura: não lê nem grava na planilha.
// textos = { "Quem você é": "...", ... } com TODOS os campos de CAMPOS_DO_PERFIL.
function planejarSalvarPerfil(linhas, textos) {
  if (!textos || typeof textos !== "object") throw new Error("A página não mandou os textos.");
  const alteracoes = [];
  CAMPOS_DO_PERFIL.forEach(c => {
    if (typeof textos[c.campo] !== "string") throw new Error('Faltou o campo "' + c.campo + '".');
    const depois = conferirTextoDaTela(c.campo, textos[c.campo], c.obrigatorio, LIMITE_DO_TEXTO_DO_PERFIL);
    const indice = linhas.findIndex(l => textoDaCelula(l[0]) === c.campo);
    if (indice === -1) throw new Error('Não achei o campo "' + c.campo + '" na aba Perfil.');
    const antes = textoDoPerfil(linhas[indice][1]);
    if (antes !== depois) alteracoes.push({ campo: c.campo, linha: indice + 1, antes: antes, depois: depois });
  });
  return alteracoes;
}

// Cria (se preciso) a aba "Histórico de configurações" e acrescenta o que mudou: quando, campo, texto antigo e novo.
function guardarVersaoDoPerfil(planilha, alteracoes) {
  let aba = planilha.getSheetByName(ABA_DE_VERSOES_DO_PERFIL);
  if (!aba) {
    aba = planilha.insertSheet(ABA_DE_VERSOES_DO_PERFIL);
    aba.getRange(1, 1, 1, 4).setValues([["Quando", "Campo", "Texto anterior", "Texto novo"]]).setFontWeight("bold");
    aba.setFrozenRows(1);
    aba.setColumnWidths(1, 1, 130);
    aba.setColumnWidths(2, 1, 160);
    aba.setColumnWidths(3, 2, 420);
  }
  const quando = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
  const faixa = aba.getRange(aba.getLastRow() + 1, 1, alteracoes.length, 4);
  faixa.setNumberFormat("@"); // tudo como texto: um texto antigo nunca vira conta
  faixa.setValues(alteracoes.map(a => [quando, a.campo, a.antes, a.depois]));
  faixa.setWrap(true).setVerticalAlignment("top");
}

// O que a página recebe ao abrir Configurações.
function perfilDoWebApp() {
  const planilha = planilhaDoWebApp();
  const aba = planilha.getSheetByName("Perfil");
  if (!aba) throw new Error("A planilha não tem a aba Perfil.");
  return montarPerfilParaWeb(aba.getDataRange().getValues());
}

// Chamada pela página. pedido = { textos: { campo: texto, ... } }. Com a trava do pipeline, para não
// trocar o Perfil no meio de uma triagem. Devolve o Perfil como ficou e o painel "Como ler a nota" novo.
function salvarPerfil(pedido) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error("O pipeline está rodando agora. Tente de novo em alguns minutos.");
  try {
    const planilha = planilhaDoWebApp();
    const aba = planilha.getSheetByName("Perfil");
    if (!aba) throw new Error("A planilha não tem a aba Perfil.");
    const alteracoes = planejarSalvarPerfil(aba.getDataRange().getValues(), pedido && pedido.textos);

    if (alteracoes.length > 0) {
      guardarVersaoDoPerfil(planilha, alteracoes);
      comFiltroSuspenso(aba, () => {
        alteracoes.forEach(a => aba.getRange(a.linha, 2).setValue(a.depois));
      });
      // Conferência: se o Google guardou algo diferente do que a página mandou, volta tudo e avisa.
      const lidas = aba.getDataRange().getValues();
      const diferentes = alteracoes.filter(a => textoDoPerfil(lidas[a.linha - 1][1]) !== a.depois);
      if (diferentes.length > 0) {
        comFiltroSuspenso(aba, () => { alteracoes.forEach(a => aba.getRange(a.linha, 2).setValue(a.antes)); });
        throw new Error('O Google guardou "' + diferentes[0].campo + '" diferente do que você escreveu. Nada foi alterado.');
      }
    }

    return {
      perfil: montarPerfilParaWeb(aba.getDataRange().getValues()),
      guia: montarGuiaParaWeb(linhasDaAbaParaWeb(planilha, "Config"), linhasDaAbaParaWeb(planilha, "Perfil")),
      alterados: alteracoes.map(a => a.campo),
    };
  } finally {
    trava.releaseLock();
  }
}

// TESTE: roda no editor. Só lê. Confere se o Perfil de hoje passaria nas regras da tela de Configurações
// (campos achados, nada vazio, sem e-mail, no limite de tamanho) e mostra o tamanho de cada campo no Log.
function testarConfiguracoes() {
  const aba = planilhaDoWebApp().getSheetByName("Perfil");
  if (!aba) throw new Error("A planilha não tem a aba Perfil.");
  const linhas = aba.getDataRange().getValues();
  const perfil = montarPerfilParaWeb(linhas);
  perfil.campos.forEach(c => Logger.log("[CONFIG] " + c.campo + ": " + c.texto.length + " caracteres" + (c.texto === "" ? " (vazio)" : "")));
  if (perfil.faltando.length > 0) Logger.log("[CONFIG] FALTAM na aba Perfil: " + perfil.faltando.join(", "));

  const textos = {};
  perfil.campos.forEach(c => { textos[c.campo] = c.texto; });
  const mudancas = perfil.faltando.length > 0 ? null : planejarSalvarPerfil(linhas, textos);
  Logger.log("[CONFIG] regras da tela: " + (mudancas === null ? "não deu para conferir" : "OK, o Perfil de hoje passa e salvar sem mexer em nada não alteraria " + mudancas.length + " campo(s)"));
  return perfil;
}
