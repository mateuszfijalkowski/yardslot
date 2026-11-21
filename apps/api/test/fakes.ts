import {
  type EnqueueOptions,
  MailQueue,
  type MailJob,
} from '../src/modules/notifications/mail/mail-queue.js';
import {
  type MailMessage,
  MailTransport,
} from '../src/modules/notifications/mail/mail-transport.js';

/** Kolejka maili w pamięci – testy sprawdzają, CO zostało zlecone, bez Redisa. */
export class InMemoryMailQueue extends MailQueue {
  readonly jobs: { job: MailJob; options: EnqueueOptions }[] = [];
  readonly removed: string[] = [];

  async enqueue(job: MailJob, options: EnqueueOptions = {}): Promise<void> {
    if (options.jobId && options.keepExisting) {
      if (this.jobs.some((j) => j.options.jobId === options.jobId)) return;
    } else if (options.jobId) {
      await this.remove(options.jobId);
    }
    this.jobs.push({ job, options });
  }

  remove(jobId: string): Promise<void> {
    this.removed.push(jobId);
    const index = this.jobs.findIndex((j) => j.options.jobId === jobId);
    if (index >= 0) this.jobs.splice(index, 1);
    return Promise.resolve();
  }

  /** Zadania mailowe dla awizacji (szablony w kolejności zlecenia). */
  templatesFor(appointmentId: string): string[] {
    return this.jobs
      .map((j) => j.job)
      .filter((j) => j.type === 'appointment' && j.appointmentId === appointmentId)
      .map((j) => (j.type === 'appointment' ? j.template : ''));
  }

  clear(): void {
    this.jobs.length = 0;
    this.removed.length = 0;
  }
}

/** Transport, który zapamiętuje wiadomości zamiast je wysyłać. */
export class RecordingMailTransport extends MailTransport {
  readonly sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  clear(): void {
    this.sent.length = 0;
  }
}

/** Zdarzenia publikowane są synchronicznie, ale kanały kolejkują asynchronicznie – chwila na mikrozadania. */
export const flushAsync = () => new Promise((resolve) => setTimeout(resolve, 20));
