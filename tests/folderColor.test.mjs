import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_FOLDER_COLOR, FOLDER_COLOR_PRESETS, normalizeFolderColor } from '../src/features/projects/folderColor.ts';

test('paleta de cores das pastas tem cores hexadecimais únicas e válidas', () => {
  const colors = FOLDER_COLOR_PRESETS.map((preset) => preset.value);
  assert.equal(new Set(colors).size, colors.length);
  assert.ok(colors.includes(DEFAULT_FOLDER_COLOR));
  for (const preset of FOLDER_COLOR_PRESETS) {
    assert.ok(preset.label.trim().length > 0);
    assert.match(preset.value, /^#[0-9a-f]{6}$/);
  }
});

test('cor de pasta antiga ou inválida volta à cor predefinida', () => {
  assert.equal(normalizeFolderColor(null), DEFAULT_FOLDER_COLOR);
  assert.equal(normalizeFolderColor('  '), DEFAULT_FOLDER_COLOR);
  assert.equal(normalizeFolderColor('#12345'), DEFAULT_FOLDER_COLOR);
  assert.equal(normalizeFolderColor('#ABCDEF'), '#abcdef');
  assert.equal(normalizeFolderColor('#3B82F6'), '#3b82f6');
});
