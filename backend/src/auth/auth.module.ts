import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AdminGuard } from './admin.guard';
import { AdminsController, AuthController } from './auth.controller';

@Module({
  controllers: [AuthController, AdminsController],
  providers: [AuthService, AdminGuard],
  exports: [AuthService, AdminGuard],
})
export class AuthModule {}
