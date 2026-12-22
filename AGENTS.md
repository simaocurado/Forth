# Instruções para agentes — Forth

## Ao começar

1. Ler `PLANO-MIGRACAO.md`, começando por **Estado do projeto — atualizar a cada sessão** e **Primeira tarefa de implementação**.
2. Ler `README.md` para os comandos de arranque e verificar o estado real dos ficheiros antes de assumir que uma etapa está feita.
3. Consultar `../todo` como referência do comportamento da aplicação original. A origem usa Angular + NgRx + Electron; o destino deste projeto usa React + TypeScript + Tauri + Rust.

## Documentação obrigatória em cada alteração

Antes de terminar uma tarefa que mude código, configuração, dados, testes ou decisões, atualizar `PLANO-MIGRACAO.md` na mesma tarefa. A secção **Estado do projeto** deve permitir a outro agente retomar o trabalho sem o contexto da conversa.

Escrever, de forma concreta:

- **Data e fase atual:** indicar a fase realmente atingida, sem declarar paridade antes dos critérios da fase passarem.
- **O que foi feito:** funcionalidades, ficheiros ou módulos principais e qualquer correção relevante. Distinguir estrutura criada de funcionalidade pronta.
- **Decisões tomadas e motivo:** stack, modelos de dados, compatibilidade e desvios ao plano; atualizar as secções correspondentes do plano quando a decisão alterar a arquitetura ou o âmbito.
- **Verificações feitas:** comandos executados e respetivo resultado; indicar explicitamente o que não foi executado. Um `cargo check` ou build não prova que a interface funciona em execução.
- **O que falta ou está bloqueado:** limitações, erros reproduzíveis, riscos de dados/sync e condições necessárias para avançar.
- **Próximos passos por ordem:** a próxima ação concreta, com ficheiro ou módulo de entrada quando ajudar.

Quando uma fase avançar, atualizar também a tabela de fases e os critérios de conclusão, se necessário. Se criar documentação especializada (por exemplo, matriz de paridade, formato de dados ou decisões), ligar essa documentação a partir do plano. Manter `README.md` sincronizado com os comandos e o estado de arranque reais.

Não escrever “compilado”, “testado”, “migrado” ou “compatível” sem a verificação correspondente. Registar resultados parciais e falhas com clareza. Não apagar histórico útil de decisões ou problemas ainda relevantes; substituir estados antigos por um resumo atual e indicar o que ficou resolvido.

## Arquitetura do backend Rust

O backend segue uma organização **por domínio**, sem copiar literalmente o Laravel: não usar models ativos, repositórios com traits nem injeção de dependências. O antigo monólito `src-tauri/src/tasks.rs` (10 390 linhas) foi desmontado em 2026-12-22; não voltar a criar ficheiros únicos com vários domínios. Alterações futuras não podem mudar SQL, esquema, atributos `serde` nem formatos de backup/sync por arrasto de refactor.

Estrutura atual em `src-tauri/src/`:

```
main.rs
lib.rs                 # setup Tauri, state, generate_handler, declaração de mods
repeat.rs
commands/              # equivalente a controllers: wrappers finos #[tauri::command]
  mod.rs  tasks.rs  projects.rs  habits.rs  saved_views.rs
  ideas.rs  tags.rs  time.rs  backup.rs
store/                 # equivalente a services: impl TaskStore por domínio
  mod.rs               # struct TaskStore { path }, new(), connect(), configuração
  tasks.rs  search.rs  projects.rs  saved_views.rs  habits.rs
  ideas.rs  tags.rs  time.rs  backup.rs
db/                    # schema, migrações e helpers SQL de baixo nível
  mod.rs  schema.rs  migrations.rs
models/                # structs de dados serde agrupados por domínio
  task.rs  project.rs  habit.rs  saved_view.rs  idea.rs  time.rs  backup.rs  tag.rs
validation.rs          # validadores partilhados (títulos, dias, cores, horas)
test_support.rs        # helpers de teste partilhados (#[cfg(test)])
```

Regras:

- **Dependências:** `commands → store → db`; `models` e `validation` são folhas. Nenhum módulo de domínio consulta ou altera diretamente tabelas de outro domínio; usa métodos do `TaskStore` (ex.: backup e vistas guardadas).
- **`commands/`** só traduz argumentos e `tauri::State` para chamadas ao `TaskStore`; sem SQL, validação de negócio ou lógica.
- **`store/`** contém o `TaskStore` declarado em `store/mod.rs` e vários blocos `impl TaskStore` em módulos filhos (Rust permite-o). Um ficheiro por domínio, com os seus testes ao lado.
- **`db/`** é a única camada com `PRAGMA`, criação de tabelas, migrações e helpers de leitura de baixo nível.
- **Testes:** ficam no módulo de domínio que testam (`#[cfg(test)] mod tests`), não num ficheiro central; helpers comuns em `test_support.rs`. Um teste novo acompanha a alteração que o motiva.
- **Sem abstração prematura:** SQLite concreto e `TaskStore` continuam a ser usados diretamente. Só dividir o próprio `TaskStore` em tipos por domínio se surgir necessidade real.

O processo de extração, decisões e verificações estão registados em [`docs/refactor-arquitetura.md`](docs/refactor-arquitetura.md).

