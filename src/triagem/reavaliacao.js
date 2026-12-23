// REAVALIAÇÃO DAS NOTAS, para usar depois de mudar a aba Perfil, os pesos ou os tetos.
// Reavalia as vagas "Nova" e "Seguir" (com a descrição, quando você colou uma), troca as notas
// pelas novas e atualiza a fórmula do Score. Não mexe no Status nem em vagas aplicadas,
// encerradas, descartadas ou com nota "Manual".
// Pode rodar de novo sem risco: ela só repete o trabalho (e o custo, de cerca de 1 centavo).

const STATUS_PARA_REAVALIAR = ["Nova", "Seguir"];
const MAXIMO_DE_VAGAS_NA_REAVALIACAO = 200; // no lugar dos tetos por execução; o teto de gasto do dia continua valendo

// ---- Funções puras (testáveis sem Google) ----

function selecionarParaReavaliar(dados, col) {
  const texto = (v) => String(v).trim();
  const escolhidas = [];
  dados.forEach((l, i) => {
    const id = texto(l[col["ID"]]);
    if (id === "" || STATUS_PARA_REAVALIAR.indexOf(texto(l[col["Status"]])) === -1) return;
    if (texto(l[col["Base da nota"]]) === "Manual") return;
    const vaga = { linha: i + 2, id: id, cargo: l[col["Cargo"]], empresa: l[col["Empresa"]], local: l[col["Local / modelo"]],
      faixa: col["Faixa divulgada"] !== undefined ? l[col["Faixa divulgada"]] : "" };
    const descricao = texto(l[col["Job description"]]).slice(0, LIMITE_DA_DESCRICAO);
    if (descricao !== "") {
      vaga.descricao = descricao;
      vaga.notaEmpresa = l[col["Empresa (1–5)"]]; // como no aprofundamento: a nota de empresa é mantida
    }
    escolhidas.push(vaga);
  });
  return escolhidas;
}

// ---- Orquestração ----

// Grava um lote validado, procurando cada vaga pelo ID, e atualiza a fórmula do Score dessas linhas.
function gravarReavaliadas(validos, pesos) {
  const { aba, col } = abrirVagas();
  const encontrados = localizarPeloId(aba, col, validos).encontrados;
  if (encontrados.length === 0) return 0;
  const hoje = diaDe(new Date());
  gravarTriagem(aba, col, encontrados.map(x => ({
    linha: x.vaga.linha,
    valores: {
      "Trilha": x.valores.trilha,
      "Salário (1–5)": x.valores.salario,
      "Fit (1–5)": x.valores.fit,
      "Escopo (1–5)": x.valores.escopo,
      "Empresa (1–5)": x.valores.empresa,
      "Base da nota": x.vaga.descricao ? BASE_DESCRICAO : BASE_TITULO,
      "Motivo": textoSeguroParaPlanilha(x.valores.motivo),
      "Gap / risco": textoSeguroParaPlanilha(x.valores.gap),
      "Última atualização": hoje,
    },
  })));
  const sep = separadorDeArgumentos();
  comFiltroSuspenso(aba, () => {
    encontrados.forEach(x => {
      aba.getRange(x.vaga.linha, col["Score"] + 1, 1, 1).setValues([[formulaDoScore(x.vaga.linha, col, pesos, sep)]]);
      // a explicação de um aprofundamento antigo não vale para as notas novas
      if (COLUNA_DO_QUE_MUDOU in col) aba.getRange(x.vaga.linha, col[COLUNA_DO_QUE_MUDOU] + 1).setValue("");
    });
  });
  return encontrados.length;
}

