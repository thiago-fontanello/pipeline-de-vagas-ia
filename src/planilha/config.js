// Lê a aba "Config" da planilha e devolve os valores num objeto simples.
// Procura cada valor pelo RÓTULO da coluna A (e não pela posição da linha),
// assim você pode inserir linhas na Config sem quebrar o código.
function lerConfig() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config");
  const linhas = aba.getDataRange().getValues(); // matriz: cada item é uma linha

  const valorDe = (rotulo) => {
    const linha = linhas.find(l => l[0] === rotulo);
    if (!linha) throw new Error('Não achei o rótulo "' + rotulo + '" na aba Config.');
    return linha[1];
  };

  // As duas listas ficam logo abaixo do cabeçalho "Palavras proibidas no título" | "Locais aceitos".
  // Cada uma vai até onde houver células preenchidas; células vazias são ignoradas.
  const cabecalhoDasListas = linhas.findIndex(l => l[0] === "Palavras proibidas no título");
  if (cabecalhoDasListas === -1) {
    throw new Error('Não achei o cabeçalho "Palavras proibidas no título" na aba Config.');
  }
  const abaixo = linhas.slice(cabecalhoDasListas + 1);
  const lista = (coluna) => abaixo.map(l => String(l[coluna]).trim()).filter(texto => texto !== "");

  return {
    remetente: valorDe("Remetente dos alertas"),
    marcador: valorDe("Marcador do Gmail"),
    dias: Number(valorDe("Dias de e-mail a buscar")),
    palavrasProibidas: lista(0),
    locaisAceitos: lista(1),
  };
}

// Endereços das 4 células de peso (ex.: "Config!$B$4"), para usar dentro da fórmula do Score.
// Os pesos ficam logo abaixo do cabeçalho "Pesos do score", na ordem Salário, Fit, Escopo, Empresa.
function enderecosDosPesos() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config");
  const linhas = aba.getDataRange().getValues();
  const inicio = linhas.findIndex(l => l[0] === "Pesos do score");
  if (inicio === -1) throw new Error('Não achei o cabeçalho "Pesos do score" na aba Config.');

  const rotulos = ["Salário", "Fit", "Escopo", "Empresa"];
  const enderecos = rotulos.map((rotulo, k) => {
    const linha = linhas[inicio + 1 + k];
    if (!linha || linha[0] !== rotulo) {
      throw new Error('Esperava "' + rotulo + '" logo abaixo de "Pesos do score" na aba Config.');
    }
    return "Config!$B$" + (inicio + 2 + k); // +2: índice começa em 0 e a planilha, em 1
  });
  const pesos = { salario: enderecos[0], fit: enderecos[1], escopo: enderecos[2], empresa: enderecos[3] };
  pesos.tetos = enderecosDosTetos(linhas);
  return pesos;
}

// Tetos do Score (opcionais): o valor máximo que uma vaga pode ter em certas condições.
// Cada um é uma linha da Config achada pelo rótulo; se a linha não existir, o teto não vale.
const ROTULOS_DOS_TETOS = {
  nivel1: "Teto do score: nível 1",
  nivel2: "Teto do score: nível 2",
  nivel3: "Teto do score: nível 3",
  fitBaixo: "Teto do score: fit 1 ou 2",
};

function enderecosDosTetos(linhas) {
  const tetos = {};
  Object.keys(ROTULOS_DOS_TETOS).forEach(chave => {
    const i = linhas.findIndex(l => l[0] === ROTULOS_DOS_TETOS[chave]);
    if (i !== -1) tetos[chave] = "Config!$B$" + (i + 1);
  });
  return tetos;
}

// Valores dos tetos do Score que estão preenchidos na Config.
function lerValoresDosTetos() {
  const linhas = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config").getDataRange().getValues();
  const tetos = {};
  Object.keys(ROTULOS_DOS_TETOS).forEach(chave => {
    const linha = linhas.find(l => l[0] === ROTULOS_DOS_TETOS[chave]);
    if (linha && typeof linha[1] === "number") tetos[chave] = linha[1];
  });
  return tetos;
}

// Lê as trilhas que o modelo pode escolher, na aba Config, abaixo do cabeçalho "Trilhas da triagem":
// coluna D = nome da trilha; coluna E = quando usar (vai para o modelo). Você pode editar à vontade.
// Devolve [{ nome, quando }].
function lerTrilhasDaTriagem() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config");
  const linhas = aba.getDataRange().getValues();
  const cabecalho = linhas.findIndex(l => l[3] === "Trilhas da triagem");
  if (cabecalho === -1) throw new Error('Não achei o cabeçalho "Trilhas da triagem" (coluna D) na aba Config.');
  const texto = (v) => String(v === undefined ? "" : v).trim();
  const trilhas = linhas.slice(cabecalho + 1)
    .map(l => ({ nome: texto(l[3]), quando: texto(l[4]) }))
    .filter(t => t.nome !== "");
  if (trilhas.length === 0) throw new Error("A lista de trilhas da aba Config está vazia.");
  return trilhas;
}

