import { Logger } from '@nestjs/common';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export abstract class Mailer {
  abstract send(mail: Mail): Promise<void>;
}

/** Development only: prints the message, including its secret link. */
export class ConsoleMailer extends Mailer {
  private readonly logger = new Logger('Mail');

  async send(mail: Mail): Promise<void> {
    this.logger.log(`To ${mail.to}: ${mail.subject}\n${mail.text}`);
  }
}
