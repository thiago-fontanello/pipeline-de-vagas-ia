// ACOMPANHAMENTO DAS APLICAÇÕES (Fase 4), passo 4.1: achar os e-mails de processo seletivo e
// ligar cada um à vaga certa. Só código, nenhuma chamada de IA.
// Neste passo nada é escrito: nem na planilha, nem no Gmail.
//
// Um e-mail é reconhecido quando:
//   1) o remetente é a empresa (um domínio da aba Config, ou o nome dela se não houver domínio), ou
//      é uma plataforma de recrutamento (Gupy, Greenhouse...) e o e-mail cita a empresa;
//   2) fala de processo seletivo (isso tira, por exemplo, e-mails de compra de uma loja que também contrata);
//   3) chegou no dia da sua aplicação ou depois.

const STATUS_ACOMPANHADOS = ["Aplicada", "Em processo"];
const DIAS_DE_BUSCA_SEM_DATA = 30;   // usado quando alguma aplicação está sem "Data aplicação"
const MAXIMO_DE_DIAS_DE_BUSCA = 60;
const MAXIMO_DE_CONVERSAS = 100;
const TERMOS_DE_PROCESSO = ["candidat", "vaga", "processo seletivo", "entrevista", "recrutamento", "teste online",
  "application", "applying", "interview", "recruit", "hiring", "career", "talent", "assessment"];

// ---- Funções puras (testáveis sem Google) ----

// "Acme Shop (Grupo Acme)" -> "acme shop" | "ZZ Inc." -> "zz" | "Exemplo Brasil" -> "exemplo"
function nomeBaseDaEmpresa(empresa) {
  const semParenteses = String(empresa || "").replace(/\([^)]*\)/g, " ");
  return soPalavras(semParenteses).replace(/( (inc|ltda|s a|brasil|brazil))+$/, "");
}

// Texto sem acento, maiúscula nem pontuação, com um espaço entre as palavras.
function soPalavras(texto) {
  return normalizar(texto).replace(/[^a-z0-9]+/g, " ").trim();
}

// O nome aparece como palavra inteira? ("zz" aparece em "ZZ Inc.", mas não em "pizza")
function contemNome(texto, nome) {
  return (" " + soPalavras(texto) + " ").indexOf(" " + nome + " ") !== -1;
}

function ehDoDominio(dominio, base) {
  return dominio === base || dominio.endsWith("." + base);
}

// Junta o nome da empresa com o que está na Config. Entrada com ponto é domínio; sem ponto, é outro nome.
// apelidos: [{ empresa, outros: ["AE", "acme-express.com"] }]
function identificadoresDaEmpresa(empresa, apelidos) {
  const base = nomeBaseDaEmpresa(empresa);
  const nomes = [base];
  const dominios = [];
  apelidos.filter(a => nomeBaseDaEmpresa(a.empresa) === base).forEach(a => {
    a.outros.forEach(outro => {
      const texto = String(outro).trim().toLowerCase();
      if (texto.indexOf(".") !== -1 && texto.indexOf(" ") === -1) dominios.push(texto);
      else if (soPalavras(texto) !== "") nomes.push(soPalavras(texto));
    });
  });
  return { nomes: nomes.filter((n, i) => n !== "" && nomes.indexOf(n) === i), dominios: dominios };
}

// 'Acme Careers <no-reply@mail.acme.com>' -> { nome, endereco, dominio }
function lerRemetente(de) {
  const m = String(de).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const nome = m ? m[1].trim() : "";
  const endereco = (m ? m[2] : String(de)).trim().toLowerCase();
  return { nome: nome, endereco: endereco, dominio: endereco.split("@")[1] || "" };
}

// Com domínio na Config, só o domínio vale (evita confundir os e-mails da loja com os do recrutamento).
// Sem domínio, vale o nome no endereço (parte inteira) ou no nome de quem enviou.
function remetenteEhDaEmpresa(remetente, ids) {
  if (ids.dominios.length > 0) return ids.dominios.some(d => ehDoDominio(remetente.dominio, d));
  const partes = remetente.dominio.split(".");
  return ids.nomes.some(n => partes.indexOf(n.replace(/ /g, "")) !== -1 || contemNome(remetente.nome, n));
}

