import assert from 'node:assert/strict';
import test from 'node:test';
import { ACCENT_PRESETS, DEFAULT_ACCENT, accentPreset, resolveAccentId } from '../src/features/settings/accent.ts';

test('paleta de cores da app tem identificadores únicos, nomes e cores válidas', () => {
  const ids = ACCENT_PRESETS.map((preset) => preset.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes(DEFAULT_ACCENT));
  for (const preset of ACCENT_PRESETS) {
    assert.ok(preset.label.trim().length > 0);
    assert.match(preset.dark, /^#[0-9a-f]{6}$/i);
    assert.match(preset.light, /^#[0-9a-f]{6}$/i);
  }
});

test('preferência inválida volta à cor predefinida', () => {
  assert.equal(resolveAccentId(null), DEFAULT_ACCENT);
  assert.equal(resolveAccentId('desconhecida'), DEFAULT_ACCENT);
  assert.equal(resolveAccentId('blue'), 'blue');
  assert.equal(accentPreset('blue').label, 'Azul');
});
