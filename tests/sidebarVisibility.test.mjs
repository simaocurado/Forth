import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SIDEBAR_VISIBILITY, SIDEBAR_SECTIONS, readSidebarVisibility } from '../src/features/settings/sidebarVisibility.ts';

test('barra lateral mostra todas as secções por predefinição', () => {
  assert.deepEqual(readSidebarVisibility(null), DEFAULT_SIDEBAR_VISIBILITY);
  assert.ok(SIDEBAR_SECTIONS.every((section) => DEFAULT_SIDEBAR_VISIBILITY[section.id] === true));
});

test('preferência guardada oculta apenas as secções desativadas', () => {
  const visibility = readSidebarVisibility(JSON.stringify({ views: false, notes: false, planner: true }));
  assert.equal(visibility.views, false);
  assert.equal(visibility.notes, false);
  assert.equal(visibility.planner, true);
  assert.equal(visibility.projects, true);
  assert.equal(visibility.schedule, true);
  assert.equal(visibility.pomodoro, true);
});

test('preferência inválida volta ao estado por predefinição', () => {
  assert.deepEqual(readSidebarVisibility('não é json'), DEFAULT_SIDEBAR_VISIBILITY);
  assert.deepEqual(readSidebarVisibility('[]'), DEFAULT_SIDEBAR_VISIBILITY);
  assert.deepEqual(readSidebarVisibility('{"views":"não"}'), DEFAULT_SIDEBAR_VISIBILITY);
});
