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

export function getDetailLessonText(block: HTMLElement): string | null {
  const header = block.querySelector(':scope > .block-header');

  if (!header) return null;

  const group = Array
      .from(header.querySelectorAll('.block-options > div'))
      .map(element => normalize(element.textContent ?? ''))
      .find(text => text.startsWith('Группа:'));
  const title = Array
      .from(header.querySelectorAll('.block-title > div'))
      .map(element => normalize(element.textContent ?? ''))
      .find(text => /^Урок\s/.test(text));

  if (!group || !title) return null;

  const name = group.slice('Группа:'.length).trim();
  const match = title.match(/^Урок\s*(\([^)]*\))\s*:\s*(.+)$/);
  if (!name || !match) return null;
  return `${name} / Урок: ${match[1]} ${match[2].replace(/\.$/, '')}`;
}
