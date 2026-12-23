// WEB APP PESSOAL, tela Configurações, parte 2 (passo 9.4): pesos do score, tetos do score e o
// "Quando usar" de cada trilha, todos na aba Config. Grava só nas células que a triagem e a fórmula do
// Score já leem (pesos na coluna B, logo abaixo de "Pesos do score"; tetos na coluna B, achados pelo
// rótulo; trilhas na coluna E, abaixo de "Trilhas da triagem"). Os NOMES das trilhas não mudam por aqui:
// eles estão gravados nas vagas e citados nas Regras próprias do Perfil.
// Mudar um peso ou teto recalcula o Score de todas as vagas, porque o Score é uma fórmula da planilha.
// Depende de web.js, webPerfil.js (conferirTextoDaTela, guardarVersaoDoPerfil), config.js e planilha/filtroSuspenso.js.

const NOMES_DOS_PESOS = ["Salário", "Fit", "Escopo", "Empresa"];
const LIMITE_DO_QUANDO_USAR = 600;

// Como cada teto aparece na tela.
const TEXTO_DOS_TETOS = {
  nivel1: "Escopo 1 (diretor ou head)",
  nivel2: "Escopo 2 (lead, coordenação, gestão de pessoas)",
  nivel3: "Escopo 3 (pede 8 anos ou mais)",
  fitBaixo: "Fit 1 ou 2 (pouco encaixe)",
};

// "30" ou 2.5 -> texto para o histórico e para a página.
function percentualParaTela(fracao) {
  return Math.round(Number(fracao) * 10000) / 100;
}

// Linhas da aba Config -> o que a tela mostra. O que não for achado vai em "faltando" (a tela avisa,
// não quebra). Função pura: não lê a planilha.
function montarConfigParaWeb(linhas) {
  const faltando = [];

  const inicio = linhas.findIndex(l => l[0] === "Pesos do score");
  const pesos = [];
  NOMES_DOS_PESOS.forEach((nome, k) => {
    const linha = inicio === -1 ? null : linhas[inicio + 1 + k];
    if (!linha || linha[0] !== nome || typeof linha[1] !== "number") { faltando.push("Peso " + nome); return; }
    pesos.push({ nome: nome, pct: percentualParaTela(linha[1]) });
  });

  const tetos = [];
  Object.keys(ROTULOS_DOS_TETOS).forEach(chave => {
    const linha = linhas.find(l => l[0] === ROTULOS_DOS_TETOS[chave]);
    if (!linha) { faltando.push(ROTULOS_DOS_TETOS[chave]); return; }
    tetos.push({
      chave: chave, nome: TEXTO_DOS_TETOS[chave],
      valor: typeof linha[1] === "number" ? linha[1] : null, // vazio = sem limite
      ajuda: textoDaCelula(linha[2]),
    });
  });

  const cabecalho = linhas.findIndex(l => l[3] === "Trilhas da triagem");
  const trilhas = cabecalho === -1 ? [] : linhas.slice(cabecalho + 1)
    .map(l => ({ nome: textoDaCelula(l[3]), quando: textoDoPerfil(l[4]) }))
    .filter(t => t.nome !== "");
  if (cabecalho === -1 || trilhas.length === 0) faltando.push("Trilhas da triagem");

  // As duas listas de filtro ficam à parte: se faltarem, só aquele cartão avisa (veja webListas.js).
  return { pesos: pesos, tetos: tetos, trilhas: trilhas, faltando: faltando, listas: montarListasParaWeb(linhas) };
}

// Dois números iguais, ou dois textos iguais. Usado para conferir o que o Google guardou.
function valoresIguais(a, b) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-9;
  return textoDaCelula(a) === textoDaCelula(b);
}

