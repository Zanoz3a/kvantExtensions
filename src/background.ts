import { extension, helperHash } from './bridge';
import type { LessonReply } from './bridge';

type Pending = { respond: (reply: LessonReply) => void; timer: ReturnType<typeof setTimeout> };
const pending = new Map<number, Pending>();

function finish(id: number, reply: LessonReply, close = true): void {
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  clearTimeout(entry.timer);
  entry.respond(reply);
  if (close) void extension.tabs.remove(id).catch(() => {});
}

extension.tabs.onRemoved.addListener(id => finish(id, { message: 'Вкладка урока закрыта' }, false));
extension.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || typeof message !== 'object') return;
  const data = message as { type?: string; url?: string; reply?: LessonReply };
  if (data.type === 'kvant-result' && sender.tab?.id !== undefined && data.reply) {
    finish(sender.tab.id, data.reply);
    return;
  }
  if (data.type !== 'kvant-request' || !data.url) return;
  let url: URL;
  try { url = new URL(data.url); } catch { respond({ message: 'Некорректная ссылка урока' }); return; }
  if (!sender.url || new URL(sender.url).origin !== 'https://erp.kvantastica.ru' ||
      url.origin !== 'https://erp.kvantastica.ru' || !/^\/admin\/teacher-study\/\d+\/?$/.test(url.pathname)) {
    respond({ message: 'Некорректная ссылка урока' });
    return;
  }
  url.search = '?tab=plan';
  url.hash = helperHash;
  extension.tabs.create({ url: url.href, active: false }).then(tab => {
    if (tab.id === undefined) { respond({ message: 'Не удалось открыть урок' }); return; }
    const id = tab.id;
    const timer = setTimeout(() => finish(id, { message: 'Урок не загрузился за 20 секунд. Попробуй открыть самостоятельно' }), 20000);
    pending.set(id, { respond, timer });
  }).catch(() => respond({ message: 'Не удалось открыть урок' }));
  return true;
});
