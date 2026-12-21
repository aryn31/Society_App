import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { JobsService } from './billing/index.js';
import { OperationsJobs } from './operations/index.js';
import { CONFIG, type Config } from './config.js';

const app = await NestFactory.create(AppModule, { rawBody: true });
configureApp(app);
await app.listen(app.get<Config>(CONFIG).port);
app.get(JobsService).start();
app.get(OperationsJobs).start();
