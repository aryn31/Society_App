import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorsFilter } from './common/errors.filter.js';
import { CONFIG, type Config } from './config.js';

export function openApiDocument(app: INestApplication) {
  const options = new DocumentBuilder().setTitle('SocietyHub API').setVersion('1').addBearerAuth().build();
  return SwaggerModule.createDocument(app, options);
}

export function configureApp(app: INestApplication): void {
  const config = app.get<Config>(CONFIG);
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new ErrorsFilter());
  app.enableCors({ origin: config.appUrl });
  app.enableShutdownHooks();
  if (!config.production) {
    SwaggerModule.setup('v1/docs', app, () => openApiDocument(app), { jsonDocumentUrl: 'v1/openapi.json' });
  }
}