function reavaliarNotas(opcoes) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error("Já existe uma execução do pipeline em andamento. Espere ela terminar.");
  try {
    const cfgApi = lerConfigDaApi();
    const perfil = lerPerfil();
    const pesos = enderecosDosPesos();
    const trilhas = lerTrilhasDaTriagem();
    const nomes = trilhas.map(t => t.nome);

    const { aba, col, totalColunas } = abrirVagas();
    const dados = aba.getLastRow() < 2 ? [] : aba.getRange(2, 1, aba.getLastRow() - 1, totalColunas).getValues();
    const todas = selecionarParaReavaliar(dados, col);
    const vagas = todas.slice(0, MAXIMO_DE_VAGAS_NA_REAVALIACAO);

    const grupos = [false, true].map(comDescricao => {
      const doGrupo = vagas.filter(v => !!v.descricao === comDescricao);
      const porChamada = comDescricao ? Math.min(cfgApi.vagasPorChamada, VAGAS_POR_CHAMADA_COM_DESCRICAO) : cfgApi.vagasPorChamada;
      return { comDescricao: comDescricao, quantidade: doGrupo.length, lotes: dividirEmLotes(doGrupo, porChamada) };
    });
    const chamadas = grupos[0].lotes.length + grupos[1].lotes.length;
    Logger.log((opcoes.teste ? "[MODO TESTE] " : "") + "Vagas " + STATUS_PARA_REAVALIAR.join(" ou ") + " a reavaliar: " +
      vagas.length + " (" + grupos[0].quantidade + " pelo título, " + grupos[1].quantidade + " com descrição) | chamadas: " + chamadas);
    Logger.log("Tetos do score ativos: " + (Object.keys(pesos.tetos).join(", ") || "nenhum"));
    if (todas.length > vagas.length) Logger.log("Ficam de fora por causa do máximo: " + (todas.length - vagas.length));
    if (opcoes.teste) {
      // estimativa a partir do que as execuções anteriores custaram por vaga
      const estimativa = grupos[0].quantidade * 0.0001 + grupos[1].quantidade * 0.0005;
      Logger.log("Custo estimado: US$ " + estimativa.toFixed(4) + ". Modo teste: nada foi enviado ao modelo nem escrito.");
      return { vagas: vagas.length, gravadas: 0 };
    }
    verificarFreios(cfgApi);

    const total = { gravadas: 0, entrada: 0, saida: 0, custo: 0, enviadas: 0 };
    const avisos = [];
    let errosSeguidos = 0;
    let parar = false;
    grupos.forEach(grupo => {
      const sistema = montarSistemaDaTriagem(trilhas, grupo.comDescricao, perfil);
      grupo.lotes.forEach(lote => {
        if (parar) return;
        total.enviadas += lote.length;
        let validos = [];
        try {
          const r = chamarClaude(cfgApi, sistema, montarMensagemDoLote(lote), montarEsquemaDaTriagem(nomes));
          total.entrada += (r.uso.input_tokens || 0) + (r.uso.cache_creation_input_tokens || 0) + (r.uso.cache_read_input_tokens || 0);
          total.saida += r.uso.output_tokens || 0;
          total.custo += r.custo;
          const v = validarLote(r.texto, lote, nomes);
          validos = v.validos.map(manterNotaDaEmpresa);
          v.falhas.forEach(f => avisos.push(f.vaga.id + ": " + f.motivo));
        } catch (erro) {
          avisos.push(String(erro.message).slice(0, 150));
          if (ehErroFatal(erro)) parar = true;
        }
        // grava a cada lote: se a execução parar no meio, o que já veio fica salvo
        if (validos.length > 0) total.gravadas += gravarReavaliadas(validos, pesos);
        errosSeguidos = validos.length === 0 ? errosSeguidos + 1 : 0;
        if (errosSeguidos >= ERROS_SEGUIDOS_PARA_PARAR) parar = true;
      });
    });
    if (parar) avisos.push("execução interrompida: rode de novo para completar");

    Logger.log("Reavaliadas e gravadas: " + total.gravadas + " de " + vagas.length + ". Custo: US$ " + total.custo.toFixed(6));
    if (avisos.length > 0) Logger.log("Avisos: " + avisos.join("; "));
    registrarLog({
      "Data e hora": new Date(),
      "Enviadas ao modelo": total.enviadas,
      "Tokens de entrada": total.entrada,
      "Tokens de saída": total.saida,
      "Erros": avisos.join("; ").slice(0, 500),
      "Triadas": total.gravadas,
      "Custo (US$)": Number(total.custo.toFixed(6)),
      "Custo por vaga (US$)": total.gravadas > 0 ? Number((total.custo / total.gravadas).toFixed(6)) : "",
      "Etapa": "Reavaliação",
    });
    return { vagas: vagas.length, gravadas: total.gravadas };
  } finally {
    trava.releaseLock();
  }
}

// Modo teste: conta o que seria reavaliado e estima o custo. Não chama o modelo nem escreve.
function testarReavaliacaoDasNotas() {
  reavaliarNotas({ teste: true });
}

// De verdade: substitui as notas das vagas Nova e Seguir.
function aplicarReavaliacaoDasNotas() {
  reavaliarNotas({ teste: false });
}
