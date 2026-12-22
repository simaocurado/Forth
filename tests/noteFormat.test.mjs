import assert from 'node:assert/strict';
import test from 'node:test';
import { notePreviewText, parseInline, parseNoteBody } from '../src/features/ideas/noteFormat.ts';

test('nota interpreta títulos, listas, checklist, citação e parágrafos', () => {
  const blocks = parseNoteBody('# Plano\n\n## Hoje\n- comprar pão\n- [ ] enviar email\n- [x] ler livro\n> foco primeiro\n\n---\nTexto normal');
  assert.deepEqual(blocks.map((block) => block.kind), ['heading', 'heading', 'list', 'checklist', 'quote', 'rule', 'paragraph']);
  assert.deepEqual(blocks[0], { kind: 'heading', level: 1, text: 'Plano' });
  assert.deepEqual(blocks[1], { kind: 'heading', level: 2, text: 'Hoje' });
  assert.deepEqual(blocks[3].items, [{ checked: false, text: 'enviar email' }, { checked: true, text: 'ler livro' }]);
});

test('formatação inline interpreta negrito, itálico e código', () => {
  assert.deepEqual(parseInline('Isto é **forte**, *leve* e `código`.'), [
    { kind: 'text', text: 'Isto é ' },
    { kind: 'bold', text: 'forte' },
    { kind: 'text', text: ', ' },
    { kind: 'italic', text: 'leve' },
    { kind: 'text', text: ' e ' },
    { kind: 'code', text: 'código' },
    { kind: 'text', text: '.' },
  ]);
});

test('preview de cartão remove marcação', () => {
  assert.equal(notePreviewText('# Título\n- [ ] Tarefa **importante**\n> Nota'), 'Título\nTarefa importante\nNota');
});