### Estado atual (pós-refactor)

- `store/tasks.rs` é só o domínio de tarefas; `commands/tasks.rs` expõe esses comandos ao frontend; `models/task.rs` contém os structs de tarefa. O mesmo padrão vale para os restantes domínios.
- `lib.rs` é só composição Tauri (`setup` + `generate_handler!` com caminhos `commands::<domínio>::<comando>`).
- Não existe `tasks.rs` na raiz de `src-tauri/src/`.
- Cada alteração de backend continua a exigir `cargo fmt --all`, `cargo test --locked --offline -q` e ensaio na janela Tauri quando o comportamento visível for afetado. Não avançar com testes vermelhos.


## Arquitetura do frontend React

O frontend segue a mesma organização por domínio do backend. `src/app/App.tsx` é a composição da aplicação (estado global, efeitos de carregamento, navegação e layout), não um depósito de funcionalidades. Cada feature vive em `src/features/<domínio>/` com os seus componentes, hooks e utilitários; partilhados em `src/components/`, `src/lib/` e `src/types/`. O processo está em [`docs/refactor-arquitetura.md`](docs/refactor-arquitetura.md).

Estrutura atual:

```
src/
  app/App.tsx, app/useAppMenus.ts
  components/Icon.tsx
  lib/date.ts
  types/
  features/
    tasks/     components + useTaskActions + TaskListView/TaskDialogs/completionSound
    projects/  components + useProjects + ProjectTree/ProjectDialogs/projectHistory
    savedViews/ components + useSavedViews + filters/templates
    tags/      TagDialogs + useTagActions
    time/      useTaskTimer
    backup/    BackupDialog + useBackupManager
    search/    SearchView + useSearch
    settings/  SettingsView + usePreferences
    day/       FinishDayDialog
    schedule/  ScheduleView + scheduleDrag
    planner/   PlannerView
    ideas/     IdeasView
    pomodoro/  PomodoroView + pomodoro
    habits/    HabitsView + habitStreak
  style.css
```

Regras:

- Não voltar a concentrar estado/handlers/JSX de uma feature em `App.tsx`; criar um hook `use<Domínio>` e componentes na pasta da feature.
- Componentes visuais de uma feature ficam na feature; componentes/hooks partilhados por várias features só sobem para `components/` ou `lib/`.
- `invoke` continua a ser usado diretamente nos handlers/hooks; se no futuro se criar uma camada `api.ts`, deve ser por feature e sem alterar nomes de comandos.
- Testes de utilitários TypeScript ficam em `tests/*.test.mjs` com os caminhos atualizados para `src/features/...` ou `src/lib/...`.
- Cada alteração de interface exige `npm run build`, `node --test tests/*.test.mjs` e, quando aplicável, ensaio na janela Tauri nos temas Luz/Escuro e largura estreita. Não declarar UI validada só por build.
- `src/style.css` continua centralizado; uma futura divisão por feature deve manter a ordem/importação global equivalente.

## Estilo e UX da interface

- Tratar boa UI/UX como requisito de cada alteração de interface: o objetivo principal deve ser fácil de perceber e executar, com rótulos claros, escolhas importantes visíveis, feedback de seleção/erro e navegação por rato e teclado. Rever o fluxo completo, não apenas a aparência de um controlo isolado.
- Usar as skills de UI/UX adequadas à tarefa (por exemplo, `ui-design` para desenho e polimento, e skills específicas de layout, animação ou acessibilidade quando forem relevantes). Ler as instruções da skill escolhida antes de alterar o UI; as preferências do utilizador e as referências do projeto têm prioridade.
- Seguir a linguagem visual atual do Forth e as referências prioritárias em `docs/screenshots/README.md`. O modal **Nova vista**, em especial os cartões de escolha, os campos **Projeto** e **Nome da vista** e o rodapé, é referência para novos formulários: composição limpa e compacta, hierarquia clara, superfícies discretas, cantos e espaçamentos coerentes e cor de destaque reservada para seleção, foco e ação principal.
- Dentro do mesmo formulário, campos de texto, seletores e botões devem partilhar alturas, tipografia, bordas, raios, cores e estados de foco equivalentes. Um `select` pode manter o comportamento nativo, mas a sua apresentação deve usar a mesma linguagem dos outros campos, incluindo uma seta alinhada e espaço para nomes longos.
- Mostrar as escolhas essenciais no formulário principal; colocar filtros e configurações por secção em **Personalizar**. Não esconder uma decisão necessária para criar uma vista, como o projeto, nas opções avançadas.
- Antes de concluir alterações visuais, comparar o resultado nos temas Luz e Escuro e numa largura estreita. Inspecionar também hover, foco e texto longo. Distinguir uma prévia estática de um ensaio na janela Tauri; não declarar o UI validado na aplicação apenas por build ou captura de uma prévia.

## Limites da migração

- Não alterar `../todo` como parte do port sem pedido explícito.
- Não eliminar dados da aplicação original durante importação ou testes.
- Tratar sync e formatos persistidos como contratos de compatibilidade: ler `../todo/docs/sync-and-op-log/` e testar versões antiga/nova antes de afirmar interoperabilidade.
