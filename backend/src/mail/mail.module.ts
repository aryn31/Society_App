import { Global, Module } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';
import { ConsoleMailer, Mailer } from './mailer.js';

@Global()
@Module({
  providers: [
    {
      provide: Mailer,
      inject: [CONFIG],
      useFactory: (config: Config) => {
        if (config.production) {
          throw new Error('No email provider is configured yet; production start is disabled');
        }
        return new ConsoleMailer();
      },
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