function falaDeProcesso(texto) {
  const t = " " + soPalavras(texto);
  return TERMOS_DE_PROCESSO.some(termo => t.indexOf(" " + termo) !== -1); // vale o começo da palavra
}

// Célula de data (data de verdade ou texto "dd/mm/aaaa") -> Date à meia-noite, ou null.
function dataDaCelula(valor) {
  if (valor instanceof Date) return diaDe(valor);
  const m = String(valor).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
}

function selecionarAplicacoes(dados, col) {
  const texto = (v) => String(v).trim();
  const aplicacoes = [];
  dados.forEach((l, i) => {
    if (STATUS_ACOMPANHADOS.indexOf(texto(l[col["Status"]])) === -1 || texto(l[col["Empresa"]]) === "") return;
    aplicacoes.push({
      linha: i + 2,
      id: texto(l[col["ID"]]) || "linha-" + (i + 2),
      empresa: texto(l[col["Empresa"]]),
      cargo: texto(l[col["Cargo"]]),
      desde: dataDaCelula(l[col["Data aplicação"]]),
    });
  });
  return aplicacoes;
}

// Quantos dias de e-mail buscar: desde a aplicação mais antiga.
function diasDeBusca(aplicacoes, hoje) {
  const dias = aplicacoes.map(a =>
    a.desde ? Math.round((diaDe(hoje) - a.desde) / 86400000) + 1 : DIAS_DE_BUSCA_SEM_DATA);
  return Math.min(MAXIMO_DE_DIAS_DE_BUSCA, Math.max(1, Math.max.apply(null, dias)));
}

// Busca do Gmail: só e-mails das empresas ou das plataformas, para não ler a caixa inteira.
function montarBuscaDeProcessos(aplicacoes, cfg, dias, remetenteDosAlertas) {
  const termos = [];
  const juntar = (t) => { if (termos.indexOf(t) === -1) termos.push(t); };
  aplicacoes.forEach(a => {
    const ids = identificadoresDaEmpresa(a.empresa, cfg.apelidos);
    (ids.dominios.length > 0 ? ids.dominios : ids.nomes)
      .forEach(t => juntar(t.indexOf(" ") === -1 ? "from:" + t : 'from:"' + t + '"'));
  });
  cfg.plataformas.forEach(p => juntar("from:" + p));
  return "newer_than:" + dias + "d -from:" + remetenteDosAlertas + " {" + termos.join(" ") + "}";
}

// Decide o que é um e-mail. email: { de, assunto, texto, data }
// Devolve { situacao: "ligado" | "ambíguo" | "ignorado", vagas: [...], motivo }
function ligarEmailAVaga(email, aplicacoes, cfg) {
  const ignorado = (motivo) => ({ situacao: "ignorado", vagas: [], motivo: motivo });
  const remetente = lerRemetente(email.de);
  const texto = String(email.texto).replace(/https?:\/\/\S+/g, " "); // links não contam como menção
  const comIds = aplicacoes.map(a => ({ vaga: a, ids: identificadoresDaEmpresa(a.empresa, cfg.apelidos) }));

  let achadas = comIds.filter(x => remetenteEhDaEmpresa(remetente, x.ids));
  let como = "remetente da empresa";
  if (achadas.length === 0) {
    const plataforma = cfg.plataformas.find(p => ehDoDominio(remetente.dominio, p));
    if (!plataforma) return ignorado("remetente não é de empresa acompanhada nem de plataforma");
    // o nome de quem enviou e o assunto são provas mais fortes: ali valem todos os nomes
    achadas = comIds.filter(x => x.ids.nomes.some(n => contemNome(remetente.nome + " | " + email.assunto, n)));
    // no corpo vale só o nome como está na planilha: um apelido como "Ideal" também é palavra comum
    if (achadas.length === 0) achadas = comIds.filter(x => contemNome(texto, x.ids.nomes[0]));
    if (achadas.length === 0) return ignorado("plataforma " + plataforma + " sem citar empresa acompanhada");
    como = "plataforma " + plataforma + " citando a empresa";
  }

  if (!falaDeProcesso(email.assunto + " " + texto)) return ignorado(como + ", mas não fala de processo seletivo");

  const noPrazo = achadas.map(x => x.vaga).filter(v => !v.desde || diaDe(email.data) >= v.desde);
  if (noPrazo.length === 0) return ignorado(como + ", mas chegou antes da data da aplicação");
  if (noPrazo.length > 1) return { situacao: "ambíguo", vagas: noPrazo, motivo: como + ", com mais de uma vaga possível" };
  return { situacao: "ligado", vagas: noPrazo, motivo: como };
}

