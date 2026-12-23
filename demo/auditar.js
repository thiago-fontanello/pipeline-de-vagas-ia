// AUDITORIA da demonstração: confere que nada real foi parar nos dados fictícios nem na página montada.
// Uso:  node demo/montar.js && node demo/auditar.js
//
// O que procura: (1) nomes de empresas reais; (2) dados pessoais; (3) e-mail e endereço que não sejam
// de exemplo; (4) valores em R$; (5) Salário e Currículo dentro dos dados fictícios.
//
// Os itens (1) e (2) dependem de uma lista que fica SÓ no computador de quem roda, nunca no repositório:
//   - o arquivo indicado na variável de ambiente AUDITORIA_LOCAL, ou
//   - demo/auditoria-local.txt (está no .gitignore).
// Formato, uma linha por termo:  tipo|termo   (tipo = marca, empresa ou pessoal). Veja auditoria-local.exemplo.txt.
// Sem essa lista, a auditoria ainda confere e-mails, endereços e R$, e avisa que ficou incompleta.
// Sai com erro (código 1) se achar qualquer coisa.

const fs = require('fs');
const path = require('path');

function lerListaLocal() {
  const caminho = process.env.AUDITORIA_LOCAL || path.join(__dirname, 'auditoria-local.txt');
  const termos = { marca: [], empresa: [], pessoal: [] };
  if (!fs.existsSync(caminho)) return { termos, arquivo: null };
  fs.readFileSync(caminho, 'utf8').split(/\r?\n/).forEach(linha => {
    const [tipo, ...resto] = linha.split('|');
    const termo = resto.join('|').trim().toLowerCase();
    if (termos[tipo] && termo.length >= 3) termos[tipo].push(termo);
  });
  return { termos, arquivo: caminho };
}

// Padrões genéricos de dado pessoal que não dependem de quem roda.
const PADROES_PESSOAIS = ['gmail.com', 'linkedin.com/in'];

const Dados = require('./dados-ficticios.js');
const estado = Dados.criar(new Date(2026, 11, 21));
const problemas = [];

// O que a demonstração mostra, em texto: os dados e o servidor falso (a página montada tem o mesmo conteúdo).
const textoDosDados = JSON.stringify(estado).toLowerCase();
const fontes = {
  'dados-ficticios.js': fs.readFileSync(path.join(__dirname, 'dados-ficticios.js'), 'utf8').toLowerCase(),
  'servidor-falso.js': fs.readFileSync(path.join(__dirname, 'servidor-falso.js'), 'utf8').toLowerCase(),
};
const pagina = path.join(__dirname, 'dist', 'index.html');
if (fs.existsSync(pagina)) fontes['dist/index.html'] = fs.readFileSync(pagina, 'utf8').toLowerCase();
const publicada = path.join(__dirname, '..', 'docs', 'index.html');
if (fs.existsSync(publicada)) fontes['docs/index.html'] = fs.readFileSync(publicada, 'utf8').toLowerCase();

const lista = lerListaLocal();
const proibidas = lista.termos.marca.concat(lista.termos.empresa);
const pessoais = PADROES_PESSOAIS.concat(lista.termos.pessoal);
// Palavra inteira (sem letra ou número colado), ignorando maiúscula e acento.
const semAcento = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const aparece = (texto, termo) => {
  const t = semAcento(termo.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^a-z0-9])' + t + '([^a-z0-9]|$)').test(semAcento(texto));
};

Object.keys(fontes).concat(['dados (estado montado)']).forEach(nome => {
  const texto = nome === 'dados (estado montado)' ? textoDosDados : fontes[nome];
  proibidas.forEach(termo => { if (aparece(texto, termo)) problemas.push(nome + ': nome de empresa real? "' + termo + '"'); });
  pessoais.forEach(termo => { if (texto.includes(termo)) problemas.push(nome + ': dado pessoal "' + termo + '"'); });
  (texto.match(/[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || []).forEach(e => problemas.push(nome + ': e-mail "' + e + '"'));
  if (/r\$\s?\d/.test(texto)) problemas.push(nome + ': valor em R$');
});
// Endereços: só exemplo.com.br e domínios .example
(textoDosDados.match(/https?:\/\/[^\s"']+/g) || []).forEach(u => { if (!/^https?:\/\/exemplo\.com\.br\//.test(u)) problemas.push('dados: endereço fora do exemplo: ' + u); });
estado.vagas.forEach(v => {
  if (/sal[aá]rio|curr[ií]culo|\bcv\b/i.test(JSON.stringify([v.motivo, v.queMudou, v.cargo, v.proxima]))) problemas.push('vaga com Salário/Currículo no texto: ' + v.id);
});
Object.values(estado.eventos).flat().forEach(e => { if (e.de && !/\.example$/.test(e.de)) problemas.push('remetente fora do padrão .example: ' + e.de); });
if (/sal[aá]rio|curr[ií]culo/i.test(JSON.stringify([estado.perfil, estado.trilhas, estado.listas]))) problemas.push('Salário ou Currículo no perfil, trilhas ou listas');

console.log('Fontes olhadas: ' + Object.keys(fontes).join(', ') + ' + estado montado');
if (lista.arquivo) {
  console.log('Lista local: ' + lista.arquivo + ' (' + proibidas.length + ' nomes de empresa/marca, ' + lista.termos.pessoal.length + ' termos pessoais)');
} else {
  console.log('ATENÇÃO: sem lista local (AUDITORIA_LOCAL ou demo/auditoria-local.txt). Empresas reais e termos pessoais NÃO foram conferidos.');
}
if (problemas.length) {
  console.error('\nPROBLEMAS (' + problemas.length + '):\n- ' + problemas.join('\n- '));
  process.exit(1);
}
console.log('\nAuditoria OK' + (lista.arquivo ? '' : ' (incompleta: faltou a lista local)') + ': nenhum e-mail, endereço ou valor em R$ fora do exemplo' + (lista.arquivo ? ', nenhuma empresa real e nenhum dado pessoal' : '') + '.');
