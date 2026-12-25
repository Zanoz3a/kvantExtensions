import { getStudent } from './student';

export type CopyResult = string | null | { message: string };

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function getLessonText(block: HTMLElement): string | null {
  const options = block.querySelector('.block-options');
  const group = Array
      .from(options?.querySelectorAll('div') ?? [])
      .map(element => normalize(element.textContent ?? ''))
      .find(text => text.startsWith('Группа:'));
  const lesson = Array
      .from(block.querySelectorAll('h4'))
      .map(element => normalize(element.textContent ?? ''))
      .find(text => text.startsWith('Урок:'));

  if (!group || !lesson) return null;

  const name = group.slice('Группа:'.length).trim();
  const topic = lesson.replace(/\.$/, '');

  return name && topic ? `${name} / ${topic}` : null;
}

export function getDetailLessonText(block: HTMLElement): CopyResult {
  const header = block.querySelector(':scope > .block-header');

  if (!header) return { message: 'Не найден заголовок урока. Попробуй обновить страницу' };

  const group = Array
      .from(header.querySelectorAll('.block-options > div'))
      .map(element => normalize(element.textContent ?? ''))
      .find(text => text.startsWith('Группа:'));
  const title = Array
      .from(header.querySelectorAll('.block-title > div'))
      .map(element => normalize(element.textContent ?? ''))
      .find(text => /^Урок\s/.test(text));

  if (!group) return { message: 'Не найдено поле «Группа» в карточке урока. Придется посмотреть тебе' };
  if (!title) return { message: 'Не найдена тема урока в заголовке' };

  let name = group.slice('Группа:'.length).trim();
  const match = title.match(/^Урок\s*(\([^)]*\))\s*:\s*(.+)$/);
  if (!match) return { message: 'Не получилось разобрать тему или номер урока' };
  if (!name || /^[—–-]$/.test(name)) {
    const student = getStudent(block);
    if (student.kind === 'multiple') return { message: 'В уроке несколько учеников. Я не знаю, какого копировать' };
    if (student.kind === 'unavailable') return { message: 'Не найдена таблица с учениками' };
    if (student.kind === 'empty') return { message: 'Таблица с учениками внутри урока пуста' };
    if (student.kind !== 'student') return null;
    name = student.name;
  }
  return `${name} / Урок: ${match[1]} ${match[2].replace(/\.$/, '')}`;
}
