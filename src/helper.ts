import { extension } from './bridge';
import type { LessonReply } from './bridge';
import { getDetailLessonText } from './lesson';

export function readHelperLesson(): void {
  const deadline = Date.now() + 17000;
  let openedProgress = false;
  let foundLessonCard = false;
  function send(reply: LessonReply): void {
    void extension.runtime.sendMessage({ type: 'kvant-result', reply }).catch(() => {});
  }
  function check(): void {
    const block = Array.from(document.querySelectorAll<HTMLElement>('.block.block-themed'))
      .find(element => element.querySelector(':scope > .block-header .block-title > div') &&
        element.querySelector(':scope > .block .nav-tabs'));
    if (block) {
      foundLessonCard = true;
      const result = getDetailLessonText(block);
      if (typeof result === 'string') { send({ text: result }); return; }
      if (result && result.message.startsWith('В уроке несколько')) { send(result); return; }
      if (!openedProgress) {
        const tab = Array.from(block.querySelectorAll<HTMLElement>('.nav-tabs a'))
          .find(link => link.textContent?.trim() === 'Прогресс урока');
        if (tab) { openedProgress = true; tab.click(); }
      }
    }
    if (Date.now() >= deadline) {
      if (!foundLessonCard) {
        send({ message: 'Не загрузилась карточка урока. Попробуй копировать через карточку урока' });
      } else if (openedProgress) {
        send({ message: 'Не удалось получить имя из вкладки «Прогресс урока». Придется попробовать тебе, вот у меня не вышло(' });
      } else {
        send({ message: 'Не удалось прочитать данные урока. Попробуй копировать через карточку урока' });
      }
      return;
    }
    setTimeout(check, 250);
  }
  check();
}