// ---- Leitura da planilha e do Gmail ----

function lerAplicacoes() {
  const { aba, col, totalColunas } = abrirVagas();
  if (!("Data aplicação" in col)) throw new Error('Falta a coluna "Data aplicação" na aba Vagas.');
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  return selecionarAplicacoes(aba.getRange(2, 1, ultima - 1, totalColunas).getValues(), col);
}

// Busca os e-mails e diz a que vaga cada um pertence. Só leitura.
function buscarEmailsDeProcessos() {
  const aplicacoes = lerAplicacoes();
  if (aplicacoes.length === 0) return { aplicacoes: [], busca: "", cfg: null, resultados: [] };

  const cfg = lerConfigDoAcompanhamento();
  const dias = diasDeBusca(aplicacoes, new Date());
  const busca = montarBuscaDeProcessos(aplicacoes, cfg, dias, lerConfig().remetente);
  const inicio = new Date(diaDe(new Date()).getTime() - dias * 86400000);

  const resultados = [];
  GmailApp.search(busca, 0, MAXIMO_DE_CONVERSAS).forEach(conversa => {
    conversa.getMessages().forEach(mensagem => {
      const data = mensagem.getDate();
      if (data < inicio) return; // a conversa pode ter mensagens antigas
      const email = { de: mensagem.getFrom(), assunto: mensagem.getSubject(), texto: mensagem.getPlainBody(), data: data };
      resultados.push(Object.assign({ email: email, mensagem: mensagem }, ligarEmailAVaga(email, aplicacoes, cfg)));
    });
  });
  resultados.sort((a, b) => a.email.data - b.email.data);
  return { aplicacoes: aplicacoes, busca: busca, cfg: cfg, resultados: resultados };
}

// Modo teste do passo 4.1: mostra no registro o que foi encontrado. Não escreve nada.
function testarAcompanhamento() {
  const { aplicacoes, busca, cfg, resultados } = buscarEmailsDeProcessos();
  const dia = (d) => Utilities.formatDate(d, Session.getScriptTimeZone(), "dd/MM");
  if (aplicacoes.length === 0) {
    Logger.log("[MODO TESTE] Nenhuma vaga com Status " + STATUS_ACOMPANHADOS.join(" ou ") + ".");
    return;
  }

  Logger.log("[MODO TESTE] Aplicações acompanhadas: " + aplicacoes.length);
  aplicacoes.forEach(a => {
    const ids = identificadoresDaEmpresa(a.empresa, cfg.apelidos);
    Logger.log("  " + a.empresa + " | " + a.cargo + " | desde " + (a.desde ? dia(a.desde) : "(sem data)") +
      " | nomes: " + ids.nomes.join(", ") + " | domínios: " + (ids.dominios.join(", ") || "(nenhum)"));
  });
  Logger.log("Busca no Gmail: " + busca);

  ["ligado", "ambíguo", "ignorado"].forEach(situacao => {
    const grupo = resultados.filter(r => r.situacao === situacao);
    Logger.log("--- " + situacao.toUpperCase() + ": " + grupo.length + " ---");
    grupo.forEach(r => {
      const destino = r.vagas.map(v => v.empresa + " (" + v.id + ")").join(" ou ");
      Logger.log("  " + dia(r.email.data) + " | " + r.email.de + " | " + r.email.assunto +
        (destino ? " -> " + destino : "") + " [" + r.motivo + "]");
    });
  });
  Logger.log("Modo teste: nada foi escrito na planilha nem alterado no Gmail.");
}
