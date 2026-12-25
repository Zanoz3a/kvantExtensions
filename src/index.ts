import './styles.css';
import { getDetailLessonText, getLessonText } from './lesson';
import type { CopyResult } from './lesson';
import { extension, helperHash } from './bridge';
import { readHelperLesson } from './helper';

const marker = 'data-kvant-copy';

function mountButtons(): void {
  const isLessonList = /^\/admin\/teacher-study(?:-archive)?\/?$/.test(location.pathname);
  const isLessonDetails = /^\/admin\/teacher-study\/\d+\/?$/.test(location.pathname);
  if (!isLessonList && !isLessonDetails) return;

  if (isLessonDetails) mountDetailButton();
  if (!isLessonList) return;

  document.querySelectorAll<HTMLElement>('.block.block-themed').forEach(block => {
    if (block.closest('.modal, [role="dialog"], [aria-modal="true"]')) return;
    const header = block.querySelector(':scope > .block-header');
    const title = header?.querySelector(':scope > .block-title')?.textContent?.trim();
    const hasLessonContent = Boolean(
      block.querySelector(':scope > .block-content h4') &&
      header?.querySelector(':scope > .block-options > time')
    );
    if (!hasLessonContent || !title || !['Следующее занятие', 'Ближайшее занятие', 'Прошедшее занятие'].includes(title)) return;
    if (block.querySelector(`[${marker}]`)) return;

    const wrapper = createCopyButton(() => getScheduleText(block));
    const actionRow = block.querySelector<HTMLElement>('.block-content .d-flex.justify-content-end');
    if (actionRow) {
      actionRow.prepend(wrapper);
      return;
    }

    const row = document.createElement('div');
    row.className = 'kvant-card-actions';
    row.append(wrapper);
    (block.querySelector('.block-content') ?? block).append(row);
  });
}

function getScheduleText(block: HTMLElement): CopyResult | Promise<CopyResult> {
  const text = getLessonText(block);
  if (text && !/^[—–-] \/ /.test(text)) return text;
  const details = Array.from(block.querySelectorAll<HTMLAnchorElement>('a.btn'))
    .find(link => link.textContent?.trim() === 'Детали урока');
  if (!details) return { message: 'Ссылка урока не найдена' };
  return extension.runtime.sendMessage({ type: 'kvant-request', url: details.href })
    .then(reply => 'text' in reply ? reply.text : reply)
    .catch(() => ({ message: 'Не удалось загрузить урок' }));
}

function createCopyButton(getText: () => CopyResult | Promise<CopyResult>): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'kvant-copy-button';
    button.setAttribute(marker, '');
    button.textContent = 'Копировать тему урока';

    const notice = document.createElement('span');
    notice.className = 'kvant-copy-notice';
    notice.setAttribute('role', 'status');

    let timer: ReturnType<typeof setTimeout>;

    button.addEventListener('click', async () => {
      const result = getText();
      try {
        if (result instanceof Promise) {
          notice.textContent = 'Загрузка урока…';
          const blob = result.then(value => {
            if (typeof value !== 'string' || !value) {
              throw new Error(value && typeof value !== 'string' ? value.message : 'Тема не найдена');
            }
            return new Blob([value], { type: 'text/plain' });
          });
          // Start the clipboard operation during the click, before the lesson loads.
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
          notice.textContent = 'Скопировано!';
        } else if (typeof result === 'string' && result) {
          await navigator.clipboard.writeText(result);
          notice.textContent = 'Скопировано!';
        } else {
          notice.textContent = result && typeof result !== 'string' ? result.message : 'Тема не найдена';
        }
      } catch {
        const value = await result;
        notice.textContent = value && typeof value !== 'string' ? value.message : 'Не удалось скопировать';
      }
      clearTimeout(timer);
      timer = setTimeout(() => { notice.textContent = ''; }, 2000);
    });

    const wrapper = document.createElement('span');
    wrapper.className = 'kvant-copy-wrap';
    wrapper.append(button, notice);

    return wrapper;
}

function mountDetailButton(): void {
  if (!/^\/admin\/teacher-study\/\d+\/?$/.test(location.pathname)) return;

  document.querySelectorAll<HTMLElement>('.block.block-themed').forEach(block => {
    if (block.closest('.modal, [role="dialog"], [aria-modal="true"]')) return;
    const tabs = block.querySelector(':scope > .block .nav-tabs');
    const header = block.querySelector(':scope > .block-header');
    const titleParts = Array.from(header?.querySelectorAll(':scope > .block-title > div') ?? [])
      .map(part => part.textContent?.trim() ?? '');
    const isLessonHeader = titleParts.some(part => /^Курс:/.test(part)) &&
      titleParts.some(part => /^Урок\s/.test(part));
    if (!header || !isLessonHeader || block.querySelector(`[${marker}]`)) return;

    const wrapper = createCopyButton(() => getDetailLessonText(block));
    wrapper.classList.add('kvant-detail-copy');
    if (tabs) {
      tabs.append(wrapper);
    } else {
      const row = document.createElement('div');
      row.className = 'kvant-card-actions';
      row.append(wrapper);
      (block.querySelector('.block-content') ?? block).prepend(row);
    }
  });
}

if (location.hash === helperHash && /^\/admin\/teacher-study\/\d+\/?$/.test(location.pathname)) {
  readHelperLesson();
} else {
mountButtons();

let scheduled = false;
new MutationObserver(() => {
  if (scheduled) return;

  scheduled = true;
  requestAnimationFrame(() => { scheduled = false; mountButtons(); });
}).observe(document.body, { childList: true, subtree: true });
}
