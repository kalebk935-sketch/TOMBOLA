import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DrawsService } from './draws.service';
import { AdminDrawsController, PublicResultsController } from './draws.controller';

@Module({ imports: [AuthModule], controllers: [AdminDrawsController, PublicResultsController], providers: [DrawsService] })
export class DrawsModule {}
