import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BookingModule } from '../booking/booking.module';
import { PaymentsService } from './payments.service';
import { PaymentsScheduler } from './payments.scheduler';
import { AdminPaymentsController, PublicPaymentsController } from './payments.controller';

@Module({ imports: [AuthModule, BookingModule], controllers: [PublicPaymentsController, AdminPaymentsController], providers: [PaymentsService, PaymentsScheduler] })
export class PaymentsModule {}
