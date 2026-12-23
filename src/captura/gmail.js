// Linhas que o LinkedIn põe entre o local e o link da vaga (às vezes uma, às vezes duas, às vezes nenhuma).
// Elas não fazem parte de cargo, empresa nem local, então o código as ignora.
const LINHAS_EXTRAS = [
  /^Esta empresa está contratando/i,
  /^\d+\s+conex(ão|ões)\b/i,
  /^\d+\s+ex-/i, // "2 ex-alunos da instituição de ensino", "1 ex-funcionário da empresa"
  /^Recrutando/i,
  /^Candidate-se/i,
  /^Candidatura/i,
  /^Seja um dos primeiros/i,
  /^Promovida/i,
];

// Faixa salarial que o LinkedIn às vezes põe logo abaixo do local ("R$ 2,5 mil-R$ 3 mil por mês").
// Ela vai para "Faixa divulgada" e não conta como uma das 3 linhas (cargo, empresa, local).
const LINHA_DE_SALARIO = /^(R\$|US\$|\$|€|£)\s?\d/;

// Linhas de abertura do e-mail. Se uma delas aparecer como cargo, empresa ou local, algo deu errado.
const LINHAS_DE_ABERTURA = [/^Seu alerta de vaga/i, /vagas? novas? correspondem/i];

// Busca no Gmail os e-mails do remetente dos alertas, dos últimos "dias" dias.
// Só lê: não muda nada no Gmail. Por padrão pula as conversas que já têm o marcador
// "Vagas/Processado" (já lidas e gravadas); com incluirProcessados = true lê todas.
// Devolve a consulta usada, as conversas e a lista de mensagens.
function buscarAlertas(cfg, dias, limiteDeConversas, incluirProcessados) {
  let consulta = "from:" + cfg.remetente + " newer_than:" + dias + "d";
  if (!incluirProcessados) consulta += " -label:" + termoDeBuscaDoMarcador(cfg.marcador);
  const conversas = GmailApp.search(consulta, 0, limiteDeConversas);
  const mensagens = [];
  conversas.forEach(c => c.getMessages().forEach(m => mensagens.push(m)));
  return { consulta, conversas, mensagens };
}

// Recebe o texto de um e-mail e devolve a lista de vagas que ele contém.
// Cada vaga aparece assim no e-mail:
//   Cargo
//   Empresa
//   Local
//   Faixa salarial (só em algumas vagas, ex.: "R$ 2,5 mil-R$ 3 mil por mês")
//   (linha vazia, e uma ou duas linhas extras, como "5 conexões" - ou nada disso)
//   Visualizar vaga: https://www.linkedin.com/comm/jobs/view/NÚMERO/...
// O código acha cada linha "Visualizar vaga:", sobe pulando as linhas extras e
// pega as 3 linhas seguintes (local, empresa, cargo). Se algo não bater com esse
// padrão, marca a vaga como INCOMPLETA para você ver no log, em vez de gravar errado.
function extrairVagas(texto) {
  const linhas = texto.split("\n").map(l => l.trim()); // mantém as linhas vazias de propósito
  const vagas = [];
  const idsVistos = {}; // a mesma vaga pode aparecer duas vezes no mesmo e-mail

  linhas.forEach((linha, i) => {
    const achou = linha.match(/^Visualizar vaga:\s*https?:\/\/www\.linkedin\.com\/comm\/jobs\/view\/(\d+)/);
    if (!achou) return;

    const id = achou[1];
    if (idsVistos[id]) return;
    idsVistos[id] = true;

    const acima = [];
    let faixa = "";
    let coladas = true; // as 3 linhas devem ser vizinhas, sem linha vazia ou extra no meio
    for (let j = i - 1; j >= 0 && acima.length < 3; j--) {
      const l = linhas[j];
      if (l.startsWith("Visualizar vaga:") || l.startsWith("http") || l.startsWith("---")) break; // chegou em outra vaga
      const ehExtra = l === "" || LINHAS_EXTRAS.some(re => re.test(l));
      if (ehExtra) {
        if (acima.length > 0) coladas = false;
        continue;
      }
      if (acima.length === 0 && !faixa && LINHA_DE_SALARIO.test(l)) { // fica logo abaixo do local
        faixa = l.replace(/\s+/g, " ");
        continue;
      }
      acima.push(l.replace(/\s+/g, " ")); // tira espaços duplos
    }
    const [local, empresa, cargo] = acima;
    const pareceAbertura = acima.some(c => LINHAS_DE_ABERTURA.some(re => re.test(c)));

    vagas.push({
      id: id,
      cargo: cargo,
      empresa: empresa,
      local: local,
      faixa: faixa,
      link: "https://www.linkedin.com/jobs/view/" + id + "/", // link limpo, sem rastreamento
      completa: acima.length === 3 && coladas && !pareceAbertura,
    });
  });

  return vagas;
}
