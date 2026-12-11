import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  adminId?: string; action: string; entityType: string;
  entityId?: string; details?: Prisma.InputJsonValue; ip?: string;
}

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}
  /** Passer `tx` pour journaliser dans la même transaction que l'opération. */
  log(entry: AuditEntry, tx?: Prisma.TransactionClient) {
    return (tx ?? this.prisma).auditLog.create({ data: entry });
  }
}
