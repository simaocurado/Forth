# Matriz de paridade — Super Productivity → Forth

**Prioridade atual da barra lateral:** consultar o [índice dos prints](screenshots/README.md#referência-prioritária-do-ui) antes de qualquer alteração. O olho com seleção individual de Inbox/projetos está implementado e persistido em SQLite v14, mas falta verificação visual; a pasta cria pastas dentro de Projetos; cada linha de Vista, Projeto e Tag deve ter hover suave e um menu **⋮** com opções próprias. O índice identifica cada imagem, o comportamento esperado e o que já existe no Forth.

**Novas referências recebidas em 2026-12-10 (segunda vaga):** além dos recortes da barra lateral, a pasta passou a conter ecrãs da origem para **vistas** (`kanban.png`, `matriz.png`, `modal-editarvista.png`, `exemplo de seccoes .png`), **vida do projeto** (`configs projeto 1/2.png`, `modal marcar projeto concluido.png`, `projeto concluido.png`, `projetos concluidos arquivados.png`, `pagina historico do projeto.png`, `pagina metricas do projeto.png`), **configuração de etiqueta** (`config tag1/2.png`), **encerrar o dia** (`encerrado o dia 1/2/3.png`), **temporizador** (`timer.png`) e o modal de **hábito** (`modal adicionar habito.png`). O tema dos prints (claro ou escuro) não é critério de comparação. Foi também guardada uma captura antiga do Forth em `forth/10:12.png` e uma variante `forth-caixa-entrada-vazia-sidebar-recolhida-claro-v2.png`; ambas são anteriores ao shell atual e não são desenho alvo. Os ecrãs de vistas, ciclo de vida do projeto, encerrar o dia e criação de hábito **não estão implementados**; as referências servem para fixar comportamento e ordem de trabalho. As fontes na origem são `src/app/features/boards/`, `src/app/pages/project-task-page/`, `src/app/pages/archived-projects-page/`, `src/app/pages/metric-page/`, `src/app/features/before-finish-day/`, `src/app/pages/habit-page/`, `src/app/features/simple-counter/habit-tracker/` e `src/app/core-ui/folder-context-menu/`.

**Estado:** inventário inicial atualizado em 2026-12-10. O objetivo é reproduzir a aplicação de `../../todo` em React/Tauri/Rust. Uma linha só fica concluída após comparação do comportamento e da interface, persistência após reinício e testes adequados. A interface de tarefas atual em `src/App.tsx` é provisória e **não** tem paridade visual verificada.

**Feedback do utilizador:** o UI atual ainda difere bastante do Super Productivity. Foram adicionadas capturas da origem, de dimensões próximas de 1200×790, algumas escuras e outras claras. **O tema do print não é critério de comparação:** o Forth tem três modos — Escuro, Luz e Sistema — e cada ecrã deve funcionar nos três. A comparação visual deve ser feita e registada por ecrã, com imagens do Forth tiradas à mesma dimensão e com os mesmos dados/estado da referência, sem exigir o mesmo tema. Até existirem pares comparáveis, a lista abaixo é um plano de verificação, não um relatório de diferenças medidas.

**Captura do Forth recebida em 2026-12-10:** [Hoje com uma tarefa, 1091×743](screenshots/forth-hoje-uma-tarefa-escuro.png). A referência de Hoje está vazia e mede 1197×793; estas duas imagens não formam um par equivalente. A captura do Forth mostrou a barra de título macOS com 28 px acima do conteúdo, a primeira linha em y≈129 (em vez de y≈101 na referência de Inbox) e a falta de Planeador/Horário/Hábitos na navegação. O modo `Overlay`, o tamanho inicial 1200×790 e as três entradas foram implementados depois da captura; falta uma nova imagem para confirmar o resultado. O contorno azul da linha focada passou a surgir apenas em foco visível de teclado. As diferenças de dados, estado e dimensão impedem uma conclusão de paridade.

**Capturas claras após `Overlay`:** [Hoje com uma tarefa, barra expandida, 1194×785](screenshots/forth-hoje-uma-tarefa-claro.png), [Hoje com barra recolhida, 1198×788](screenshots/forth-hoje-sidebar-recolhida-claro.png) e [Inbox vazia com barra recolhida, 1184×788](screenshots/forth-caixa-entrada-vazia-sidebar-recolhida-claro.png). Confirmam que o conteúdo começa junto ao topo e que a janela se arrasta pelo cabeçalho, segundo o utilizador. Mostraram duas falhas: o título nativo «Forth» ainda visível e a seta da barra recolhida sobre os botões macOS. `hiddenTitle: true` e o reposicionamento da seta abaixo desses botões foram acrescentados depois das imagens; precisam de nova captura. São estado/tema diferentes das referências escuras com barra expandida, logo não demonstram paridade.

**Ícones após estas capturas:** os caracteres Unicode da navegação e cabeçalho foram substituídos por Material Symbols Outlined do ficheiro de fonte da origem. `npm run build` passou, mas ainda não existe captura desta versão; verificar glifos, tamanho e alinhamento antes de declarar semelhança.

**Barra recolhida em escuro:** o utilizador enviou [Inbox vazia em escuro](screenshots/forth-caixa-entrada-vazia-sidebar-recolhida-escuro.png) e um [recorte do hover](screenshots/forth-sidebar-recolhida-hover-escuro.png). Os três controlos macOS ultrapassavam a largura antiga de 56 px; a largura foi aumentada para 76 px. O recorte seguinte confirma os controlos dentro da barra, mas mostrou duas camadas de fundo no hover da seta; o CSS passou a realçar apenas a seta. A referência de Inbox tem barra expandida e uma tarefa, portanto continua a faltar o par direto.

## Paridade visual a verificar

| Ecrã ou estado | O que comparar | Estado |
| --- | --- | --- |
| Janela principal e barra lateral | Larguras, alinhamento, navegação, ícones, estados selecionados, contraste; temas escuro, claro e sistema | Olho com seletor individual implementado e persistido (v14), compilado em build; falta captura Forth, comparação lado a lado e os três temas |
| Projeto/Inbox e Hoje | Cabeçalho, espaçamento, hierarquia, densidade, tipografia, cores, linhas de tarefas e subtarefas, chips, indicadores de data/tempo | Cabeçalho, barra de criação fechada por defeito, opções de contexto e Hoje vazio revistos em código; linhas anteriores capturadas em Forth; nova versão e paridade não verificadas |
| Tarefa em edição e concluída | Campo de título, foco, checkbox, notas, estimativa, progresso e ações disponíveis | Pendente |
| Menus e diálogos | Posicionamento, largura, ordem das ações, deslocação, foco, confirmação de eliminação, etiquetas e backups | Menu teve correção de altura; falta ensaio na janela |
| Pesquisa, etiquetas e tempo | Estrutura da vista, resultados, estados vazios, filtros, legenda e navegação | Pesquisa por título ensaiada; visual pendente |
| Planeador, Horário, Hábitos e Configurações | Estrutura de colunas/calendário, barras, cartões, estados vazios, controlos e navegação | Primeiras vistas React criadas: Planeador e Horário leem tarefas agendadas; Hábitos só tem estrutura visual; Configurações permite escolher tema. Falta captura e comparação de todas |
| Vistas, quadros e secções | Linhas de vista com hover/menu, editor Lista/Quadro, colunas e regras por etiqueta, Kanban, Matriz de Eisenhower, secções recolhíveis e contagens | Referências recebidas; grupo Vistas vazio e editor só de prévia no Forth; não implementado |
| Ciclo de vida e páginas do projeto | Configuração (nome, ícone, cores, fundo, backlog), conclusão com tarefas pendentes, ecrã de concluído, projetos arquivados, histórico e métricas | Referências recebidas; no Forth só existem nome, backlog e renomear; restante não implementado |
| Pastas de projetos | Modal de criação, hierarquia expansível, renomear/excluir, mover projetos, arrastar para reordenar/entrar numa pasta e menu da pasta | Implementado em código com modal próprio, arrastar e persistência v15; falta ensaio visual e menu contextual fiel à origem |
| Configuração de etiqueta | Nome, ícone, cores, contraste, gradiente e fundos por tema | Referência recebida; no Forth só existe nome, renomear e eliminar |
| Tempo em curso | Barra do temporizador no cabeçalho com título, pausa, estimativa restante, tempo de hoje e pausas | Referência recebida; no Forth só existe temporizador iniciar/parar e duração na linha |
| Encerrar o dia | Separadores Revisão, Avaliar e Plano, resumo do dia, exportações, reflexão e plano do dia seguinte | Referências recebidas; não implementado |
| Hábitos | Vista semanal, modal de configuração, tipos/objetivos, sequência e dias da semana | Referências existentes; no Forth só há estrutura semanal e criação desativada |
| Janelas estreitas e teclado | Quebra de texto, elementos ocultos, menu no limite da janela, tabulação, atalhos e foco visível | Pendente |

### Forth — Hoje com uma tarefa, antes da barra macOS sobreposta

![Forth — Hoje com uma tarefa, tema escuro, 1091×743](screenshots/forth-hoje-uma-tarefa-escuro.png)

### Forth — tema claro após a barra sobreposta, antes da correção da barra recolhida

![Forth — Hoje com uma tarefa, barra expandida, tema claro](screenshots/forth-hoje-uma-tarefa-claro.png)
![Forth — Hoje, barra recolhida, tema claro](screenshots/forth-hoje-sidebar-recolhida-claro.png)
![Forth — Inbox vazia, barra recolhida, tema claro](screenshots/forth-caixa-entrada-vazia-sidebar-recolhida-claro.png)

Registar para cada comparação: imagem da origem, imagem do Forth, dimensão da janela, tema, dados/estado, diferenças observadas e correção efetuada. Uma captura isolada do Forth comprova apenas que o ecrã abriu.

### Imagens neste Markdown

Colocar ficheiros em [`docs/screenshots/`](screenshots/README.md) e acrescentar pares nesta secção. Markdown suporta PNG, JPEG, WebP e GIF com caminho relativo ao ficheiro `.md`:

```md
#### Hoje — tema escuro — 1200×790

![Super Productivity — Hoje vazio](screenshots/super-productivity-hoje-vazio-escuro.png)
![Forth — Hoje vazio](screenshots/forth-hoje-vazio-escuro.png)

Diferenças observadas: preencher após comparar as duas capturas.
```

A primeira imagem do exemplo já existe; a do Forth é um modelo de nome para a futura captura equivalente. Há também um GIF de referência em `../../todo/docs/screens/reel.gif`, mas uma captura estática do mesmo estado em ambas as aplicações permite uma comparação mais precisa.

## Capturas recebidas da origem

As sete primeiras mostram o Super Productivity em tema escuro; a segunda vaga mostra vistas, projeto, tags, tempo, encerrar o dia e hábitos em tema claro. São referências visuais; não demonstram ainda diferenças medidas em relação ao Forth. Nas capturas, a origem apresenta uma barra lateral com navegação principal e grupos expansíveis, barra de ações no topo, estados vazios próprios e cor de projeto aplicada ao cabeçalho/fundo. Estes elementos devem ser confrontados com os componentes React antes de declarar paridade.

### Hoje vazio

![Super Productivity — Hoje vazio, tema escuro](screenshots/super-productivity-hoje-vazio-escuro.png)

### Caixa de entrada

![Super Productivity — Caixa de entrada, tema escuro](screenshots/super-productivity-caixa-entrada-escuro.png)

### Planeador

![Super Productivity — Planeador, tema escuro](screenshots/super-productivity-planeador-escuro.png)

### Horário

![Super Productivity — Horário, tema escuro](screenshots/super-productivity-horario-escuro.png)

### Hábitos

![Super Productivity — Hábitos, tema escuro](screenshots/super-productivity-habitos-escuro.png)

### Projeto

![Super Productivity — Projeto, tema escuro](screenshots/super-productivity-projeto-escuro.png)

### Configurações globais

![Super Productivity — Configurações globais, tema escuro](screenshots/super-productivity-configuracoes-escuro.png)

### Vistas e quadros (tema claro)

![Super Productivity — Kanban](screenshots/kanban.png)
![Super Productivity — Matriz de Eisenhower](screenshots/matriz.png)
![Super Productivity — Editor de vista](screenshots/modal-editarvista.png)
![Super Productivity — Projeto com secções](screenshots/exemplo%20de%20seccoes%20.png)

### Ciclo de vida e páginas do projeto (tema claro)

![Super Productivity — Configurações do projeto](screenshots/configs%20projeto%201.png)
![Super Productivity — Concluir projeto com tarefas pendentes](screenshots/modal%20marcar%20projeto%20concluido.png)
![Super Productivity — Projeto concluído](screenshots/projeto%20concluido.png)
![Super Productivity — Projetos arquivados](screenshots/projetos%20concluidos%20arquivados.png)
![Super Productivity — Histórico do projeto](screenshots/pagina%20historico%20do%20projeto.png)
![Super Productivity — Métricas do projeto](screenshots/pagina%20metricas%20do%20projeto.png)

### Configurações de etiqueta (tema claro)

![Super Productivity — Configurações da tag](screenshots/config%20tag1.png)
![Super Productivity — Configurações da tag, fundos por tema](screenshots/config%20tag2.png)

### Tempo, encerrar o dia e hábitos (tema claro)

![Super Productivity — Temporizador ativo no cabeçalho](screenshots/timer.png)
![Super Productivity — Encerrar o dia, revisão](screenshots/encerrado%20o%20dia%201.png)
![Super Productivity — Encerrar o dia, avaliar](screenshots/encerrado%20o%20dia%202.png)
![Super Productivity — Encerrar o dia, plano](screenshots/encerrado%20o%20dia%203.png)
![Super Productivity — Configuração de hábito](screenshots/modal%20adicionar%20habito.png)

## Trabalho funcional que falta

1. Confirmar pela janela nativa criar/editar/concluir uma tarefa, fechar e reabrir, e verificar persistência; ensaiar também etiquetas, Hoje, pesquisa, temporizador, backups e importação com dados de teste.
2. Completar tarefas, projetos e pesquisa: editor rico, notas independentes, anexos, progresso, arquivo, conclusão de projetos, drag and drop, secções e todos os campos/atalhos da origem.
3. Implementar planeador/agenda/Horário, Hábitos (com modal de configuração), recorrência, lembretes, modo foco, Pomodoro, pausas, quadros, vistas guardadas, secções, encerrar o dia e configuração/traduções.
4. Completar o ciclo de vida do projeto: configuração com cores/ícone/fundo, conclusão e destino das tarefas pendentes, ecrã de concluído, arquivados com reabertura, histórico e métricas.
5. Implementar menus contextuais da barra lateral (olho seletivo, pastas, menus **⋮** de vistas/projetos/tags) e os diálogos de configuração correspondentes.
6. Completar worklogs e importação: edição/exportação, intervalos de vários dias, arquivo/planeador/recorrência/configuração no importador, formatos antigos, seleção de ficheiros e recuperação.
7. Implementar e provar o contrato de sync/op-log antes de ligar clientes antigos; depois integrações, plugins e funções desktop (tray, notificações, janelas, distribuição).
8. Comparar comportamento, dados e interface com a origem e testar instalação/upgrade/rollback em macOS, Windows e Linux antes de declarar paridade.

## Matriz funcional

| Área | Referência na origem | Estado no port | Verificação necessária |
| --- | --- | --- | --- |
| Shell, navegação, temas, atalhos | `src/app/core-ui/`, `routes/`, `pages/`, `core/theme/` | Primeira aproximação escura do trilho, cabeçalho e linhas; Inbox/Hoje e pesquisa capturados na janela; correção de altura do menu compilada, ainda sem ensaio visual | Comparar ecrãs, navegação por teclado e temas |
| Tarefas e subtarefas | `src/app/features/tasks/`, `e2e/tests/task-basic/` | CRUD, relação pai–filho, migração, notas simples, remoção/restauro, ordenação manual, duplicação, movimento entre projetos, promoção, aninhamento de tarefas principais, estimativa de tempo e etiquetas por tarefa (criar, associar, duplicar, pesquisar) testados em Rust; linhas revistas capturadas em Inbox e Hoje | Editor rico de notas, anexos, validação das interações, restantes ações do menu e atalhos, drag and drop, barra de progresso e campos restantes |
| Projetos, etiquetas e contextos | `src/app/features/project/`, `tag/`, `work-context/` | Inbox, criação/listagem/renomeação de projetos, tarefas por projeto, movimento de famílias, contexto ativo e backlog opcional persistidos e testados em Rust; visibilidade individual no menu com olho sempre visível e popover, persistida em SQLite v14 e incluída no backup; pastas de projetos hierárquicas com criação, renomear, excluir com promoção dos filhos, mover projeto, arrastar para reordenar/mudar de pasta e backup, em v15; etiquetas comuns em SQLite v10 com criação, associação, pesquisa e vista lateral por etiqueta (tarefas de todos os projetos) com a etiqueta ativa persistida e renomear/eliminar na interface; barra lateral provisória | Cores/ícones, configuração de projeto/tag, pastas, conclusão/arquivo, histórico, métricas, filtros combinados, temas, Hoje, drag and drop e ensaio visual do popover |
| Hoje, planeador e agenda | `src/app/features/work-context/store/work-context.selectors.ts`, `planner/`, `schedule/` | `dueDay` e `dueWithTime`, Hoje virtual entre projetos, prioridade da hora para tarefas abertas, conclusão por data/hora/fim e **Agendar para hoje** que conserva a hora do dia lógico testados em Rust; início lógico do dia e ordem manual própria persistidos. Planeador React lista dias e cria tarefas com data; Horário React apresenta tarefas com hora numa grelha semanal. Estas vistas ainda só passaram em build | Drag and drop, capacidade configurável, tarefas sem data e restantes regras do Planeador, calendário completo, outros fusos e comparação visual |
| Pesquisa global | `src/app/pages/search-page/`, `e2e/tests/search/` | Pesquisa de títulos de projetos, tarefas, subtarefas, notas e etiquetas entre projetos/backlog, opção de incluir concluídas, recuperação local de eliminadas e aviso de correspondências ocultas escritos; backend testado em Rust; pesquisa por título e navegação até uma tarefa existente ensaiadas na janela | Notas independentes, etiquetas arquivadas, anexos, arquivo, lixeira/sync compatíveis, correspondência de texto completa e ensaio das restantes ações na janela |
| Recorrência e lembretes | `src/app/features/task-repeat-cfg/`, `reminder/` | Não iniciado | Repetição, notificações e reinício |
| Tempo e worklogs | `src/app/features/time-tracking/`, `worklog/` | Total por tarefa (`tasks.time_spent`) e por dia lógico (`task_time`), temporizador ativo persistido em `app_state` com iniciar/parar, troca de tarefa e reinício testados em Rust; duração total e **hoje** visíveis na linha; vista **Tempo** com total e lista por tarefa por dia; contagem que atravessa a meia-noite dividida entre o dia de início e o de paragem | Barra de contagem do print `timer.png` (estimativa restante, trabalhando hoje, sem pausa), exportação, intervalos de mais de um dia, tempo em segundo plano, precisão, editor de registos e ensaio na janela |
| Foco, Pomodoro e pausas | `src/app/features/focus-mode/`, `take-a-break/` | Não iniciado | Sessões e alertas |
| Hábitos | `src/app/pages/habit-page/`, `features/simple-counter/habit-tracker/` | Estrutura semanal React com navegação; botão de criar desativado. Nenhum modelo Rust ou persistência; capturas da origem e do modal de configuração recebidas | Modelo, criação/configuração, valores por dia, estados ativos/desativados, importação e paridade visual |
| Quadros e secções | `src/app/features/boards/`, `section/`, `core-ui/folder-context-menu/` | Não iniciado; grupo Vistas vazio e editor só de prévia no React. Referências de Kanban, Matriz, editor de vista e secções recebidas | Modelo persistente de vistas/colunas/regras/secções/pastas, arrastar e largar, menus, filtros por etiqueta e paridade visual |
| Fim do dia, histórico e métricas | `src/app/features/before-finish-day/`, `pages/project-task-page/`, `pages/archived-projects-page/`, `pages/metric-page/` | Não iniciado. Vista **Tempo** atual cobre apenas um dia; referências de revisão/avaliação/plano, histórico, métricas e arquivados recebidas | Resumo e reflexão do dia, plano seguinte, histórico por ano/mês/semana, mapa de calor, arquivo/reabertura de projetos e paridade visual |
| Notas, anexos e arquivo | `src/app/features/note/`, `archive/`, `core/clipboard-image/` | Não iniciado | Conteúdo e ficheiros após importação |
| Configuração e traduções | `src/app/features/config/`, `src/assets/i18n/` | Vista Geral/Aspeto React parcial; escolha Escuro/Luz/Sistema em `localStorage`, com tema da janela Tauri sincronizado; comandos de backup e etiquetas acessíveis em Dados locais. Sem ensaio em janela | Guardar preferência no backend/backup, restantes configurações, traduções, contraste e paridade visual |
| Persistência, backup e importação | `src/app/op-log/`, `src/app/imex/` | SQLite com migrações v1→v15; backup JSON versionado do estado local com validação, cópia pré-importação e restauro transacional; importação do formato do Super Productivity (`data.project/task/tag`) para projetos, tarefas, subtarefas, etiquetas e tempo, com modelos ignorados listados; ensaiada com dois fixtures da origem | Exportar para destino escolhido, arquivo/planeador/recorrência/config na importação, estados antigos sem `data`, fusão, criptografia e recuperação automática; ensaio na janela |
| Sincronização | `src/app/op-log/sync/`, `packages/sync-core/`, `sync-providers/` | Não iniciado | Compatibilidade bidirecional e conflitos sem perda |
| Integrações de issues e calendário | `src/app/features/issue/`, `calendar-integration/` | Não iniciado | Autorização, importação e escrita |
| Plugins | `src/app/plugins/`, `packages/plugin-api/` | Não iniciado | Contrato e isolamento |
| Desktop | `electron/`, `e2e/electron/` | Janela e comando Tauri iniciais | Tray, janelas, protocolo, notificações, distribuição |
| Mobile | `android/`, `ios/` | Não iniciado | Projeto posterior; preservar comportamento onde aplicável |

## Primeiros fluxos de aceitação

1. **Criar tarefa:** uma tarefa nova aparece no topo da lista ativa, como em `../../todo/e2e/tests/task-basic/task-crud.spec.ts`. A ordem está testada em SQLite; falta confirmar o fluxo pela janela.
2. **Planear para Hoje:** a pertença decorre de `dueDay`/`dueWithTime`; `TODAY_TAG.taskIds` apenas ordena. Ver `../../todo/ARCHITECTURE-DECISIONS.md` decisão 2.
3. **Registar tempo:** iniciar, pausar, fechar/reabrir e confirmar o tempo persistido. Ver `../../todo/e2e/tests/task-basic/time-spent-survives-reload.spec.ts`.
4. **Reabrir a aplicação:** tarefas e estado mantêm-se após fechar a janela e iniciar outro processo. Testar com base de dados temporária e depois com Tauri.
5. **Importar backup:** conteúdos, IDs, relações, tempos e arquivos coincidem com a exportação da aplicação antiga; importação repetida não duplica.

## Fatia de tarefas implementada até agora

- Rust/SQLite v15: criar, editar, concluir/reabrir, remover/restaurar, duplicar, ordenar, mover entre projetos, promover/aninha subtarefas, backlog opcional, visibilidade do projeto no menu, pastas de projetos hierárquicas, `dueDay`, `dueWithTime`, `timeSpent` e estimativa. As migrações até v15 e a persistência após reabrir têm testes; o formato continua local e não é compatível com o sync da origem.
- Projetos e contextos: Inbox conserva o ID `INBOX_PROJECT`; projeto ativo, backlog, início lógico do dia e contexto virtual `TODAY` persistem. Hoje deriva as tarefas por data ou hora entre projetos e backlog, e inclui tarefas concluídas no dia lógico. A ordem manual de Hoje é independente da ordem dos projetos e guardada para o dia lógico atual; faltam drag and drop e secções.
- Interface React provisória: shell escuro, lista e subtarefas, menu de contexto parcial, edição por perda de foco, confirmação/Desfazer, seleção de projeto, backlog, data/hora, navegação Hoje e diálogo de etiquetas por tarefa. O backend aceita as operações; a ponte completa e a semelhança visual ainda não foram verificadas na janela.
- Permanecem fora desta fatia: pesquisa completa, cores/ícones de etiqueta, edição/exportação de worklogs, planeador, recorrência, arquivo, importação completa, sync, integrações, drag and drop e restante paridade. Os testes da origem continuam a ser a referência de aceitação.

## Regras de port

- Para cada componente Angular, identificar template, estilos, serviço, estado e testes antes de implementar o equivalente React/Rust.
- Comparar estados vazios, carregamento, erros, interação por teclado, foco e acessibilidade, além do ecrã normal.
- Reutilizar ícones e recursos da origem apenas com atribuição e avisos de licença preservados.
- Não marcar uma área como concluída apenas porque o respetivo ecrã compila ou se parece com a origem.
