// Chamada à API da Anthropic (o modelo Claude).
// O Apps Script não tem o SDK da Anthropic, então a chamada é HTTP direto, com UrlFetchApp.
// A chave da API fica em "Propriedades do script" (nome: ANTHROPIC_API_KEY).
// Ela nunca aparece no código, no log nem na planilha.

const URL_DA_API = "https://api.anthropic.com/v1/messages";
const VERSAO_DA_API = "2026-10-21"; // vai no cabeçalho "anthropic-version"
const PROPRIEDADE_DA_CHAVE = "ANTHROPIC_API_KEY";

// Quanto cada tipo de token custa, em relação ao preço de entrada:
// cache lido = 0,1x; cache escrito (5 minutos) = 1,25x.
const MULTIPLICADOR_CACHE_LIDO = 0.1;
const MULTIPLICADOR_CACHE_ESCRITO = 1.25;

// Lê a chave guardada nas Propriedades do script.
function lerChaveDaApi() {
  const chave = PropertiesService.getScriptProperties().getProperty(PROPRIEDADE_DA_CHAVE);
  if (!chave) {
    throw new Error('Falta a chave da API. Crie a propriedade "' + PROPRIEDADE_DA_CHAVE +
      '" em Configurações do projeto > Propriedades do script.');
  }
  return chave;
}

// Monta o corpo da chamada. cfgApi vem de lerConfigDaApi().
// - thinking desligado + esforço baixo: a tarefa é simples e não vale pagar por "raciocínio".
// - output_config.format: a resposta SEMPRE sai no formato do esquema JSON (sem JSON quebrado).
// - cache_control no bloco fixo (system): o perfil e os critérios são reaproveitados entre chamadas.
function montarCorpoDaChamada(cfgApi, textoDoSistema, mensagemDoUsuario, esquemaJson) {
  return {
    model: cfgApi.modeloDaApi,
    max_tokens: cfgApi.maxTokensDeSaida,
    thinking: { type: "disabled" },
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: esquemaJson },
    },
    system: [{ type: "text", text: textoDoSistema, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: mensagemDoUsuario }],
  };
}

// Entende a resposta HTTP da API. Devolve { texto, parada, uso, modelo } ou lança um erro claro.
// "erro.status" guarda o código HTTP, para quem chamou decidir se vale tentar de novo.
function interpretarResposta(codigoHttp, textoBruto) {
  let corpo;
  try {
    corpo = JSON.parse(textoBruto);
  } catch (e) {
    const erro = new Error("A API devolveu uma resposta que não é JSON (HTTP " + codigoHttp + ").");
    erro.status = codigoHttp;
    throw erro;
  }

  if (codigoHttp !== 200) {
    const tipo = corpo.error && corpo.error.type ? corpo.error.type : "erro";
    const mensagem = corpo.error && corpo.error.message ? String(corpo.error.message).slice(0, 300) : "";
    let dica = "";
    if (codigoHttp === 401) dica = " A chave da API é inválida ou foi apagada.";
    else if (/credit balance/i.test(mensagem)) dica = " O saldo de créditos da API acabou.";
    else if (codigoHttp === 429) dica = " Limite de requisições atingido.";
    else if (codigoHttp >= 500) dica = " A API está instável ou sobrecarregada.";
    const erro = new Error("A API respondeu HTTP " + codigoHttp + " (" + tipo + "): " + mensagem + dica);
    erro.status = codigoHttp;
    throw erro;
  }

  if (corpo.stop_reason === "refusal") {
    throw new Error("O modelo recusou a requisição (stop_reason = refusal).");
  }
  if (corpo.stop_reason === "max_tokens") {
    throw new Error("A resposta foi cortada pelo limite de tokens de saída (max_tokens); o JSON ficaria incompleto.");
  }

  // O conteúdo é uma lista de blocos: pegamos só os de texto, pelo tipo e não pela posição.
  const texto = (corpo.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  return { texto: texto, parada: corpo.stop_reason, uso: corpo.usage || {}, modelo: corpo.model };
}

// Custo em dólares de UMA chamada, a partir do uso de tokens e dos preços da aba Config.
function custoDaChamada(uso, cfgApi) {
  const porToken = (precoPorMilhao) => precoPorMilhao / 1000000;
  const entrada = (uso.input_tokens || 0) * porToken(cfgApi.precoEntrada);
  const escrito = (uso.cache_creation_input_tokens || 0) * porToken(cfgApi.precoEntrada) * MULTIPLICADOR_CACHE_ESCRITO;
  const lido = (uso.cache_read_input_tokens || 0) * porToken(cfgApi.precoEntrada) * MULTIPLICADOR_CACHE_LIDO;
  const saida = (uso.output_tokens || 0) * porToken(cfgApi.precoSaida);
  return entrada + escrito + lido + saida;
}

// ---- Gasto do dia (freio de segurança) ----
// O total fica em Propriedades do script, uma chave por dia ("gasto:2026-11-24").
// Se alguém apagar o Log, o freio continua funcionando.

function chaveDoGastoDeHoje() {
  return "gasto:" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
}

function gastoDeHoje() {
  return Number(PropertiesService.getScriptProperties().getProperty(chaveDoGastoDeHoje())) || 0;
}

function somarAoGastoDeHoje(custo) {
  const propriedades = PropertiesService.getScriptProperties();
  propriedades.setProperty(chaveDoGastoDeHoje(), String(gastoDeHoje() + custo));
}

// Para antes de gastar qualquer coisa se a triagem estiver desligada ou o teto do dia já foi atingido.
function verificarFreios(cfgApi) {
  if (!cfgApi.triagemLigada) {
    throw new Error('Triagem desligada: na aba Config, "Triagem ligada" está diferente de Sim.');
  }
  const gasto = gastoDeHoje();
  if (gasto >= cfgApi.tetoDiario) {
    throw new Error("Teto de gasto do dia atingido: US$ " + gasto.toFixed(4) +
      " de US$ " + cfgApi.tetoDiario.toFixed(2) + ". Nada foi enviado ao modelo.");
  }
}

// Faz UMA chamada ao modelo. Devolve { texto, parada, uso, modelo, custo }.
// Passa pelos freios antes e soma o custo ao gasto do dia depois.
function chamarClaude(cfgApi, textoDoSistema, mensagemDoUsuario, esquemaJson) {
  verificarFreios(cfgApi);
  const chave = lerChaveDaApi();

  const resposta = UrlFetchApp.fetch(URL_DA_API, {
    method: "post",
    contentType: "application/json",
    headers: { "x-api-key": chave, "anthropic-version": VERSAO_DA_API },
    payload: JSON.stringify(montarCorpoDaChamada(cfgApi, textoDoSistema, mensagemDoUsuario, esquemaJson)),
    muteHttpExceptions: true, // para ler o corpo do erro em vez de o Apps Script lançar uma exceção genérica
  });

  const resultado = interpretarResposta(resposta.getResponseCode(), resposta.getContentText());
  resultado.custo = custoDaChamada(resultado.uso, cfgApi);
  somarAoGastoDeHoje(resultado.custo);
  return resultado;
}
