// Triagem das vagas com o modelo (Fase 2).
// Fluxo: escolhe as vagas -> manda em lotes ao modelo -> VALIDA cada item ->
// grava só o que passou na validação -> registra tokens e custo no Log.
// Há dois modos:
//   triagem normal: vagas "Nova" sem notas, julgadas por cargo, empresa e local;
//   aprofundamento: vagas em que você colou a descrição, reavaliadas com o texto do anúncio.
// O modelo nunca muda o Status: quem decide Seguir ou Descartada é você.

// Freios de segurança que não dependem de ajuste (os que variam ficam na aba Config).
const MAXIMO_DE_TENTATIVAS_POR_VAGA = 2;   // depois disso a vaga sai da fila
const ERROS_SEGUIDOS_PARA_PARAR = 2;       // disjuntor: 2 falhas seguidas encerram a execução
const PREFIXO_TRIAGEM_FALHOU = "Triagem falhou";
const LIMITE_DO_TEXTO = 250;               // Motivo e Gap nunca passam disto, mesmo que o modelo exagere
const PROPRIEDADE_DE_TENTATIVAS = "tentativas_triagem";
const PROPRIEDADE_DE_TENTATIVAS_COM_DESCRICAO = "tentativas_aprofundar";

// Aprofundamento (com a descrição colada na planilha)
const VAGAS_POR_CHAMADA_COM_DESCRICAO = 5; // descrições são longas: lotes menores
const LIMITE_DA_DESCRICAO = 6000;          // caracteres por vaga enviados ao modelo
const BASE_TITULO = "Título";              // valores da coluna "Base da nota"
const BASE_DESCRICAO = "Descrição";
const BASE_DESCRICAO_FALHOU = "Descrição falhou";

// ---- Funções puras (testáveis sem Google) ----

function dividirEmLotes(vagas, tamanho) {
  const lotes = [];
  for (let i = 0; i < vagas.length; i += tamanho) lotes.push(vagas.slice(i, i + tamanho));
  return lotes;
}

// Texto que vai para uma célula: sem quebras de linha, curto, e que nunca vira fórmula.
function textoSeguroParaPlanilha(texto) {
  let t = String(texto).replace(/\s+/g, " ").trim().slice(0, LIMITE_DO_TEXTO);
  if (/^[=+\-@]/.test(t)) t = " " + t; // um espaço na frente impede o Sheets de ler como fórmula
  return t;
}

// Devolve o motivo do erro de um item, ou null se o item está perfeito.
function erroDoItem(item, trilhas) {
  if (trilhas.indexOf(item.trilha) === -1) return "trilha fora da lista";
  const notas = ["salario", "fit", "escopo", "empresa"];
  for (let i = 0; i < notas.length; i++) {
    const n = item[notas[i]];
    if (!Number.isInteger(n) || n < 1 || n > 5) return "nota " + notas[i] + " inválida";
  }
  if (typeof item.motivo !== "string" || item.motivo.trim() === "") return "motivo vazio";
  if (typeof item.gap !== "string" || item.gap.trim() === "") return "gap vazio";
  return null;
}

// Confere a resposta do modelo contra as vagas que foram enviadas.
// Devolve { validos: [{vaga, valores}], falhas: [{vaga, motivo}] }.
// Um item inválido ou faltando NUNCA é gravado.
function validarLote(textoJson, vagasDoLote, trilhas) {
  const resultado = { validos: [], falhas: [] };
  let itens = null;
  try {
    const corpo = JSON.parse(textoJson);
    itens = Array.isArray(corpo.itens) ? corpo.itens : null;
  } catch (e) {
    itens = null;
  }
  if (!itens) {
    vagasDoLote.forEach(v => resultado.falhas.push({ vaga: v, motivo: "resposta sem lista de itens" }));
    return resultado;
  }

  const porId = {};
  itens.forEach(i => { if (i && i.id !== undefined) porId[String(i.id)] = i; });
  vagasDoLote.forEach(v => {
    const item = porId[v.id];
    if (!item) {
      resultado.falhas.push({ vaga: v, motivo: "o modelo não devolveu esta vaga" });
      return;
    }
    const erro = erroDoItem(item, trilhas);
    if (erro) resultado.falhas.push({ vaga: v, motivo: erro });
    else resultado.validos.push({ vaga: v, valores: item });
  });
  return resultado;
}

// No aprofundamento, a nota Empresa que a vaga já tem é mantida: o texto de um anúncio não muda quem é
// a empresa. Se a célula estiver vazia, vale a nota do modelo.
function manterNotaDaEmpresa(item) {
  const atual = item.vaga.notaEmpresa;
  if (atual === undefined || String(atual).trim() === "") return item;
  return { vaga: item.vaga, valores: Object.assign({}, item.valores, { empresa: atual }) };
}

