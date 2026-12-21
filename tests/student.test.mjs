import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/student.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 }
}).outputText;
const { getStudent } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

function makeBlock(names) {
  const headers = ['', 'Ученик', 'Прогресс урока'].map(textContent => ({ textContent }));
  const rows = names.map(name => ({
    cells: ['', name, '---'].map(textContent => ({ textContent }))
  }));
  const table = { querySelectorAll: selector => selector === 'thead th' ? headers : rows };
  return { querySelectorAll: () => [table] };
}

test('reads one student and normalizes whitespace', () => {
  assert.deepEqual(getStudent(makeBlock(['  Олег  Шеремеев '])), { kind: 'student', name: 'Олег Шеремеев' });
});

test('does not choose a student when there are several', () => {
  assert.deepEqual(getStudent(makeBlock(['Олег', 'Анна'])), { kind: 'multiple' });
});

test('reports an empty student column', () => {
  assert.deepEqual(getStudent(makeBlock([' '])), { kind: 'empty' });
});

test('reports a missing table', () => {
  assert.deepEqual(getStudent({ querySelectorAll: () => [] }), { kind: 'unavailable' });
});
