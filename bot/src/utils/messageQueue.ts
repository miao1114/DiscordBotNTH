type UpdateTask = () => Promise<void>;

interface QueueEntry {
  timer: NodeJS.Timeout | null;
  firstQueuedAt: number;
  latestTask: UpdateTask;
  inFlight: Promise<void> | null;
  pendingWhileInFlight: boolean;
}

const queueMap = new Map<string, QueueEntry>();

const DEFAULT_DELAY_MS = 1300;
const MAX_WAIT_MS = 2600;

async function runEntry(key: string, entry: QueueEntry): Promise<void> {
  if (entry.inFlight) {
    entry.pendingWhileInFlight = true;
    return;
  }

  const execute = async () => {
    try {
      await entry.latestTask();
    } catch (err) {
      console.error(`[MessageQueue] Lỗi cập nhật "${key}":`, err);
    }
  };

  entry.inFlight = (async () => {
    do {
      entry.pendingWhileInFlight = false;
      await execute();
    } while (entry.pendingWhileInFlight);
  })();

  try {
    await entry.inFlight;
  } finally {
    entry.inFlight = null;
    if (!entry.timer && !entry.pendingWhileInFlight) {
      queueMap.delete(key);
    }
  }
}

/**
 * Lên lịch cập nhật tin nhắn theo cơ chế debounce để tránh Discord Rate Limit
 * khi nhiều người bấm báo danh hoặc tuyển Scrim cùng lúc.
 */
export function scheduleMessageUpdate(
  key: string,
  task: UpdateTask,
  delayMs = DEFAULT_DELAY_MS
): void {
  const now = Date.now();
  let entry = queueMap.get(key);

  if (!entry) {
    entry = {
      timer: null,
      firstQueuedAt: now,
      latestTask: task,
      inFlight: null,
      pendingWhileInFlight: false,
    };
    queueMap.set(key, entry);
  } else {
    entry.latestTask = task;
  }

  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }

  const elapsed = now - entry.firstQueuedAt;
  const effectiveDelay = elapsed >= MAX_WAIT_MS ? 50 : Math.min(delayMs, MAX_WAIT_MS - elapsed);

  entry.timer = setTimeout(() => {
    if (!entry) return;
    entry.timer = null;
    entry.firstQueuedAt = Date.now();
    void runEntry(key, entry);
  }, effectiveDelay);
}

/**
 * Hủy debounce đang chờ (nếu có) và thực thi cập nhật ngay lập tức (dùng khi chốt sổ).
 */
export async function flushMessageUpdate(key: string, task: UpdateTask): Promise<void> {
  let entry = queueMap.get(key);
  if (!entry) {
    entry = {
      timer: null,
      firstQueuedAt: Date.now(),
      latestTask: task,
      inFlight: null,
      pendingWhileInFlight: false,
    };
    queueMap.set(key, entry);
  } else {
    entry.latestTask = task;
  }

  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }

  if (entry.inFlight) {
    entry.pendingWhileInFlight = true;
    await entry.inFlight;
    return;
  }

  await runEntry(key, entry);
}
