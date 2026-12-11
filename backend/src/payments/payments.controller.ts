import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AdminGuard, CurrentAdmin } from '../auth/admin.guard';
import { SessionAdmin } from '../auth/auth.service';
import { PaymentsService } from './payments.service';
import { ApproveDto, ListPaymentsQuery, RejectDto, SubmitProofDto } from './payments.dto';

const upload = FileInterceptor('proof', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

@Controller('orders')
export class PublicPaymentsController {
  constructor(private s: PaymentsService) {}

  @Post('proof') @HttpCode(200) @UseInterceptors(upload)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  submit(@Body() dto: SubmitProofDto, @UploadedFile() file: Express.Multer.File) { return this.s.submitProof(dto, file); }
}

@Controller('admin/payments')
@UseGuards(AdminGuard)
export class AdminPaymentsController {
  constructor(private s: PaymentsService) {}

  @Get() list(@Query() q: ListPaymentsQuery) { return this.s.list(q); }
  @Get(':id/proof') proof(@Param('id') id: string) { return this.s.proofUrl(id); }

  @Post(':id/approve') @HttpCode(204)
  approve(@Param('id') id: string, @Body() _: ApproveDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.approve(id, { adminId: ad.id, ip: q.ip }); }

  @Post(':id/reject') @HttpCode(204)
  reject(@Param('id') id: string, @Body() d: RejectDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.reject(id, d.reason, { adminId: ad.id, ip: q.ip }); }
}
