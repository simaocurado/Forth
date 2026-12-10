# Capturas para a comparação visual

## Referência prioritária do UI

O utilizador vai acrescentar capturas a esta pasta. **Antes de implementar ou polir o UI, listar e inspecionar os prints aqui presentes**; são a referência prioritária para aparência, hover, menus, diálogos e comportamento da barra lateral. O índice está dividido por barra lateral, vistas/quadros, vida do projeto, etiquetas, encerrar o dia e hábitos. Consultar também `../../todo` para o comportamento original. A presença de uma captura não significa que o comportamento já esteja implementado no Forth. Atualizar a [matriz de paridade](../parity-matrix.md) e o [plano](../../PLANO-MIGRACAO.md) à medida que cada estado for reproduzido e verificado na janela.

### Barra lateral e modais — prioridade imediata

| Captura | Comportamento esperado | Estado Forth em 2026-12-10 |
| --- | --- | --- |
| [`olho .png`](olho%20.png) | O ícone do olho em **Projetos** fica sempre visível; ao clicar, abre um seletor para mostrar/esconder individualmente Inbox e projetos. | Implementado em código: olho sempre visível, popover com Inbox e projetos, estado persistido em SQLite v14. Falta confirmar o aspeto na janela e nos três temas. |
| [`modal criar pasta.png`](modal%20criar%20pasta.png) | O ícone de pasta com **+** abre o pequeno modal para criar uma pasta dentro do grupo de projetos; a hierarquia aparece na barra lateral. | Implementado em código: botão ativo, modal **Nova pasta/subpasta**, hierarquia expansível na barra, renomear/excluir, **Mover para pasta…** e arrastar projetos para reordenar ou entrar numa pasta, persistido em SQLite v15. Falta ensaio visual e o menu contextual completo da origem. |
| [`hover-projeto.png`](hover-projeto.png), [`projetos-hover.png`](projetos-hover.png) | A linha de projeto mostra **⋮** no hover; o menu de projeto tem as opções próprias mostradas no print, incluindo mudar nome, histórico, métricas, copiar, colaborar, secção, configurações, concluir, duplicar e eliminar. | Há seleção de projeto e renomear/backlog no menu do cabeçalho; faltam hover suave, **⋮** na linha e quase todas as opções/funções deste menu. |
| [`origem-sidebar-grupos-claro.png`](origem-sidebar-grupos-claro.png), [`origem-sidebar-projetos-hover-claro.png`](origem-sidebar-projetos-hover-claro.png) | Organização dos grupos, setas e ações visíveis em hover; o olho permanece visível. | Grupos recolhem/expandem, o olho fica sempre visível e **+** abre modais de Projeto/Tag ou prévia de Vista; falta confirmar o aspeto na janela. |
| [`origem-criar-projeto-claro.png`](origem-criar-projeto-claro.png), [`origem-criar-tag-claro.png`](origem-criar-tag-claro.png), [`origem-criar-vista-claro.png`](origem-criar-vista-claro.png) | Diálogos completos da origem. | Projeto e Tag criam pelo backend com os campos hoje suportados; Vista é prévia sem guardar. Faltam cores/ícones personalizados, colaboração, regras, secções e comparação visual. |

### Vistas, quadros e secções

| Captura | Comportamento esperado | Estado Forth em 2026-12-10 |
| --- | --- | --- |
| [`vistas-hover.png`](vistas-hover.png) | Hover suave na linha da vista e menu **⋮** com **Editar**, **Duplicar** e **Excluir**. | Grupo Vistas presente, mas vazio e sem linhas persistidas; falta menu e transição. |
| [`modal-editarvista.png`](modal-editarvista.png) | Editor da vista: título editável, disposição **Lista/Quadro**, predefinição de colunas, colunas com nome, regras (tags obrigatórias/excluídas, apenas tarefas principais), ordenação manual, **Adicionar coluna**, **Salvar** e **Excluir**. | O **+** de Vistas abre apenas uma prévia com título e alternância Lista/Quadro; Guardar, colunas e regras estão desativados. |
| [`kanban.png`](kanban.png) | Vista Kanban com colunas configuráveis, aviso de etiquetas em falta e **Criar Tag**, cartões com projeto e data, concluídas assinaladas. | Não implementado. |
| [`matriz.png`](matriz.png) | Matriz de Eisenhower 2×2 com regras por etiquetas, aviso de etiquetas em falta e tarefas em cada quadrante. | Não implementado. |
| [`exemplo de seccoes .png`](exemplo%20de%20seccoes%20.png) | Cabeçalho de projeto com cor/ícone e menu, tarefas soltas acima das secções, secções recolhíveis com contagem, **+** e **⋮** por secção. | Não implementado: o modelo Rust não tem vistas, secções nem regras. |

### Vida do projeto

| Captura | Comportamento esperado | Estado Forth em 2026-12-10 |
| --- | --- | --- |
| [`configs projeto 1.png`](configs%20projeto%201.png), [`configs projeto 2.png`](configs%20projeto%202.png) | Diálogo **Configurações** do projeto: nome, ícone, backlog, cores principal/destaque/erro, contraste automático, gradiente, imagens de fundo para tema escuro e claro. | Só existem nome, backlog e criação; faltam ícone, cores, fundo e diálogo próprio. |
| [`modal marcar projeto concluido.png`](modal%20marcar%20projeto%20concluido.png) | Ao concluir um projeto com tarefas por fazer, perguntar se deve marcar como concluído ou mover as tarefas para a Caixa de entrada. | Não implementado. |
| [`projeto concluido.png`](projeto%20concluido.png) | Ecrã de projeto concluído com troféu, contagem de tarefas concluídas e **Fechar**. | Não implementado. |
| [`projetos concluidos arquivados.png`](projetos%20concluidos%20arquivados.png) | Página **Projetos arquivados** com pesquisa, data de conclusão, filtro de tarefas concluídas e ação de reabrir. | Não implementado. |
| [`pagina historico do projeto.png`](pagina%20historico%20do%20projeto.png) | Histórico de tempo do projeto por ano, mês e semana, com total, tarefas, dias trabalhados e exportações. | Não implementado; a vista **Tempo** atual só mostra um dia. |
| [`pagina metricas do projeto.png`](pagina%20metricas%20do%20projeto.png) | Métricas do projeto e mapa de calor de atividade por ano. | Não implementado. |

