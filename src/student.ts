export type StudentResult =
  | { kind: 'student'; name: string }
  | { kind: 'multiple' | 'unavailable' | 'empty' };

export function getStudent(block: HTMLElement): StudentResult {
  const tables = block.querySelectorAll<HTMLTableElement>('.tab-content table');
  for (const table of tables) {
    const headers = Array.from(table.querySelectorAll('thead th'));
    const column = headers.findIndex(cell => cell.textContent?.trim() === 'Ученик');
    if (column < 0) continue;

    const names = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody tr'))
      .filter(row => row.cells.length === headers.length)
      .map(row => row.cells[column]?.textContent?.replace(/\s+/g, ' ').trim() ?? '')
      .filter(Boolean);
    if (names.length > 1) return { kind: 'multiple' };
    if (names.length === 1) return { kind: 'student', name: names[0] };
    return { kind: 'empty' };
  }
  return { kind: 'unavailable' };
}
