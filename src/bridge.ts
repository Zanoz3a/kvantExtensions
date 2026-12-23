export type LessonReply = { text: string } | { message: string };

type Sender = { tab?: { id?: number }; url?: string };
type Listener = (message: unknown, sender: Sender, respond: (reply: LessonReply) => void) => boolean | void;

export const extension = (globalThis as unknown as {
  chrome: {
    runtime: {
      sendMessage(message: unknown): Promise<LessonReply>;
      onMessage: { addListener(listener: Listener): void };
    };
    tabs: {
      create(options: { url: string; active: boolean }): Promise<{ id?: number }>;
      remove(id: number): Promise<void>;
      onRemoved: { addListener(listener: (id: number) => void): void };
    };
  };
}).chrome;

export const helperHash = '#kvant-copy-helper';
