# Diário de produto

Como o Pipeline de Vagas foi pensado e construído, passo a passo. Este texto é o registro das decisões; o código que as implementa está em `src/`.

> O código foi escrito com o Claude Code. Eu defini o problema, o fluxo, os critérios de nota e como avaliar o resultado, e revisei cada passo antes de seguir para o próximo.

## O problema

Procurar emprego gera um fluxo de alertas de vaga por e-mail, quase todos com pouco encaixe. Ler tudo à mão consome tempo e atenção, e decidir "vale ou não vale" sem critério fixo muda de um dia para o outro. Depois de aplicar, acompanhar as respostas por e-mail vira outra tarefa manual.

## Princípio de arquitetura

Cada etapa usa a **ferramenta mais barata que resolve**:

1. **Código, custo zero:** tudo que tem regra fixa. Ler e-mail, extrair campos, remover duplicadas, filtrar, escrever na planilha.
2. **Um modelo pequeno (Claude Haiku), com saída em JSON:** julgamento simples e repetitivo, como a nota de uma vaga ou a classificação de um e-mail de recrutador.
3. **Modelo forte, em pouco volume:** julgamento complexo, como redigir um texto sob medida. Fica **fora** deste pipeline: é feito interativamente, quando eu decido aplicar.
4. **Agente:** só quando o caminho é imprevisível. Não entrou no escopo.

Regras de economia, que viraram código:

- Filtrar por regra **antes** de qualquer chamada à API.
- Mandar ao modelo só o necessário: id, cargo, empresa, local, faixa salarial do alerta e, quando existe, a descrição da vaga. Nunca o e-mail inteiro.
- Perfil e critérios num bloco fixo de instruções, que a API reaproveita (cache de prompt).
- Tetos de gasto por dia, de vagas por execução e de chamadas por execução, todos na aba `Config`. O código para antes da chamada se o teto foi atingido.
- Registrar tokens e custo de toda execução no `Log`.

## Decisões de produto

| Decisão | Por quê |
|---|---|
| **O score é uma fórmula da planilha, não uma resposta do modelo.** O modelo dá notas de 1 a 5 e a planilha calcula. | Dá para mudar peso ou limite e recalcular tudo, sem IA e sem custo. O resultado é auditável. |
| **Pesos e limites ficam na aba `Config`** e podem ser editados pela tela do app. | Quem usa decide o que importa; o código não carrega opinião. |
| **Limites ("tetos") no score:** uma vaga de escopo muito acima do perfil, ou de fit baixo, não passa de certa nota, por mais que as outras notas sejam altas. | Evita que uma média alta esconda um problema que sozinho desqualifica a vaga. |
| **Perfil e critérios vivem na aba `Perfil`, não no código.** | O mesmo código serve a qualquer pessoa. Nada pessoal precisa ser versionado. |
| **A IA vê só o título quando não há descrição, e a descrição quando eu a colo.** A nota guarda de onde veio ("Base da nota"). | Ler só o título é barato e suficiente para descartar muita coisa; a leitura mais cara fica para as vagas que sobraram. |
| **Humano no loop em tudo que importa.** O pipeline só lê e-mails e escreve na planilha. Nada é enviado em meu nome. | Responder um recrutador errado custa mais do que qualquer ganho de automatizar. |
| **Se uma etapa falha, as outras rodam** e a execução termina com erro, que o Google avisa por e-mail. | Uma falha isolada não derruba o dia inteiro. |
| **Modo de teste (`dryRun`)** em cada fase: mostra o que faria, sem escrever. | Dá para testar sem risco. |
| **Gravar sempre pelo `ID` da vaga, nunca pela posição da linha**, com trava e filtro suspenso. | A planilha pode estar ordenada ou filtrada enquanto o código escreve. |

## Fases

### Fase 1: Gmail para planilha (só código, nenhuma chamada de IA)
Lê os e-mails de alerta de vaga ainda não processados, extrai empresa, cargo, local e link (um e-mail traz várias vagas), gera o ID pelo link, pula as que já existem, aplica os filtros da `Config` e grava as novas como `Nova`. Marca o e-mail como lido com um marcador do Gmail e registra a execução no `Log`. Critério de pronto: rodar duas vezes seguidas não duplica nada e os números do `Log` batem.