// Atualiza o contador de tentativas: quem foi triado sai da conta; quem falhou soma 1.
// Quem chega ao máximo vai para "esgotadas" (é marcada na planilha e sai da fila).
function atualizarTentativas(tentativas, validos, falhas, maximo) {
  const novo = Object.assign({}, tentativas);
  validos.forEach(v => { delete novo[v.vaga.id]; });
  const esgotadas = [];
  falhas.forEach(f => {
    const n = (novo[f.vaga.id] || 0) + 1;
    if (n >= maximo) {
      esgotadas.push(f);
      delete novo[f.vaga.id];
    } else {
      novo[f.vaga.id] = n;
    }
  });
  return { tentativas: novo, esgotadas: esgotadas };
}

// Erros que não adianta repetir (chave errada, saldo acabou, freios acionados): a execução para na hora.
function ehErroFatal(erro) {
  if ([400, 401, 402, 403, 404].indexOf(erro.status) !== -1) return true;
  return /Teto de gasto|Triagem desligada|Falta a chave/.test(String(erro.message));
}

// Erro de conteúdo (resposta cortada, recusa, JSON ruim): não tem código HTTP e não é freio.
// Nesse caso a culpa pode ser das vagas do lote, então elas gastam uma tentativa.
function ehErroDeConteudo(erro) {
  return erro.status === undefined && !ehErroFatal(erro);
}

// Estimativa grosseira de tokens (cerca de 3 caracteres por token em português), só para o modo teste.
function estimarTokens(texto) {
  return Math.ceil(String(texto).length / 3);
}

// Frase curta para o aviso que aparece na planilha quando você usa o menu.
function resumoParaOUsuario(resumo, comDescricao) {
  if (resumo.escolhidas === 0) {
    return comDescricao
      ? "Nenhuma vaga com descrição colada para reavaliar (precisa ter Status Nova ou Seguir)."
      : "Nenhuma vaga nova sem nota.";
  }
  let frase = resumo.triadas + " vaga(s) " + (comDescricao ? "reavaliada(s)" : "triada(s)") +
    ". Custo: US$ " + resumo.custo.toFixed(4) + ".";
  if (resumo.falhas > 0) frase += " " + resumo.falhas + " com falha (veja o Log).";
  if (resumo.interrompida) frase += " Execução interrompida: " + resumo.interrompida + ".";
  const restantes = resumo.pendentes - resumo.escolhidas;
  if (restantes > 0) frase += " Ainda há " + restantes + " na fila: rode de novo.";
  return frase;
}

// ---- Tentativas guardadas entre execuções (Propriedades do script) ----

function lerTentativas(propriedade) {
  const bruto = PropertiesService.getScriptProperties().getProperty(propriedade || PROPRIEDADE_DE_TENTATIVAS);
  try { return bruto ? JSON.parse(bruto) : {}; } catch (e) { return {}; }
}

function salvarTentativas(tentativas, propriedade) {
  PropertiesService.getScriptProperties().setProperty(propriedade || PROPRIEDADE_DE_TENTATIVAS, JSON.stringify(tentativas));
}

// ---- Orquestração ----

// opcoes.teste = true: faz UMA chamada real (um lote), mostra tudo e NÃO grava nada.
// opcoes.comDescricao = true: aprofunda as vagas com descrição colada.
// opcoes.somenteId: só a vaga com este ID (a tela pede a nota de quem acabou de receber a descrição).
// Devolve um resumo { pendentes, escolhidas, triadas, falhas, custo, interrompida }.
function triarVagas(opcoes) {
  // trava: dois cliques no menu (ou menu + gatilho) não podem pagar a mesma vaga duas vezes
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error("Já existe uma triagem em andamento. Espere ela terminar.");
  try {
    return triarVagasSemTratarErro(opcoes);
  } catch (erro) {
    if (!opcoes.teste) {
      try {
        registrarLog({ "Data e hora": new Date(), "Erros": "ERRO na triagem: " + String(erro.message).slice(0, 300) });
      } catch (erroDoLog) {
        // se nem o Log funcionar, o erro original continua sendo o que importa
      }
    }
    throw erro;
  } finally {
    trava.releaseLock();
  }
}

