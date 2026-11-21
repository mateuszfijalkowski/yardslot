import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '../../../config/env.js';

export interface MailAttachment {
  filename: string;
  content: Buffer | string;
  contentType: string;
  /** Identyfikator do osadzenia w treści (`<img src="cid:…">`). */
  cid?: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  /** Wersja tekstowa – dla klientów bez HTML i filtrów antyspamowych. */
  text: string;
  attachments?: MailAttachment[];
}

/** Wysyłka gotowej wiadomości. Abstrakcja – w testach podmieniana na nagrywającą implementację. */
export abstract class MailTransport {
  abstract send(message: MailMessage): Promise<void>;
}

/** SMTP przez nodemailer (w dev: Mailpit, podgląd na http://localhost:8025). */
@Injectable()
export class SmtpMailTransport extends MailTransport implements OnModuleDestroy {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<Env, true>) {
    super();
    const user = config.get('SMTP_USER', { infer: true });
    const pass = config.get('SMTP_PASSWORD', { infer: true });
    this.from = config.get('MAIL_FROM', { infer: true });
    this.transporter = nodemailer.createTransport({
      host: config.get('SMTP_HOST', { infer: true }),
      port: config.get('SMTP_PORT', { infer: true }),
      secure: config.get('SMTP_SECURE', { infer: true }),
      ...(user && pass && { auth: { user, pass } }),
      pool: true,
      maxConnections: 3,
    });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments: message.attachments?.map((a) => ({
        filename: a.filename,
        content: a.content,
        contentType: a.contentType,
        ...(a.cid && { cid: a.cid }),
      })),
    });
  }

  onModuleDestroy(): void {
    this.transporter.close();
  }
}
