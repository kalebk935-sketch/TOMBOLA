import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RafflesService } from './raffles.service';
import { RafflesScheduler } from './raffles.scheduler';
import { AdminRafflesController, PublicRafflesController } from './raffles.controller';

@Module({
  imports: [AuthModule],
  controllers: [AdminRafflesController, PublicRafflesController],
  providers: [RafflesService, RafflesScheduler],
  exports: [RafflesService],
})
export class RafflesModule {}
