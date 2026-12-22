# Refactor da arquitetura do backend Rust

Registo do processo de saída do monólito `src-tauri/src/tasks.rs` para a estrutura definida em `AGENTS.md` (§ Arquitetura do backend Rust). Serve para agentes futuros retomarem sem repetir diagnóstico.

## Regras do refactor

- Puramente mecânico: não alterar comportamento, SQL, esquema, atributos `serde`, nomes de comandos Tauri nem formatos de backup/sync.
- Uma etapa por vez, com `cargo fmt --all`, `cargo test --locked --offline -q` e `git diff --check` verdes antes de avançar.
- Os ficheiros finais são os da árvore em `AGENTS.md`; o `tasks.rs` atual desaparece no fim.
- Módulos de domínio em `store/` são filhos de `store/mod.rs`: os campos privados do `TaskStore` continuam visíveis. Métodos e helpers usados por outros módulos ou testes passam a `pub(crate)`/`pub(super)` só quando o compilador exige.

## Estado (2026-12-22) — refactor concluído

### Linha de base

- `cargo test --locked --offline -q`: **78 testes passaram** antes de qualquer alteração (75 em `tasks.rs` + 3 em `repeat.rs`).
- `tasks.rs`: 10 390 linhas (~6,5 mil produção + ~3,9 mil testes).

### Etapas executadas

- [x] 1. `models/` — structs de dados e constantes partilhadas extraídos para `project.rs`, `habit.rs`, `saved_view.rs`, `tag.rs`, `time.rs`, `backup.rs`, `idea.rs`, `task.rs`, com reexportações em `models/mod.rs`. `models/task.rs` mantém `task_from_row` (mapeamento de linha SQLite) e `TodayOrder`; `models/mod.rs` reexporta também `INBOX_PROJECT_ID` e `TODAY_CONTEXT_ID`.
- [x] 2. `validation.rs` — `valid_title`, `valid_day`, `valid_hh_mm` e `valid_hex_color`.
- [x] 3. `db/` — `schema.rs` com inicialização/versão 0 e atualização até v25, `migrations.rs` com as 23 migrações `migrate_v2_to_v3`…`migrate_v24_to_v25`, `db/mod.rs` com `initialize` e `now_ms`. `TaskStore::new` ficou só com criação da pasta, `connect` e chamada a `db::initialize`.
- [x] 4. `store/` por domínio — `TaskStore` e `new`/`connect`/config em `store/mod.rs`; métodos e helpers distribuídos por `tasks.rs`, `search.rs`, `projects.rs`, `saved_views.rs`, `habits.rs`, `ideas.rs`, `tags.rs`, `time.rs`, `backup.rs`. Testes (75) divididos por módulo: ideias 5, tarefas 21, projetos 9, pesquisa 5, vistas 8, hábitos 2, etiquetas 4, tempo 3, backup 4, configuração 1, migrações 13. Helpers `test_path`/`cleanup` em `test_support.rs`.
- [x] 5. `commands/` — 106 comandos Tauri distribuídos por domínio (`tasks` 33, `ideas` 16, `tags` 8, `time` 5, `backup` 4, `projects` 18, `habits` 10, `saved_views` 7, comuns 5 em `commands/mod.rs`). `lib.rs` ficou só com módulos, `TaskStore`, setup e `generate_handler!` com caminhos `commands::<domínio>::<comando>`.
- [x] 6. `src-tauri/src/tasks.rs` removido. Já não existe monólito; o nome `tasks.rs` existe apenas em `store/tasks.rs` (domínio de tarefas) e `commands/tasks.rs` (comandos Tauri de tarefas).

### Decisões registadas durante a extração

- Os DTOs internos do formato de backup (`Sp*`, `Backup*`, `BackupDocument`) ficaram em `store/backup.rs`, porque só são usados por essa camada; `models/backup.rs` guarda só os tipos públicos (`BackupSummary`, `BackupFile`, `ImportSummary`) e constantes de backup.
- `store/backup.rs` é `pub(crate) mod backup` e as funções/documentos de backup usados pelos testes de outros módulos ficaram `pub(crate)`/`pub(crate)` nos campos; a visibilidade continua restrita ao crate, não ao frontend.
- `TaskStore::connect` passou a `pub(crate)` para os testes de migração em `db/mod.rs`.
- Os testes de migração (`version_*`, etc.) ficam em `db/mod.rs`; usam a API pública do `TaskStore` apenas para confirmar o resultado da migração.
- `db/mod.rs` reexporta `migrate_v23_to_v24` só em `#[cfg(test)]`, porque um teste de `store/ideas.rs` o invoca diretamente.

### Verificações finais

- `cargo fmt --all -- --check`: passou.
- `cargo test --locked --offline -q`: **78 testes passaram** (75 em `store/*` + 3 em `repeat`), 0 falhas.
- `cargo check --locked --offline -q`: passou.
- `git diff --check`: passou.
- **Não executado:** `npm run build`/testes frontend (backend não alterou contrato nem TypeScript) nem ensaio interativo na janela Tauri. Antes de release, ensaiar a app na janela Tauri para confirmar que os 106 comandos registados com caminhos de módulo respondem como antes.

