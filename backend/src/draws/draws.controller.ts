import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AdminGuard, CurrentAdmin } from '../auth/admin.guard';
import { SessionAdmin } from '../auth/auth.service';
import { DrawsService } from './draws.service';
import { CheckNumberDto, CreateDrawDto } from './draws.dto';

const actor = (ad: SessionAdmin, q: Request) => ({ adminId: ad.id, ip: q.ip });

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminDrawsController {
  constructor(private s: DrawsService) {}

  @Get('raffles/:id/draws') list(@Param('id') id: string) { return this.s.list(id); }
  @Post('raffles/:id/draws') create(@Param('id') id: string, @Body() d: CreateDrawDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.create(id, d, actor(ad, q)); }
  @Delete('draws/:id') @HttpCode(204) remove(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.remove(id, actor(ad, q)); }
  @Post('draws/:id/publish') @HttpCode(204) publish(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.publish(id, actor(ad, q)); }

  @Post('draws/:id/proof') @HttpCode(200) @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  proof(@Param('id') id: string, @UploadedFile() f: Express.Multer.File, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.attachProof(id, f, actor(ad, q)); }
}

@Controller('raffles/:slug')
export class PublicResultsController {
  constructor(private s: DrawsService) {}

  @Get('results') results(@Param('slug') slug: string) { return this.s.results(slug); }

  @Post('check') @HttpCode(200) @Throttle({ default: { limit: 30, ttl: 60_000 } })
  check(@Param('slug') slug: string, @Body() d: CheckNumberDto) { return this.s.check(slug, d.number); }
}