// Listas do acompanhamento das aplicações, na aba Config, a partir do cabeçalho
// "Empresa (como está na Vagas)": coluna F = empresa; G = outros nomes ou domínios, separados por ";";
// H = domínios das plataformas de recrutamento.
function lerConfigDoAcompanhamento() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config");
  const linhas = aba.getDataRange().getValues();
  const cabecalho = linhas.findIndex(l => l[5] === "Empresa (como está na Vagas)");
  if (cabecalho === -1) {
    throw new Error('Não achei o cabeçalho "Empresa (como está na Vagas)" (coluna F) na aba Config.');
  }
  const texto = (v) => String(v === undefined ? "" : v).trim();
  const abaixo = linhas.slice(cabecalho + 1);
  return {
    apelidos: abaixo.filter(l => texto(l[5]) !== "").map(l => ({
      empresa: texto(l[5]),
      outros: texto(l[6]).split(";").map(o => o.trim()).filter(o => o !== ""),
    })),
    plataformas: abaixo.map(l => texto(l[7]).toLowerCase()).filter(p => p !== ""),
  };
}

// Nomes que são apagados do texto de um e-mail antes de ele ir ao modelo (aba Config, separados por ";").
// Sem essa lista preenchida, nada é enviado.
function lerNomesARemover() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config");
  const linha = aba.getDataRange().getValues().find(l => l[0] === "Nomes a remover dos e-mails");
  const nomes = linha ? String(linha[1]).split(";").map(n => n.trim()).filter(n => n !== "") : [];
  if (nomes.length === 0) {
    throw new Error('Preencha "Nomes a remover dos e-mails" na aba Config antes de enviar e-mails ao modelo.');
  }
  return nomes;
}

// Depois de quantos dias sem e-mail uma aplicação ganha aviso (aba Config).
function lerDiasSemResposta() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config");
  const linha = aba.getDataRange().getValues().find(l => l[0] === "Dias sem resposta para avisar");
  const dias = linha ? Number(linha[1]) : NaN;
  if (!Number.isInteger(dias) || dias < 1) {
    throw new Error('Preencha "Dias sem resposta para avisar" na aba Config com um número inteiro a partir de 1.');
  }
  return dias;
}

// Lê a aba Perfil: a parte pessoal do texto enviado ao modelo. Coluna A = nome do campo (não mude),
// coluna B = o seu texto. Só "Regras próprias" pode ficar vazio (uma regra por linha).
// A calibração usa o mesmo formato em outra aba, passando o nome dela.
function lerPerfil(nomeDaAba) {
  const nome = nomeDaAba || "Perfil";
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!aba) throw new Error('Não achei a aba "' + nome + '".');
  const linhas = aba.getDataRange().getValues();
  const textoDe = (campo) => {
    const linha = linhas.find(l => String(l[0]).trim() === campo);
    if (!linha) throw new Error('Não achei o campo "' + campo + '" na aba ' + nome + '.');
    return String(linha[1]).trim();
  };
  const obrigatorio = (campo) => {
    const texto = textoDe(campo);
    if (texto === "") throw new Error('Preencha "' + campo + '" na aba ' + nome + ' antes de rodar a triagem.');
    return texto;
  };
  return {
    quem: obrigatorio("Quem você é"),
    resumo: obrigatorio("Resumo do perfil"),
    alvo: obrigatorio("Cargos-alvo e níveis"),
    salario: obrigatorio("Faixas salariais"),
    fit: obrigatorio("Nota de fit"),
    escopo: obrigatorio("Nota de escopo"),
    empresa: obrigatorio("Nota de empresa"),
    regras: textoDe("Regras próprias").split("\n").map(r => r.trim().replace(/^-\s*/, "")).filter(r => r !== ""),
  };
}

// Lê da aba Config os controles da triagem com o modelo (modelo, preços e tetos de gasto).
// É uma função à parte de lerConfig() para a Fase 1 (só leitura de e-mails) nunca depender destes valores.
function lerConfigDaApi() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config");
  const linhas = aba.getDataRange().getValues();

  const valorDe = (rotulo) => {
    const linha = linhas.find(l => l[0] === rotulo);
    if (!linha) throw new Error('Não achei o rótulo "' + rotulo + '" na aba Config.');
    return linha[1];
  };
  const numeroDe = (rotulo) => {
    const n = Number(valorDe(rotulo));
    if (isNaN(n) || n < 0) throw new Error('O valor de "' + rotulo + '" na aba Config precisa ser um número.');
    return n;
  };

  return {
    modeloDaApi: String(valorDe("Modelo da API")).trim(),
    triagemLigada: normalizar(valorDe("Triagem ligada")) === "sim",
    precoEntrada: numeroDe("Preço de entrada (US$ por milhão de tokens)"),
    precoSaida: numeroDe("Preço de saída (US$ por milhão de tokens)"),
    tetoDiario: numeroDe("Teto de gasto por dia (US$)"),
    tetoDeVagas: numeroDe("Teto de vagas por execução"),
    tetoDeChamadas: numeroDe("Teto de chamadas por execução"),
    vagasPorChamada: numeroDe("Vagas por chamada"),
    maxTokensDeSaida: numeroDe("Máximo de tokens de saída por chamada"),
  };
}