### Etiquetas

| Captura | Comportamento esperado | Estado Forth em 2026-12-10 |
| --- | --- | --- |
| [`config tag1.png`](config%20tag1.png), [`config tag2.png`](config%20tag2.png) | Diálogo **Configurações** da tag: nome, ícone, cores principal/destaque/erro, contraste automático, gradiente e imagens de fundo por tema. | Só existe nome; faltam ícone, cores, fundo e diálogo próprio. |
| [`tag-hover.png`](tag-hover.png) | Menu da tag com **Mudar o nome**, **Histórico**, **Copiar para a área de transferência**, **Configurações** e **Excluir tag**. | Renomear/eliminar existem no gestor de etiquetas; faltam menu na linha, histórico, copiar e configurações. |

### Tempo em curso

| Captura | Comportamento esperado | Estado Forth em 2026-12-10 |
| --- | --- | --- |
| [`timer.png`](timer.png) | Barra de contagem ativa com o título da tarefa, botão de pausa, **Estimativa restante**, **Trabalhando hoje** e **Sem pausa**, mantendo as ações do cabeçalho. | Existe temporizador por tarefa e duração na linha, mas não esta barra nem os três indicadores. |

### Encerrar o dia

| Captura | Comportamento esperado | Estado Forth em 2026-12-10 |
| --- | --- | --- |
| [`encerrado o dia 1.png`](encerrado%20o%20dia%201.png) | **1. Revisão**: resumo do dia (início–fim, tarefas concluídas, tempo gasto/estimado, pausas), tabela de tarefas por projeto, exportações, semana e **Terminar o dia**. | Não implementado. |
| [`encerrado o dia 2.png`](encerrado%20o%20dia%202.png) | **2. Avaliar**: avaliação de impacto, nível de energia e nota de reflexão/histórico. | Não implementado. |
| [`encerrado o dia 3.png`](encerrado%20o%20dia%203.png) | **3. Plano**: criar tarefa para o dia seguinte, disponibilidade e lista vazia. | Não implementado. |

### Hábitos

| Captura | Comportamento esperado | Estado Forth em 2026-12-10 |
| --- | --- | --- |
| [`modal adicionar habito.png`](modal%20adicionar%20habito.png) | Configurações do hábito: título, ativado, tipo, ícone, rastrear raias, objetivo diário, modo de sequência e dias da semana; **Cancelar**/**Salvar**. | A vista Hábitos tem só estrutura semanal e o criar está desativado; não existe modelo Rust. |

As capturas de ecrãs completos (`super-productivity-*.png`, `super-productivity-navbar.png`, `kanban.png`, `matriz.png`) orientam o layout geral e as vistas. As capturas `forth-*.png` e a subpasta [`forth/`](forth/) documentam estados anteriores da implementação e servem para comparação, não como desenho alvo. Em particular, [`forth/10:12.png`](forth/10%3A12.png) mostra uma barra lateral anterior à introdução de Vistas e à barra de título sobreposta, e [`forth-caixa-entrada-vazia-sidebar-recolhida-claro-v2.png`](forth-caixa-entrada-vazia-sidebar-recolhida-claro-v2.png) é anterior ao alargamento do trilho recolhido para 76 px.

Guardar aqui pares de imagens do Super Productivity e do Forth. Usar a mesma dimensão de janela e os mesmos dados/estado; indicar esses detalhes e as diferenças observadas em [`docs/parity-matrix.md`](../parity-matrix.md). O tema do print **não é critério de comparação**: o Forth tem três modos — **Escuro**, **Luz** e **Sistema** — e cada ecrã deve funcionar nos três, independentemente do tema em que a referência foi capturada.

As sete capturas recebidas em 2026-12-10 mostram Hoje vazio, Caixa de entrada, Planeador, Horário, Hábitos, projeto e Configurações. Numa segunda vaga, no mesmo dia, foram acrescentados prints de vistas/quadros, configurações de projeto e tag, ciclo de vida e páginas do projeto, encerrar o dia, temporizador e configuração de hábito. Os temas variam entre os ficheiros (alguns escuros, outros claros), mas isso é irrelevante para a comparação. Estes prints são referências de comportamento e aspeto; nenhum desses ecrãs está implementado no Forth.

Ao acrescentar capturas, seguir nomes como `super-productivity-hoje-vazio-escuro.png` e `forth-hoje-vazio-escuro.png`. Referenciar cada imagem a partir da matriz com `![Descrição](screenshots/nome-do-ficheiro.png)`. Estas imagens são evidência visual; não implicam paridade até a comparação e as interações serem verificadas.

**Temas:** o Forth suporta **Escuro**, **Luz** e **Sistema** (segue o tema do computador). Não é preciso capturar a origem nos três temas nem igualar o tema das duas imagens de um par; basta comparar layout e comportamento. O que fica por verificar é que cada ecrã do Forth funciona nos três modos, incluindo a mudança do tema do sistema com o modo **Sistema** ativo. Guardar uma captura Forth de cada modo quando essa verificação for feita.
