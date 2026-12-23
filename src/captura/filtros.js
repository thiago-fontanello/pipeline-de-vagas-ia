// Regras de decisão da Fase 1. Tudo aqui é código puro: nenhuma chamada de IA, nenhum custo de tokens.

// Tira acentos e maiúsculas: "Júnior" vira "junior". Todas as comparações passam por aqui.
function normalizar(texto) {
  return String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// Empresa + cargo, sem acento, maiúscula nem pontuação.
// Duas vagas com a mesma chave são tratadas como a mesma vaga (o LinkedIn republica vagas com ID novo).
function chaveEmpresaCargo(empresa, cargo) {
  const limpar = (t) => normalizar(t).replace(/[^a-z0-9]+/g, " ").trim();
  return limpar(empresa) + "|" + limpar(cargo);
}

// Devolve a palavra proibida que aparece no título, ou null se não houver nenhuma.
// Vale como palavra inteira: "obra" corta "Engenheiro de Obra", mas não corta "Cobrança".
function palavraProibidaNoTitulo(cargo, palavras) {
  const titulo = normalizar(cargo);
  const achada = palavras.find(p => {
    const palavra = normalizar(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9])" + palavra + "([^a-z0-9]|$)").test(titulo);
  });
  return achada || null;
}

// true se o local NÃO bate com nenhum dos locais aceitos. Basta o texto estar contido:
// "São Paulo" aceita "São Paulo e Região". Lista vazia = aceita tudo.
function localNaoAceito(local, aceitos) {
  if (aceitos.length === 0) return false;
  const l = normalizar(local);
  return !aceitos.some(a => l.includes(normalizar(a)));
}

// Decide o destino de cada vaga extraída dos e-mails.
// itens: [{ vaga, data }] em ordem do e-mail mais antigo para o mais novo.
// existentes: { ids: Set, chaves: Set } do que já está na planilha.
// cfg: { palavrasProibidas, locaisAceitos }.
// Cada vaga cai em UM destino, então as contagens sempre fecham:
// extraídas = incompletas + repetidas + já na planilha + empresa+cargo + cortadas + gravadas.
function classificarVagas(itens, existentes, cfg) {
  const contagem = {
    extraidas: 0, incompletas: 0, repetidas: 0, jaNaPlanilha: 0,
    duplicadasEmpresaCargo: 0, cortadasPalavra: 0, cortadasLocal: 0, gravadas: 0,
  };
  const novas = [];
  // Só as descartadas que merecem sua atenção. "Repetida entre e-mails" e "já na planilha" são
  // muitas e normais, então só entram na contagem.
  const descartadas = [];
  const locaisCortados = new Set(); // cidades cortadas pelo filtro de local, para você decidir se acrescenta na Config
  const idsDaRodada = new Set();
  const chavesGravadas = new Set();

  itens.forEach(({ vaga: v, data }) => {
    contagem.extraidas++;
    const descricao = v.id + " | " + v.cargo + " | " + v.empresa + " | " + v.local;

    if (!v.completa) {
      contagem.incompletas++;
      descartadas.push("INCOMPLETA (formato desconhecido): " + descricao);
      return;
    }
    if (idsDaRodada.has(v.id)) { contagem.repetidas++; return; }
    idsDaRodada.add(v.id);

    if (existentes.ids.has(v.id)) { contagem.jaNaPlanilha++; return; }
    const chave = chaveEmpresaCargo(v.empresa, v.cargo);
    if (existentes.chaves.has(chave) || chavesGravadas.has(chave)) {
      contagem.duplicadasEmpresaCargo++;
      descartadas.push("duplicada por empresa+cargo: " + descricao);
      return;
    }
    const proibida = palavraProibidaNoTitulo(v.cargo, cfg.palavrasProibidas);
    if (proibida) {
      contagem.cortadasPalavra++;
      descartadas.push('cortada, palavra proibida "' + proibida + '": ' + descricao);
      return;
    }
    if (localNaoAceito(v.local, cfg.locaisAceitos)) {
      contagem.cortadasLocal++;
      locaisCortados.add(v.local);
      descartadas.push("cortada, local não aceito: " + descricao);
      return;
    }

    chavesGravadas.add(chave);
    novas.push({ vaga: v, data: data });
    contagem.gravadas++;
  });

  return { novas, descartadas, contagem, locaisCortados: Array.from(locaisCortados).sort() };
}

// "Vagas/Processado" -> "Vagas-Processado": é assim que o Gmail escreve o nome de um marcador numa busca.
function termoDeBuscaDoMarcador(marcador) {
  return String(marcador).trim().replace(/[\/\s]+/g, "-");
}

// Números das linhas da planilha cujo Status está em statusAlvo.
// "dados" são as linhas de dados (sem o cabeçalho) e a primeira delas é a linha "primeiraLinha".
function linhasParaArquivar(dados, indiceDoStatus, statusAlvo, primeiraLinha) {
  const linhas = [];
  dados.forEach((linha, i) => {
    if (statusAlvo.indexOf(String(linha[indiceDoStatus]).trim()) !== -1) linhas.push(primeiraLinha + i);
  });
  return linhas;
}

// Junta linhas vizinhas em blocos: [35, 36, 37, 40] -> [{inicio: 35, quantidade: 3}, {inicio: 40, quantidade: 1}]
function agruparEmBlocos(linhas) {
  const blocos = [];
  linhas.forEach(n => {
    const ultimo = blocos[blocos.length - 1];
    if (ultimo && n === ultimo.inicio + ultimo.quantidade) ultimo.quantidade++;
    else blocos.push({ inicio: n, quantidade: 1 });
  });
  return blocos;
}

// Monta a linha do Log (as chaves são os nomes das colunas da aba Log).
// "Duplicadas" soma os três tipos de duplicada, para que
// extraídas = duplicadas + cortadas + incompletas + gravadas.
function montarRegistroDoLog(contagem, totalDeEmails, locaisCortados, avisos, agora) {
  return {
    "Data e hora": agora,
    "E-mails lidos": totalDeEmails,
    "Vagas extraídas": contagem.extraidas,
    "Duplicadas": contagem.repetidas + contagem.jaNaPlanilha + contagem.duplicadasEmpresaCargo,
    "Cortadas por filtro": contagem.cortadasPalavra + contagem.cortadasLocal,
    "Gravadas": contagem.gravadas,
    "Enviadas ao modelo": 0, // a Fase 2 preenche
    "Tokens de entrada": 0,
    "Tokens de saída": 0,
    "Erros": avisos.join("; "),
    "Incompletas": contagem.incompletas,
    "Locais cortados": locaisCortados.join("; "),
  };
}
