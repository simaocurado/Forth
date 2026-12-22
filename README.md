<p align="center">
  <img src="public/logoForth.png" width="96" alt="Logotipo do Forth" />
</p>

<h1 align="center">Forth</h1>

<p align="center">Tarefas, projetos, notas e tempo num só lugar — local, rápido e sem contas.</p>

<p align="center">
  <a href="https://github.com/simaocurado/Forth/releases">Transferências</a>
  ·
  <a href="#funcionalidades">Funcionalidades</a>
  ·
  <a href="#desenvolvimento">Desenvolvimento</a>
  ·
  <a href="#licença">Licença</a>
</p>

## Sobre

**Forth** é uma aplicação desktop local para organizar tarefas, projetos, notas e tempo. Funciona offline, guarda os dados numa base SQLite no próprio computador e está disponível para **macOS**, **Windows** e **Linux**.

Construída com **Tauri 2**, **Rust**, **React 19**, **TypeScript** e **Vite**, com uma interface em português, tema claro/escuro e atalhos de teclado.

## Funcionalidades

### Tarefas

- Tarefas e subtarefas, com edição inline do título.
- Concluir/reabrir com animação breve, som opcional e **Desfazer** após eliminação.
- Prazos, agendamento por dia ou dia/hora, repetição (diária, semanal, mensal ou anual) e estimativa em minutos.
- Cronómetro por tarefa e registo de tempo diário.
- Notas e anexos locais até 5 MB por ficheiro.
- Etiquetas, backlog, reordenação e menu de contexto com ícones.
- Ordenação em todas as listas por **Ordem manual**, **Nome**, **Data**, **Criação** ou **Estimativa**, com direção crescente/decrescente.

### Projetos e pastas

- Projetos com ícone, cor, notas e pastas hierárquicas com cor.
- **Caixa de entrada** sempre disponível.
- Concluir, arquivar e reabrir projetos.
- Separador **Arquivadas** por projeto, com tarefas arquivadas agrupadas por dia e ação **Restaurar**.
- **Histórico** com resumo anual, distribuição mensal em gráfico, detalhe diário/semanal e cópia CSV.
- **Métricas** com totais anuais e mapa de calor de atividade.

### Hoje e Encerrar o dia

- Vista **Hoje** com tarefas agendadas, concluídas e ordenação própria.
- **Encerrar o dia** como página na aplicação, em três passos: **Revisão**, **Avaliar** e **Plano**.
- Resumo do dia, escalas de impacto/energia, reflexão, disponibilidade para o dia seguinte e tarefa opcional para amanhã.
- Arquivamento das tarefas concluídas e restauro posterior.

### Vistas guardadas

- Vistas em **Lista**, **Kanban** e **Matriz de Eisenhower** (2×2).
- Secções/colunas com filtros por projeto, etiquetas, estado, agendamento e backlog.
- Cartões arrastáveis entre colunas, ordem manual guardada e criação rápida de tarefas por secção.
- Colunas de Kanban com largura fixa e scroll horizontal quando não cabem na janela.

### Planeador e Horário

- **Planeador** de cinco dias com tarefas e blocos pessoais, arrasto entre dias e capacidade configurável por dia através da engrenagem de cada coluna.
- **Horário** com vistas **Dia**, **Semana** e **Mês**.
- Blocos pessoais únicos ou semanais, criados por clique ou arrasto, movidos e redimensionados na grelha.
- Clicar numa tarefa no Horário abre um modal com detalhes e o botão **Ir para tarefa**; clicar num bloco abre a edição/eliminação.
- Barra lateral **Horário de hoje** com linha do tempo e arrasto de tarefas de qualquer lista para um intervalo de 30 minutos.

### Notas, Pesquisa e Pomodoro

- **Notas** com título, texto em Markdown simples, barra de formatação (títulos, negrito, itálico, listas, checklist, citação), modo **Ler** e anexos locais.
- **Pesquisa** global (`Shift+F`) agrupada em Projetos, Tarefas e Eliminadas, com destaque do termo e restauro direto.
- **Pomodoro** com foco, pausa curta e pausa longa, intervalos configuráveis, som no fim da fase e indicador flutuante fora da vista Pomodoro.

### Personalização e dados

- Temas **Escuro**, **Luz** e **Sistema**, com cor de destaque configurável.
- Barra lateral configurável: ativar/ocultar **Vistas**, **Projetos**, **Planeador**, **Horário**, **Notas** e **Pomodoro**.
- Interface de configurações com pesquisa, separadores e rodapé com versão, change log, logs e sugestões.
- **Backups** em JSON do Forth, com exportação, lista de backups e restauro com cópia de segurança prévia.
- Todos os dados ficam no computador; a aplicação não exige conta nem ligação à internet.

## Instalação

