import { Module } from '@nestjs/common';
import { BookingService } from './booking.service';
import { BookingScheduler } from './booking.scheduler';
import { BookingController } from './booking.controller';

@Module({ controllers: [BookingController], providers: [BookingService, BookingScheduler], exports: [BookingService] })
export class BookingModule {}