A fonte é o e-mail de alerta que eu mesmo recebo. O código não acessa páginas de vaga nem faz scraping.

### Fase 2: Triagem com modelo pequeno
Cada vaga `Nova` que passou nos filtros vai ao modelo, com meu perfil e os critérios em cache. Ele devolve JSON com quatro notas, a trilha, um motivo e um gap. A resposta é validada contra um esquema; se vier inválida, o erro é registrado e a execução continua. Critério de pronto: o custo por vaga aparece no `Log`. Os prompts estão em [`prompts.md`](prompts.md).

### Fase 3: Avaliação da triagem
O app guarda a coluna "Minha decisão" (Seguir ou Descartar) para comparar com o score do modelo, e uma aba de calibração que reavalia uma amostra de vagas com outro texto de perfil e outros pesos, mostrando como cada nota estava e como ficaria, sem escrever nada na planilha (`src/triagem/calibracao.js`). Cada prompt tem uma versão com data (`VERSAO_DO_PROMPT`), para comparar resultados entre versões. O que essa comparação mostrou até agora está no [README](../README.md#como-avalio-a-ia).

### Fase 4: Acompanhamento das aplicações
O código escolhe os e-mails que parecem de processo seletivo, ligados a uma vaga com status `Aplicada` ou `Em processo`. Antes de sair do Gmail, o texto perde links, endereços de e-mail, telefones, CPF e os nomes configurados. O modelo só classifica (confirmação, convite, próximo passo, recusa ou outro) e resume. Aplicação sem resposta há muitos dias ganha um aviso. Nada é respondido sozinho.

### Fase 9: Web app (só para uso pessoal)
Um web app do próprio Apps Script, executado como o dono e com acesso restrito ao dono. O acesso não deve ser aberto a "qualquer pessoa", porque a página mostra as vagas reais de quem usa. Foi feito em passos pequenos:

- **Vagas:** lista com notas coloridas de 1 a 5, motivo que abre no clique e painel "Como ler a nota". Mudança de status pela tela (Seguir, Aplicar, Descartar com motivo), sempre com Desfazer. Filtro em cada coluna, como numa planilha.
- **Configurações:** edição do perfil, dos pesos, dos tetos, das trilhas e das listas de filtro, com validação, histórico das mudanças e Desfazer. Mudar peso ou teto recalcula o score de todas as vagas, sem IA.
- **Detalhe da vaga:** a conta do score com os pesos reais, o que mudou na reavaliação e uma caixa para colar a descrição. Primeiro a descrição só era lida na rodada do dia seguinte; isso travava a decisão, e agora o clique refaz a nota daquela vaga na hora.
- **Visão geral, Aplicações e Indicadores:** só leitura. O funil vai da vaga lida à resposta da empresa, com a etapa de cada passo (código, IA, eu, e-mails). Os gráficos são desenhados na própria página, sem biblioteca externa.
- **Organização da planilha:** abas ordenadas e coloridas de acordo com as telas do app.

## A demonstração pública

O app real mostra dados reais e não pode ser aberto a ninguém. Para mostrar o produto funcionando, a pasta [`demo/`](../demo/LEIA-ME.md) monta uma página estática com o **mesmo** `Index.html`, um servidor falso que imita o `google.script.run` e dados inventados. Na versão pública, o `Index.html` esconde a coluna de Salário e a aba de Currículo; o app pessoal não muda. Uma auditoria automática confere que nenhuma empresa real, dado pessoal, e-mail ou valor em R$ foi parar na página.

## Regras gerais

- Nada é enviado em meu nome. O pipeline só lê, escreve na planilha e avisa.
- Nenhum dado pessoal sensível vai para o `Log`.
- Segredos nunca entram no código nem no repositório. A chave da API fica em "Propriedades do script", no Google.
- Cada passo termina com um teste que eu rodo no editor e um resultado esperado.
