// Crée le premier super-administrateur. Ne fait rien s'il en existe déjà un.
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const username = process.env.SUPERADMIN_USERNAME?.toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD;
  if (!username || !password || password.length < 10) {
    throw new Error('SUPERADMIN_USERNAME et SUPERADMIN_PASSWORD (10 caractères min.) sont requis');
  }
  if (await prisma.admin.findFirst({ where: { isSuperAdmin: true } })) {
    console.log('Un super-administrateur existe déjà, rien à faire.');
    return;
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await prisma.admin.create({ data: { username, displayName: 'Super administrateur', passwordHash, isSuperAdmin: true } });
  console.log(`Super-administrateur « ${username} » créé. Changez son mot de passe après la première connexion.`);
}

main().finally(() => prisma.$disconnect());
