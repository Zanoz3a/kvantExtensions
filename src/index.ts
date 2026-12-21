import './styles.css';
import { getDetailLessonText, getLessonText } from './lesson';
import type { CopyResult } from './lesson';

const marker = 'data-kvant-copy';

function mountButtons(): void {
  if (!location.pathname.startsWith('/admin/teacher-study')) return;
  document.querySelectorAll<HTMLElement>('.block.block-themed').forEach(block => {
    const title = block.querySelector('.block-title')?.textContent?.trim();

    if (title !== 'Следующее занятие') return;

    const materials = Array
        .from(block.querySelectorAll<HTMLAnchorElement>('a.btn'))
        .find(link => link.textContent?.trim() === 'Материалы урока');

    if (!materials || block.querySelector(`[${marker}]`)) return;

    materials.before(createCopyButton(() => getLessonText(block)));
  });
  mountDetailButton();
}

function createCopyButton(getText: () => CopyResult): HTMLElement {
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
      const value = getText();
      if (value && typeof value !== 'string') {
        notice.textContent = value.message;
      } else if (!value) {
        notice.textContent = 'Тема не найдена';
      } else {
        try {
          await navigator.clipboard.writeText(value);
          notice.textContent = 'Скопировано!';
        } catch {
          notice.textContent = 'Не удалось скопировать';
        }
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
    const header = block.querySelector(':scope > .block-header');
    const tabs = block.querySelector(':scope > .block .nav-tabs');

    if (!header || !tabs || block.querySelector(`[${marker}]`)) return;

    const start = Array
        .from(tabs.querySelectorAll('button'))
        .find(button => button.textContent?.trim() === 'Начать урок');

    if (!start) return;

    const wrapper = createCopyButton(() => getDetailLessonText(block));
    wrapper.classList.add('kvant-detail-copy');
    start.before(wrapper);
  });
}

mountButtons();

let scheduled = false;
new MutationObserver(() => {
  if (scheduled) return;

  scheduled = true;
  requestAnimationFrame(() => { scheduled = false; mountButtons(); });
}).observe(document.body, { childList: true, subtree: true });