### Estado atual dos ficheiros principais

- `lib.rs`: composição Tauri, sem lógica de negócio.
- `commands/*`: wrappers finos `#[tauri::command]`; sem SQL nem validação de negócio.
- `store/mod.rs`: `TaskStore` + configuração; `store/*`: domínios com testes ao lado.
- `db/*`: schema, migrações, `now_ms` e testes de migração.
- `models/*`: tipos serde; `validation.rs`; `test_support.rs` (`#[cfg(test)]`).

---

# Refactor do frontend React (2026-12-22)

Objetivo: aplicar a mesma organização por domínio ao frontend, tirar o monólito `src/App.tsx` (2 427 linhas) do centro da aplicação e deixar cada feature com os seus componentes, hooks e utilitários. Refactor mecânico: sem alterar UI, textos, estilos, nomes de comandos Tauri nem contratos de dados.

## Estrutura final

```
src/
  main.tsx
  app/
    App.tsx                 # composição: estado global, efeitos, navegação, layout
    useAppMenus.ts          # menus da barra lateral, popovers, toast
  components/
    Icon.tsx
  lib/
    date.ts
  types/                    # tipos partilhados por domínio (inalterado)
  style.css
  features/
    tasks/    TaskRow, TaskDetailPanel, TaskListView, TaskDialogs, RepeatDialog,
              TaskScheduleDialog, completionSound, useTaskActions
    projects/ ProjectPanel, ProjectHistoryView, ProjectTree, ProjectDialogs,
              projectHistory, useProjects
    savedViews/ SavedViews, ViewDialogs, savedViewFilters, savedViewTemplates, useSavedViews
    tags/     TagDialogs, useTagActions
    time/     useTaskTimer
    backup/   BackupDialog, useBackupManager
    search/   SearchView, useSearch
    settings/ SettingsView, usePreferences
    day/      FinishDayDialog
    schedule/ ScheduleView, scheduleDrag
    planner/  PlannerView
    ideas/    IdeasView
    pomodoro/ PomodoroView, pomodoro
    habits/   HabitsView, habitStreak
```

## O que foi feito, por etapas

1. **Pastas por feature:** todos os componentes/utilitários que estavam soltos em `src/` foram movidos para `src/features/<domínio>/`; partilhados em `src/components/`, `src/lib/`, `src/types/`; imports relativos e caminhos dos testes Node atualizados.
2. **Hooks de domínio extraídos de `App.tsx`:**
   - `usePreferences` (tema e som de conclusão);
   - `useTaskTimer` (timer ativo, tempo por dia, seletor do cabeçalho);
   - `useSearch` (consulta, resultados, loading e debounce);
   - `useBackupManager` (exportar, listar, restaurar/importar e estado do diálogo);
   - `useSavedViews` (vistas, edição, eliminação, ordem/arrasto);
   - `useTagActions` (criar/renomear/eliminar/gerir etiquetas e estados dos diálogos);
   - `useProjects` (projetos, pastas, diálogos, arrasto com Pointer Events, efeito de drop, árvore de pastas/projetos);
   - `useTaskActions` (criação, subtarefas, concluir, arquivar, prazos, mover, duplicar, aninhar, eliminar/desfazer, notas e etiquetas de tarefas);
   - `useAppMenus` (menus popover, posições, foco/escape, cópia de contexto, toast).
3. **Componentes extraídos:** `TaskListView`, `BackupDialog`, `ProjectTree`, `ProjectDialogs` (criar/eliminar/renomear projeto, pastas e mover projeto), `TagDialogs` (criar/renomear/eliminar/picker/gestor), `TaskDialogs` (eliminar tarefa e notas), `ViewDialogs` (eliminar vista).
4. `App.tsx` passou de 2 427 para ~1 090 linhas: mantém o estado de navegação/seleção, efeitos de carregamento, handlers de navegação/pesquisa e composição do layout (barra lateral/cabeçalho).

## Decisões

- Os hooks continuam a usar `invoke` diretamente (como no código anterior); não foi criada uma camada `api.ts` para não misturar refactor com mudança de contrato. Fica como passo opcional futuro.
- O estado partilhado entre domínios (`projects`, `activeProjectId`, `savedViews`, `tags`, etc.) continua em `App.tsx`/hooks e é passado explicitamente aos componentes; não foi introduzido Context/Redux.
- Foram movidos blocos de JSX tal e qual, alterando apenas os nomes para props; não houve mudança de classes CSS, rótulos, atalhos ou fluxo.
- `src/style.css` não foi dividido nesta passagem.

## Verificações

- `npm run build` (`tsc --noEmit && vite build`): passou após cada etapa.
- `node --test tests/*.test.mjs`: **19 testes passaram** (com caminhos atualizados para `src/features/...` e `src/lib/date.ts`).
- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`: sem erros.
- `git diff --check`: executado no fim.
- **Não executado:** ensaio visual/interativo na janela Tauri. Antes de release, percorrer na app real barra lateral, arrasto de projetos/pastas/vistas, vistas guardadas, timer, etiquetas, backups e diálogos para confirmar que os handlers extraídos se comportam como antes.