// Pesos e tetos que a página mandou -> o que mudou. Lança erro em português se algo estiver errado.
// pedido = { pesos: { "Salário": 30, ... }, tetos: { nivel1: 2.5, nivel3: null, ... } }
// Cada alteração: { campo, linha, coluna, antes, depois, textoAntes, textoDepois }.
// Função pura: não lê nem grava na planilha.
function planejarPontuacao(linhas, pedido) {
  if (!pedido || typeof pedido.pesos !== "object" || !pedido.pesos || typeof pedido.tetos !== "object" || !pedido.tetos) {
    throw new Error("A página não mandou os pesos e os tetos.");
  }
  const atual = montarConfigParaWeb(linhas);
  if (atual.faltando.some(f => f !== "Trilhas da triagem")) {
    throw new Error("Faltam linhas na aba Config: " + atual.faltando.filter(f => f !== "Trilhas da triagem").join(", ") + ".");
  }
  const inicio = linhas.findIndex(l => l[0] === "Pesos do score");
  const alteracoes = [];

  // Pesos: de 0 a 100, com até 2 casas, somando 100.
  let soma = 0;
  const novosPesos = NOMES_DOS_PESOS.map(nome => {
    const v = pedido.pesos[nome];
    if (typeof v !== "number" || !isFinite(v) || v < 0 || v > 100) {
      throw new Error('O peso de "' + nome + '" precisa ser um número de 0 a 100.');
    }
    const pct = Math.round(v * 100) / 100;
    soma += pct;
    return pct;
  });
  if (Math.abs(soma - 100) > 0.001) {
    throw new Error("Os pesos somam " + (Math.round(soma * 100) / 100) + "%. Eles precisam somar 100%.");
  }
  NOMES_DOS_PESOS.forEach((nome, k) => {
    const antes = linhas[inicio + 1 + k][1];
    const depois = Math.round(novosPesos[k] * 100) / 10000; // 30 -> 0,3
    if (!valoresIguais(antes, depois)) {
      alteracoes.push({ campo: "Config · peso " + nome, linha: inicio + 2 + k, coluna: 2, antes: antes, depois: depois,
        textoAntes: percentualParaTela(antes) + "%", textoDepois: novosPesos[k] + "%" });
    }
  });

  // Tetos: vazio (sem limite) ou um número de 1 a 5.
  atual.tetos.forEach(t => {
    if (!(t.chave in pedido.tetos)) throw new Error('Faltou o teto "' + t.nome + '".');
    const v = pedido.tetos[t.chave];
    let depois;
    if (v === null || v === "") {
      depois = "";
    } else if (typeof v === "number" && isFinite(v) && v >= 1 && v <= 5) {
      depois = Math.round(v * 100) / 100;
    } else {
      throw new Error('O teto "' + t.nome + '" precisa ser um número de 1 a 5, ou ficar vazio (sem limite).');
    }
    const rotulo = ROTULOS_DOS_TETOS[t.chave];
    const indice = linhas.findIndex(l => l[0] === rotulo);
    const antes = typeof linhas[indice][1] === "number" ? linhas[indice][1] : "";
    if (!valoresIguais(antes, depois)) {
      const comoTexto = (x) => x === "" ? "(sem limite)" : String(x).replace(".", ",");
      alteracoes.push({ campo: "Config · " + rotulo.toLowerCase(), linha: indice + 1, coluna: 2, antes: antes, depois: depois,
        textoAntes: comoTexto(antes), textoDepois: comoTexto(depois) });
    }
  });
  return alteracoes;
}

// "Quando usar" de cada trilha. pedido = { trilhas: { "nome da trilha": "texto", ... } } com TODAS as trilhas
// da planilha, e nenhuma a mais: criar, renomear ou apagar trilha continua sendo feito na planilha.
function planejarTrilhas(linhas, pedido) {
  if (!pedido || typeof pedido.trilhas !== "object" || !pedido.trilhas) throw new Error("A página não mandou as trilhas.");
  const cabecalho = linhas.findIndex(l => l[3] === "Trilhas da triagem");
  if (cabecalho === -1) throw new Error('Não achei "Trilhas da triagem" (coluna D) na aba Config.');
  const existentes = montarConfigParaWeb(linhas).trilhas.map(t => t.nome);
  Object.keys(pedido.trilhas).forEach(nome => {
    if (existentes.indexOf(nome) === -1) {
      throw new Error('A trilha "' + nome + '" não existe na aba Config. Criar ou renomear trilha é feito direto na planilha.');
    }
  });
  const alteracoes = [];
  existentes.forEach(nome => {
    if (typeof pedido.trilhas[nome] !== "string") throw new Error('Faltou o texto da trilha "' + nome + '".');
    const depois = conferirTextoDaTela('Quando usar, trilha "' + nome + '"', pedido.trilhas[nome].replace(/\s*\n\s*/g, " "), true, LIMITE_DO_QUANDO_USAR);
    const indice = linhas.findIndex((l, i) => i > cabecalho && textoDaCelula(l[3]) === nome);
    const antes = textoDoPerfil(linhas[indice][4]).replace(/\s*\n\s*/g, " ");
    if (antes !== depois) {
      alteracoes.push({ campo: 'Config · trilha "' + nome + '"', linha: indice + 1, coluna: 5, antes: antes, depois: depois,
        textoAntes: antes, textoDepois: depois });
    }
  });
  return alteracoes;
}

