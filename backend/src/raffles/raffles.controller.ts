import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AdminGuard, CurrentAdmin } from '../auth/admin.guard';
import { SessionAdmin } from '../auth/auth.service';
import { RafflesService } from './raffles.service';
import { CreateRaffleDto, PackDto, PrizeDto, PromotionDto, SetCurrenciesDto, UpdateRaffleDto } from './raffles.dto';

const actor = (admin: SessionAdmin, req: Request) => ({ adminId: admin.id, ip: req.ip });

@Controller('admin/raffles')
@UseGuards(AdminGuard)
export class AdminRafflesController {
  constructor(private s: RafflesService) {}

  @Get() list() { return this.s.listAdmin(); }
  @Get(':id') get(@Param('id') id: string) { return this.s.getAdmin(id); }
  @Post() create(@Body() d: CreateRaffleDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.create(d, actor(ad, q)); }
  @Patch(':id') update(@Param('id') id: string, @Body() d: UpdateRaffleDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.update(id, d, actor(ad, q)); }
  @Delete(':id') @HttpCode(204) remove(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.remove(id, actor(ad, q)); }

  @Post(':id/publish') publish(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.publish(id, actor(ad, q)); }
  @Post(':id/suspend') @HttpCode(204) suspend(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.suspend(id, actor(ad, q)); }
  @Post(':id/resume') @HttpCode(204) resume(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.resume(id, actor(ad, q)); }
  @Post(':id/close') @HttpCode(204) close(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.close(id, actor(ad, q)); }
  @Post(':id/archive') @HttpCode(204) archive(@Param('id') id: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.archive(id, actor(ad, q)); }

  @Put(':id/currencies') @HttpCode(204) currencies(@Param('id') id: string, @Body() d: SetCurrenciesDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.setCurrencies(id, d, actor(ad, q)); }
  @Post(':id/prizes') addPrize(@Param('id') id: string, @Body() d: PrizeDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.addPrize(id, d, actor(ad, q)); }
  @Delete(':id/prizes/:pid') @HttpCode(204) delPrize(@Param('id') id: string, @Param('pid') pid: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.removePrize(id, pid, actor(ad, q)); }
  @Post(':id/packs') addPack(@Param('id') id: string, @Body() d: PackDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.addPack(id, d, actor(ad, q)); }
  @Delete(':id/packs/:pid') @HttpCode(204) delPack(@Param('id') id: string, @Param('pid') pid: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.deactivate('pack', id, pid, actor(ad, q)); }
  @Post(':id/promotions') addPromo(@Param('id') id: string, @Body() d: PromotionDto, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.addPromotion(id, d, actor(ad, q)); }
  @Delete(':id/promotions/:pid') @HttpCode(204) delPromo(@Param('id') id: string, @Param('pid') pid: string, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) { return this.s.deactivate('promotion', id, pid, actor(ad, q)); }
}

@Controller('raffles')
export class PublicRafflesController {
  constructor(private s: RafflesService) {}
  @Get() list() { return this.s.listPublic(); }
  @Get(':slug') get(@Param('slug') slug: string) { return this.s.getPublic(slug); }
}
