import { BadRequestException, Controller, HttpCode, NotFoundException, Param, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { AdminGuard, CurrentAdmin } from '../auth/admin.guard';
import { SessionAdmin } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../audit/audit.service';

const FIELDS = { logo: 'logoKey', banner: 'bannerKey', image: 'imageKey' } as const;
const upload = FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

@Controller('admin/raffles/:id')
@UseGuards(AdminGuard)
export class MediaController {
  constructor(private prisma: PrismaService, private storage: StorageService, private audit: AuditService) {}

  @Post('media/:kind') @HttpCode(200) @UseInterceptors(upload)
  async raffleImage(@Param('id') id: string, @Param('kind') kind: string, @UploadedFile() file: Express.Multer.File, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) {
    const field = FIELDS[kind as keyof typeof FIELDS];
    if (!field) throw new BadRequestException('Type attendu : logo, banner ou image');
    const r = await this.prisma.raffle.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Tombola introuvable');
    const key = await this.storage.putImage(file, `raffles/${id}`, 'public');
    await this.prisma.raffle.update({ where: { id }, data: { [field]: key } });
    if (r[field]) await this.storage.remove(r[field]!, 'public');
    await this.audit.log({ adminId: ad.id, ip: q.ip, action: `raffle.media.${kind}`, entityType: 'Raffle', entityId: id });
    return { url: this.storage.publicUrl(key) };
  }

  @Post('prizes/:pid/image') @HttpCode(200) @UseInterceptors(upload)
  async prizeImage(@Param('id') id: string, @Param('pid') pid: string, @UploadedFile() file: Express.Multer.File, @CurrentAdmin() ad: SessionAdmin, @Req() q: Request) {
    const p = await this.prisma.prize.findFirst({ where: { id: pid, raffleId: id } });
    if (!p) throw new NotFoundException('Lot introuvable');
    const key = await this.storage.putImage(file, `raffles/${id}/prizes`, 'public');
    await this.prisma.prize.update({ where: { id: pid }, data: { imageKey: key } });
    if (p.imageKey) await this.storage.remove(p.imageKey, 'public');
    await this.audit.log({ adminId: ad.id, ip: q.ip, action: 'prize.media', entityType: 'Prize', entityId: pid });
    return { url: this.storage.publicUrl(key) };
  }
}