// Grava as alterações na Config com a trava do pipeline: guarda o histórico, escreve, confere o que o
// Google guardou e, se vier diferente, desfaz tudo. Devolve a Config como ficou e o painel novo.
function gravarNaConfig(planejar) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error("O pipeline está rodando agora. Tente de novo em alguns minutos.");
  try {
    const planilha = planilhaDoWebApp();
    const aba = planilha.getSheetByName("Config");
    if (!aba) throw new Error("A planilha não tem a aba Config.");
    const alteracoes = planejar(aba.getDataRange().getValues());

    if (alteracoes.length > 0) {
      // Uma linha de histórico por alteração, exceto as que dizem registrar:false (as listas registram uma só por lista).
      guardarVersaoDoPerfil(planilha, alteracoes.filter(a => a.registrar !== false)
        .map(a => ({ campo: a.campo, antes: a.textoAntes, depois: a.textoDepois })));
      // Uma lista maior que a área da aba precisa de linhas novas, no fim (nada fica abaixo dela).
      const ultimaLinha = Math.max.apply(null, alteracoes.map(a => a.linha));
      if (ultimaLinha > aba.getMaxRows()) aba.insertRowsAfter(aba.getMaxRows(), ultimaLinha - aba.getMaxRows());
      const escrever = (campo) => comFiltroSuspenso(aba, () => {
        alteracoes.forEach(a => aba.getRange(a.linha, a.coluna).setValue(a[campo]));
      });
      escrever("depois");
      const lidas = aba.getDataRange().getValues();
      const diferentes = alteracoes.filter(a => !valoresIguais(lidas[a.linha - 1][a.coluna - 1], a.depois));
      if (diferentes.length > 0) {
        escrever("antes");
        throw new Error('O Google guardou "' + diferentes[0].campo + '" diferente do que você escreveu. Nada foi alterado.');
      }
    }
    const linhas = aba.getDataRange().getValues();
    return {
      config: montarConfigParaWeb(linhas),
      guia: montarGuiaParaWeb(linhas, linhasDaAbaParaWeb(planilha, "Perfil")),
      alterados: alteracoes.map(a => a.campo),
    };
  } finally {
    trava.releaseLock();
  }
}

// O que a página recebe ao abrir Configurações (parte 2).
function configDoWebApp() {
  const aba = planilhaDoWebApp().getSheetByName("Config");
  if (!aba) throw new Error("A planilha não tem a aba Config.");
  return montarConfigParaWeb(aba.getDataRange().getValues());
}

// Chamadas pela página.
function salvarPontuacao(pedido) { return gravarNaConfig(linhas => planejarPontuacao(linhas, pedido)); }
function salvarTrilhas(pedido) { return gravarNaConfig(linhas => planejarTrilhas(linhas, pedido)); }

// TESTE: roda no editor. Só lê. Mostra o que a tela de Configurações (parte 2) vai exibir e confere se
// salvar sem mexer em nada não alteraria nenhuma célula.
function testarConfiguracoesDaTriagem() {
  const aba = planilhaDoWebApp().getSheetByName("Config");
  if (!aba) throw new Error("A planilha não tem a aba Config.");
  const linhas = aba.getDataRange().getValues();
  const c = montarConfigParaWeb(linhas);
  Logger.log("[CONFIG] pesos: " + c.pesos.map(p => p.nome + " " + p.pct + "%").join(" · "));
  c.tetos.forEach(t => Logger.log("[CONFIG] teto " + t.nome + ": " + (t.valor === null ? "sem limite" : t.valor)));
  c.trilhas.forEach(t => Logger.log("[CONFIG] trilha " + t.nome + ": " + t.quando.length + " caracteres"));
  if (c.faltando.length > 0) Logger.log("[CONFIG] FALTAM na aba Config: " + c.faltando.join(", "));

  const pesos = {}; c.pesos.forEach(p => { pesos[p.nome] = p.pct; });
  const tetos = {}; c.tetos.forEach(t => { tetos[t.chave] = t.valor; });
  const trilhas = {}; c.trilhas.forEach(t => { trilhas[t.nome] = t.quando; });
  Logger.log("[CONFIG] palavras proibidas: " + c.listas.palavras.length + " · locais aceitos: " + c.listas.locais.length +
    (c.listas.locais.length === 0 ? " (lista vazia aceita qualquer local)" : "") + (c.listas.faltando ? " · FALTA o cabeçalho das listas" : ""));
  const mudancas = planejarPontuacao(linhas, { pesos: pesos, tetos: tetos }).length + planejarTrilhas(linhas, { trilhas: trilhas }).length +
    planejarListas(linhas, { palavras: c.listas.palavras, locais: c.listas.locais }).length;
  Logger.log("[CONFIG] regras da tela: OK, salvar sem mexer em nada alteraria " + mudancas + " célula(s)");
  return c;
}
