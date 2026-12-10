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

## Limites da migração

- Não alterar `../todo` como parte do port sem pedido explícito.
- Não eliminar dados da aplicação original durante importação ou testes.
- Tratar sync e formatos persistidos como contratos de compatibilidade: ler `../todo/docs/sync-and-op-log/` e testar versões antiga/nova antes de afirmar interoperabilidade.
