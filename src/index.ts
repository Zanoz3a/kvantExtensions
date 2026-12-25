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
  if (!details) return { message: 'В карточке не найдена ссылка' };
  return extension.runtime.sendMessage({ type: 'kvant-request', url: details.href })
    .then(reply => 'text' in reply ? reply.text : reply)
    .catch(() => ({ message: 'Не получен ответ от страницы урока' }));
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
    let isCopying = false;

    function showNotice(message: string, state: 'success' | 'error' | 'loading', duration = 4000): void {
      clearTimeout(timer);
      notice.dataset.state = state;
      notice.setAttribute('role', state === 'error' ? 'alert' : 'status');
      notice.textContent = message;
      if (duration > 0) timer = setTimeout(() => { notice.textContent = ''; }, duration);
    }

    button.addEventListener('click', async () => {
      if (isCopying) return;
      isCopying = true;
      button.disabled = true;

      let result: CopyResult | Promise<CopyResult> = null;
      try {
        try {
          result = getText();
        } catch {
          showNotice('Не удалось подготовить текст. Попробуй обновить страницу', 'error');
          return;
        }
        if (result instanceof Promise) {
          showNotice('Копируется...', 'loading', 0);
          const blob = result.then(value => {
            if (typeof value !== 'string' || !value) {
              throw new Error(value && typeof value !== 'string' ? value.message : 'Не удалось прочитать тему урока');
            }
            return new Blob([value], { type: 'text/plain' });
          });
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
          showNotice('Тема урока скопирована.', 'success', 2500);
        } else if (typeof result === 'string' && result) {
          await navigator.clipboard.writeText(result);
          showNotice('Тема урока скопирована.', 'success', 2500);
        } else if (result && typeof result !== 'string') {
          showNotice(result.message, 'error');
        } else {
          showNotice('Не удалось прочитать тему урока. Попробуй обновить страницу', 'error');
        }
      } catch {
        let value: CopyResult = null;
        if (result) {
          try { value = await result; } catch { value = null; }
        }
        if (value && typeof value !== 'string') {
          showNotice(value.message, 'error');
        } else {
          showNotice('Не удалось записать текст в буфер обмена. Проверь разрешения браузера', 'error', 5500);
        }
      } finally {
        isCopying = false;
        button.disabled = false;
      }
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