Descarrega o instalador mais recente em [**Releases**](https://github.com/simaocurado/Forth/releases):

| Sistema | Ficheiros |
| --- | --- |
| macOS | `Forth_universal.app.tar.gz`, `Forth-1.0.0_universal.dmg` |
| Windows | `Forth_1.0.0_x64_en-US.msi`, `Forth_1.0.0_x64-setup.exe` |
| Linux | `Forth_1.0.0_amd64.deb`, `Forth_1.0.0_amd64.AppImage`, `Forth-1.0.0-1.x86_64.rpm` |

> As builds são locais e não assinadas. No macOS pode ser necessário abrir com **botão direito → Abrir** ou permitir nas Definições de Privacidade e Segurança; no Windows, o SmartScreen pode pedir **Mais informações → Executar mesmo assim**. Em Linux, o AppImage pode precisar de permissão de execução (`chmod +x`).

## Desenvolvimento

Pré-requisitos: **Node.js/npm**, **Rust/Cargo** e as [dependências de sistema do Tauri](https://v2.tauri.app/start/prerequisites/) para o sistema operativo.

```bash
npm install
npm run tauri dev
```

Para validar:

```bash
npm run build
node --test tests/*.test.mjs
cd src-tauri && cargo test --locked
```

### Build local

```bash
# Executável nativo (sem bundle)
npm run tauri build -- --no-bundle

# macOS: aplicação .app com ícone
npm run tauri build -- --bundles app --config src-tauri/tauri.bundle.conf.json --no-sign

# Linux / Windows: gerar bundles no respetivo sistema
npm run tauri build -- --config src-tauri/tauri.bundle.conf.json
```

O executável simples fica em `src-tauri/target/release/forth`; no macOS, o bundle fica em `src-tauri/target/release/bundle/macos/Forth.app`.

### Build para macOS, Windows e Linux

O workflow `.github/workflows/build-desktop.yml` compila automaticamente as três plataformas no GitHub Actions:

- **Actions → Build desktop apps → Run workflow** gera artefactos descarregáveis (`forth-macos`, `forth-linux`, `forth-windows`);
- enviar uma tag `v*` cria também um **draft release** com os instaladores anexados.

Para lançar uma versão:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Depois basta rever o draft em **Releases** e publicar.

## Estrutura do projeto

```text
src/
  app/           # composição da aplicação, navegação e menus
  components/    # componentes partilhados (Dialog, Icon, ColorField)
  features/
    tasks/       # tarefas, subtarefas, ordenação, diálogos e detalhes
    projects/    # projetos, pastas, histórico, métricas e arquivadas
    savedViews/  # Lista, Kanban, Matriz e editor de vistas
    planner/     # Planeador e disponibilidade diária
    schedule/    # Horário, barra de hoje e arrasto
    ideas/       # Notas, editor e anexos
    pomodoro/    # Pomodoro, intervalos e som
    search/      # pesquisa global
    settings/    # preferências, temas e barra lateral
    day/         # Encerrar o dia
    backup/      # exportação e restauro de backups
    tags/        # etiquetas
    time/        # cronómetro por tarefa
  lib/           # utilitários partilhados (datas, áudio, versão)
  types/         # tipos TypeScript
  style.css      # estilos globais
src-tauri/
  src/           # backend Rust (comandos, store por domínio, SQLite)
  icons/         # ícones da aplicação
  tauri.conf.json
  tauri.bundle.conf.json
tests/           # testes de utilitários TypeScript (node --test)
docs/            # documentação e referências visuais
```

## Atalhos úteis

| Atalho | Ação |
| --- | --- |
| `Shift+F` | Abrir a pesquisa global |
| `a` (tarefa focada) | Adicionar subtarefa |
| `Alt+↑` / `Alt+↓` | Mover tarefa ou subtarefa |
| `Backspace` (tarefa focada) | Pedir eliminação |
| `Shift+F10` / tecla de menu | Abrir menu de contexto |
| `Esc` | Fechar diálogo, menu ou edição |

## Dados e privacidade

- Os dados são guardados localmente numa base **SQLite** gerida pelo Tauri.
- Os backups ficam na pasta de dados da aplicação, em `backups/`.
- Restaurar um backup substitui os dados atuais e cria antes uma cópia `pre-import-*.sqlite3`.
- Não existe sincronização na nuvem nem envio de dados para servidores externos.

## Tecnologia

- [Tauri 2](https://v2.tauri.app/) + Rust
- [React 19](https://react.dev/) + TypeScript + [Vite](https://vite.dev/)
- SQLite via `rusqlite` (bundled)
- Material Symbols Outlined ([licença Apache 2.0](public/fonts/LICENSE-APACHE-2.0.txt))

## Licença

Este projeto está licenciado sob a **GNU General Public License v3.0** — consulta [LICENSE](LICENSE).

## Créditos

Feito por **Simão Curado**.

Sugestões, ideias ou problemas: abre uma [issue](https://github.com/simaocurado/Forth/issues) no repositório.