function triarVagasSemTratarErro(opcoes) {
  const teste = opcoes.teste;
  const comDescricao = !!opcoes.comDescricao;
  const cfgApi = lerConfigDaApi();
  verificarFreios(cfgApi); // interruptor desligado ou teto do dia atingido: para antes de qualquer coisa

  const fila = comDescricao ? lerVagasParaAprofundar(Infinity) : lerVagasParaTriagem(Infinity);
  const pendentes = opcoes.somenteId ? fila.filter(v => v.id === opcoes.somenteId) : fila;
  const porChamada = comDescricao ? Math.min(cfgApi.vagasPorChamada, VAGAS_POR_CHAMADA_COM_DESCRICAO) : cfgApi.vagasPorChamada;
  let lotes = dividirEmLotes(pendentes.slice(0, cfgApi.tetoDeVagas), porChamada).slice(0, cfgApi.tetoDeChamadas);
  if (teste) lotes = lotes.slice(0, 1);
  const escolhidas = lotes.reduce((todas, lote) => todas.concat(lote), []);

  const trilhasComExplicacao = lerTrilhasDaTriagem();
  const trilhas = trilhasComExplicacao.map(t => t.nome); // os nomes que a resposta pode usar
  // com a coluna "O que mudou" na planilha, o aprofundamento pede e grava o motivo das mudanças
  const comJustificativa = comDescricao && (COLUNA_DO_QUE_MUDOU in abrirVagas().col);
  const sistema = montarSistemaDaTriagem(trilhasComExplicacao, comDescricao, lerPerfil(), comJustificativa);
  const esquema = montarEsquemaDaTriagem(trilhas, comJustificativa);
  const versao = VERSAO_DO_PROMPT + (comDescricao ? " + descrição" : "") + (comJustificativa ? " + justificativa" : "");

  const estEntrada = estimarTokens(sistema) + escolhidas.reduce((s, v) => s + estimarTokens(montarMensagemDoLote([v])), 0);
  Logger.log((teste ? "[MODO TESTE] " : "") + "Prompt: " + versao + " | modelo: " + cfgApi.modeloDaApi);
  Logger.log((comDescricao ? "Vagas com descrição para reavaliar: " : "Vagas pendentes de triagem: ") + pendentes.length +
    " | nesta execução (teto " + cfgApi.tetoDeVagas + "): " + escolhidas.length + " | chamadas planejadas: " +
    lotes.length + " (teto " + cfgApi.tetoDeChamadas + ")");
  Logger.log("Estimativa grosseira de entrada: ~" + estEntrada + " tokens (antes de cache). Gasto de hoje: US$ " +
    gastoDeHoje().toFixed(6) + " | teto do dia: US$ " + cfgApi.tetoDiario.toFixed(2));
  const resumo = { pendentes: pendentes.length, escolhidas: escolhidas.length, triadas: 0, falhas: 0, custo: 0, interrompida: null };
  if (lotes.length === 0) {
    Logger.log("Nada para triar.");
    return resumo;
  }

  const totais = { entrada: 0, saida: 0, custo: 0, enviadas: 0 };
  const validos = [];
  const falhas = [];
  const avisos = [];
  let errosSeguidos = 0;
  let motivoDaParada = null;

  for (let i = 0; i < lotes.length; i++) {
    const lote = lotes[i];
    totais.enviadas += lote.length;
    let r;
    try {
      r = chamarClaude(cfgApi, sistema, montarMensagemDoLote(lote), esquema);
    } catch (erro) {
      errosSeguidos++;
      avisos.push("chamada " + (i + 1) + ": " + String(erro.message).slice(0, 150));
      if (ehErroDeConteudo(erro)) lote.forEach(v => falhas.push({ vaga: v, motivo: String(erro.message).slice(0, 80) }));
      if (ehErroFatal(erro)) { motivoDaParada = "erro que não adianta repetir"; break; }
      if (errosSeguidos >= ERROS_SEGUIDOS_PARA_PARAR) { motivoDaParada = ERROS_SEGUIDOS_PARA_PARAR + " falhas seguidas"; break; }
      continue;
    }

    const u = r.uso;
    totais.entrada += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    totais.saida += u.output_tokens || 0;
    totais.custo += r.custo;

    const v = validarLote(r.texto, lote, trilhas);
    v.validos.forEach(x => {
      const comEmpresa = manterNotaDaEmpresa(x);
      validos.push(comJustificativa ? manterNotasSemMotivo(comEmpresa) : comEmpresa);
    });
    v.falhas.forEach(x => falhas.push(x));
    if (v.falhas.length > 0) avisos.push("chamada " + (i + 1) + ": " + v.falhas.length + " item(ns) inválido(s)");
    errosSeguidos = v.validos.length === 0 ? errosSeguidos + 1 : 0;
    if (errosSeguidos >= ERROS_SEGUIDOS_PARA_PARAR) {
      motivoDaParada = ERROS_SEGUIDOS_PARA_PARAR + " lotes seguidos sem nenhuma vaga válida";
      break;
    }
  }
  if (motivoDaParada) avisos.push("execução interrompida: " + motivoDaParada);
  resumo.falhas = falhas.length;
  resumo.custo = totais.custo;
  resumo.interrompida = motivoDaParada;
  resumo.triadas = validos.length;

  Logger.log("Resultado: " + validos.length + " triada(s) válida(s), " + falhas.length + " com falha. Tokens: entrada " +
    totais.entrada + ", saída " + totais.saida + ". Custo: US$ " + totais.custo.toFixed(6) +
    (validos.length > 0 ? " (US$ " + (totais.custo / validos.length).toFixed(6) + " por vaga)" : ""));
  validos.forEach(x => {
    const t = x.valores;
    Logger.log("  " + x.vaga.id + " | " + x.vaga.cargo + " | " + x.vaga.empresa + " -> " + t.trilha +
      " | sal " + t.salario + " fit " + t.fit + " esc " + t.escopo + " emp " + t.empresa + " | " + t.motivo + " | gap: " + t.gap);
    if (teste && comJustificativa) Logger.log("    O que mudou: " + textoDoQueMudou(x.vaga.antes, t, null, {}).split("\n").join(" | "));
  });
  falhas.forEach(f => Logger.log("  FALHA " + f.vaga.id + " | " + f.vaga.cargo + ": " + f.motivo));

  if (teste) {
    if (avisos.length > 0) Logger.log("Avisos: " + avisos.join("; "));
    Logger.log("Modo teste: 1 chamada real; nada foi escrito na planilha e o Log não foi alterado.");
    return resumo;
  }

  // Grava só o que foi validado, procurando cada vaga pelo ID (a planilha pode ter sido reordenada).
  const { aba, col } = abrirVagas();
  const gravaveis = localizarPeloId(aba, col, validos);
  if (gravaveis.sumidos.length > 0) avisos.push(gravaveis.sumidos.length + " vaga(s) não estão mais na aba Vagas; nada foi escrito para elas");
  if (gravaveis.encontrados.length > 0) {
    const hoje = diaDe(new Date());
    gravarTriagem(aba, col, gravaveis.encontrados.map(x => ({
      linha: x.vaga.linha,
      valores: {
        "Trilha": x.valores.trilha,
        "Salário (1–5)": x.valores.salario,
        "Fit (1–5)": x.valores.fit,
        "Escopo (1–5)": x.valores.escopo,
        "Empresa (1–5)": x.valores.empresa,
        "Base da nota": comDescricao ? BASE_DESCRICAO : BASE_TITULO,
        "Motivo": textoSeguroParaPlanilha(x.valores.motivo),
        "Gap / risco": textoSeguroParaPlanilha(x.valores.gap),
        "Última atualização": hoje,
      },
    })));
    if (comJustificativa) gravarOQueMudou(aba, col, gravaveis.encontrados);
  }
  resumo.triadas = gravaveis.encontrados.length;

  // Vagas com falha ficam como estavam e gastam uma tentativa.
  const propriedade = comDescricao ? PROPRIEDADE_DE_TENTATIVAS_COM_DESCRICAO : PROPRIEDADE_DE_TENTATIVAS;
  const atualizado = atualizarTentativas(lerTentativas(propriedade), validos, falhas, MAXIMO_DE_TENTATIVAS_POR_VAGA);
  const esgotadas = localizarPeloId(aba, col, atualizado.esgotadas).encontrados;
  if (esgotadas.length > 0) {
    if (comDescricao) {
      marcarAprofundamentoFalhou(aba, col, esgotadas.map(f => f.vaga.linha)); // as notas antigas ficam
    } else {
      marcarTriagemFalhou(aba, col, esgotadas.map(f => ({ linha: f.vaga.linha, motivo: f.motivo })));
    }
    avisos.push(esgotadas.length + " vaga(s) marcada(s) como falha após " + MAXIMO_DE_TENTATIVAS_POR_VAGA + " tentativas");
  }
  salvarTentativas(atualizado.tentativas, propriedade);
  if (avisos.length > 0) Logger.log("Avisos: " + avisos.join("; "));

  registrarLog({
    "Data e hora": new Date(),
    "Enviadas ao modelo": totais.enviadas,
    "Tokens de entrada": totais.entrada,
    "Tokens de saída": totais.saida,
    "Erros": avisos.join("; "),
    "Triadas": resumo.triadas,
    "Custo (US$)": Number(totais.custo.toFixed(6)),
    "Custo por vaga (US$)": resumo.triadas > 0 ? Number((totais.custo / resumo.triadas).toFixed(6)) : "",
    "Etapa": comDescricao ? "Aprofundamento" : "Triagem",
  });
  Logger.log("Gravadas as notas de " + resumo.triadas + " vaga(s) e registrada 1 linha no Log.");
  return resumo;
}
