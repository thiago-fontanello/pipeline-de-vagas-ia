# Pipeline de Vagas: a busca de vagas como um produto

> Projeto pessoal de Thiago Fontanello, PM. Lê os alertas de vaga que chegam ao meu Gmail, dá nota a cada uma com um modelo pequeno da Anthropic e me deixa decidir numa tela só onde vale investir esforço.

**English, in two lines:** a personal project that reads the job-alert emails I receive, scores each job with a small Claude model (the score itself is a spreadsheet formula, not an LLM answer), and gives me one screen to decide where to spend effort. The code was written with Claude Code; I defined the problem, the flow, the scoring criteria and how to evaluate it.

**▶ Animação de cerca de 1 minuto, com dados 100% fictícios.** Três vagas, três decisões: uma que já tem a descrição (seguir), uma em que a descrição sobe a nota (seguir) e uma em que ela revela um cargo de liderança (descartar por nível). Para clicar você mesmo, [abra a demonstração](https://thiago-fontanello.github.io/pipeline-de-vagas-ia/).

[![Animação da demonstração, com dados fictícios. Caso 1: vaga que já tem a descrição, marcada para seguir. Caso 2: descrição colada, a nota sobe e a tela explica por quê; seguir. Caso 3: descrição colada, a nota cai porque o cargo é de liderança; descartar por nível.](docs/demo.gif)](https://thiago-fontanello.github.io/pipeline-de-vagas-ia/)

**Em resumo**

- **Problema:** muitos alertas de vaga, muita repetição e pouco encaixe.
- **Solução:** como o LinkedIn não permite automação, o ponto de partida são os alertas que chegam por e-mail. Regra fixa em código, um modelo pequeno para dar notas, uma fórmula para o score e a decisão comigo.
- **Resultado em cerca de um mês:** 1.255 vagas em alertas, 445 avaliadas pela IA, 97 na mira, 21 candidaturas, 2 avançaram no processo.
- **Custo de IA:** menos de US$ 0,10 no período.
- **Stack:** Google Apps Script, Google Sheets, Gmail e Claude Haiku.

## O problema

Procurar emprego gera um fluxo de alertas por e-mail. Mais da metade do que chega é repetido, e pouca coisa do resto vale uma candidatura. Ler tudo à mão consome atenção, e decidir "vale ou não vale" sem critério fixo muda de um dia para o outro.

Muita ferramenta resolve isso aplicando por você em centenas de vagas. Eu quis o contrário: **aplicar menos, só às certas**.

## Por que acontecia

- **A mesma vaga volta várias vezes**, em alertas diferentes.
- **O critério vivia na minha cabeça.** Sem escrever o que busco, cada vaga era uma decisão do zero.
- **Acompanhar respostas era outra tarefa manual**, misturada na caixa de entrada.

Os dois primeiros são problemas diferentes: um se resolve com código, o outro com critério escrito e julgamento repetível.

## A solução

Fiz como em qualquer produto: entendi a necessidade, defini os *jobs to be done*, prototipei (uma planilha e o desenho da tela), validei e passei a usar todo dia.

O LinkedIn não permite automatizar a leitura direto nele: os termos de uso proíbem robôs, e o site bloqueia acessos automáticos. Por isso a fonte são os e-mails de alerta que eu mesmo recebo. O código não acessa páginas de vaga nem faz scraping.

![Antes e depois. Antes, manual: alertas do LinkedIn lidos um a um no e-mail, decisão sem critério fixo e respostas procuradas à mão. Depois: o Apps Script lê os alertas; regras fixas descartam repetidas e o que está fora do critério, antes da IA; o Claude Haiku dá notas de 1 a 5 para salário, fit, escopo e empresa; uma fórmula na planilha calcula o score; eu decido numa tela só. Se colo a descrição, o Claude relê a vaga e a nota se refaz na hora. O Claude Haiku também lê os e-mails dos processos e marca a próxima ação.](docs/antes-e-depois.png)

A primeira nota sai só do título, que é barato. Se a vaga interessa, eu colo a descrição e a IA refaz a nota na hora, mostrando o que mudou.

## Decisões de produto e trade-offs

### Onde a IA entra, e onde não entra

Cada etapa usa a ferramenta mais barata que resolve: código lê os alertas, tira repetidas e filtra; o Claude Haiku dá as notas e lê os e-mails dos processos; a planilha calcula o score; decidir e responder ficam comigo.

Não existe um agente solto procurando vaga por mim. O caminho é previsível, então um agente só acrescentaria custo e risco.

### O score é uma fórmula, não uma resposta do modelo

O Claude dá quatro notas de 1 a 5. O score é a média ponderada delas, calculada pela planilha, com pesos que eu edito.

| Nota | O que mede |
|---|---|
| Fit | O encaixe com o meu perfil |
| Escopo | O nível do cargo |
| Empresa | O quanto a empresa me interessa |
| Salário | Se a faixa provável é compatível |

Também posso definir um teto: cargo acima do meu nível, ou com pouco fit, não passa dele.

Mudar um peso ou um teto recalcula todas as vagas na hora, sem chamar a IA, e a tela mostra a conta. O preço é que a nota só é tão boa quanto os critérios que eu escrevo. (A demonstração usa três notas; o salário não aparece nela.)

### Outras escolhas

| Escolha | Por quê |
|---|---|
| A nota se refaz no clique, ao colar a descrição | Esperar a rodada do dia seguinte travava a decisão. Custa uma fração de centavo e respeita o teto de gasto do dia. |
| Nada é enviado em meu nome | Responder errado a um recrutador custa mais do que automatizar economiza. |
| Perfil e critérios numa aba, não no código | O mesmo código serve a outra pessoa, e nada pessoal vai para o repositório. |
| Só o necessário vai ao modelo | Nunca o e-mail de alerta inteiro. E-mails de processo perdem links, telefones e nomes antes. |
| Planilha como banco de dados | Eu consigo abrir, conferir e corrigir qualquer linha. Não escala além de uma pessoa, e não precisa. |

## Como avalio a IA

Comparo a nota com o que eu decido: cada descarte pode levar um motivo, e há uma aba de calibração que reavalia uma amostra com outro perfil e outros pesos, sem escrever na planilha. Os prompts têm versão com data, para comparar antes e depois ([`docs/prompts.md`](docs/prompts.md)).

Dois erros que encontrei:

1. **Regra que vazou.** No prompt v2, a regra "consultoria tem nota de empresa baixa" contaminava o resto: um cargo de gestão técnica de projetos numa consultoria virou "Fora do alvo". O v3 limitou a regra à nota de empresa.
2. **Vagas sênior demais com nota alta.** "Nível" é o motivo mais comum dos meus descartes: 12 dos 20 com motivo anotado. Dessas 12, 8 têm score 4 ou mais. É o erro que mais me custa, e ainda não está resolvido.

**O que isso não mede:** não tenho uma taxa de acerto. A amostra é pequena, sou o único avaliador e vejo a nota antes de decidir.

## Resultados

Medidos pelo próprio sistema, de 24/11 a 23/12/2026.

| Etapa | Vagas | Quem faz |
|---|---:|---|
| Vagas lidas nos alertas, contando repetidas | 1.255 | Código |
| Saíram antes da IA: já conhecidas | 720 | Código |
| Saíram antes da IA: cortadas por filtro | 106 | Código |
| Avaliadas pela IA | 445 | Claude Haiku |
| Na mira (score 4 ou mais) | 97 | Claude Haiku + fórmula |
| Decidi seguir (6 delas com score abaixo de 4) | 23 | Eu |
| Candidaturas | 21 | Eu |
| Avançaram no processo | 2 | Eu + e-mails |

A conta entre as etapas não fecha exatamente: as primeiras linhas vêm do log de cada leitura de e-mail, e as demais contam o que está na planilha, inclusive vagas que adicionei à mão.

**Custo de IA no período: menos de US$ 0,10**, somando notas, releituras e e-mails. Por vaga, cerca de US$ 0,0001 só com o título e US$ 0,0006 com a descrição. É o valor calculado pelo sistema a partir dos tokens, não a fatura.

**O que esses números não dizem:** não medi quanto tempo eu gastava antes, então não afirmo tempo economizado. E uma candidatura que avança depende de muita coisa além da triagem.

## Como mantenho funcionando

- Roda uma vez por dia. Cada execução registra vagas, tokens e custo numa aba de log.
- Teto de gasto por dia e de chamadas por execução, além de um interruptor que desliga a IA.
- Se uma etapa falha, as outras rodam e o Google me avisa por e-mail.
- O que quebra mais fácil: a leitura dos e-mails depende do formato dos alertas.

## Aprendizados e próximos passos

- **O mais importante foi decidir onde colocar a IA.** A maior parte do volume sai por regra, antes de qualquer chamada.
- **Nota que se explica se corrige.** Ver a conta do score foi o que tornou os erros visíveis.
- **Próximo:** calibrar o critério de nível e medir de novo com os mesmos descartes.
- **Depois:** uma avaliação detalhada, requisito a requisito, para as poucas vagas que passam.

## Como foi feito e como rodar

O código foi escrito com o **Claude Code**, e eu aprendi no caminho. Eu defini o problema, o fluxo, os critérios e a avaliação, e revisei cada passo antes do seguinte. O registro está em [`docs/diario-de-produto.md`](docs/diario-de-produto.md).

| Pasta | O que tem |
|---|---|
| `src/` | O código (Google Apps Script): `captura/` lê e filtra os alertas, `triagem/` é a IA, `acompanhamento/` lê os e-mails dos processos, `planilha/` lê e escreve nas abas, `web/` e `Index.html` são o app. |
| `demo/` | A demonstração com dados fictícios: montagem, servidor falso, dados inventados, testes, auditoria e gravação do GIF. |
| `docs/` | Diário de produto, prompts, como rodar, GIF e a demo montada (`index.html`). |
| `exemplos/` | Exemplos fictícios de configuração. |

- Montar o seu próprio pipeline: [`docs/como-rodar.md`](docs/como-rodar.md).
- Rodar a demonstração no computador: `node demo/montar.js && node demo/servir.js` e abrir <http://localhost:8123>.

## Limites

É um projeto pessoal e um protótipo. Foi feito para uma pessoa, roda dentro dos limites do Google Apps Script e usa uma planilha como banco de dados.

## Licença

[MIT](LICENSE): pode usar, copiar e adaptar, mantendo o aviso de autoria.
