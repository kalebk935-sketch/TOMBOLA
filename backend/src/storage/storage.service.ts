import { BadRequestException, Injectable } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

const MAX_BYTES = 5 * 1024 * 1024;

/** Type réel du fichier d'après ses premiers octets (l'extension et le type déclaré ne sont pas fiables). */
function sniffImage(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

@Injectable()
export class StorageService {
  private s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION ?? 'auto', forcePathStyle: true,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? '', secretAccessKey: process.env.S3_SECRET_KEY ?? '' },
  });
  private priv = process.env.S3_PRIVATE_BUCKET!;
  private pub = process.env.S3_PUBLIC_BUCKET!;

  /** Vérifie et téléverse une image. `visibility` décide du bucket. Renvoie la clé stockée. */
  async putImage(file: Express.Multer.File | undefined, folder: string, visibility: 'private' | 'public') {
    if (!file?.buffer) throw new BadRequestException('Image manquante');
    if (file.size > MAX_BYTES) throw new BadRequestException('Image trop lourde (5 Mo maximum)');
    const kind = sniffImage(file.buffer);
    if (!kind) throw new BadRequestException('Format accepté : JPEG, PNG ou WebP');
    const key = `${folder}/${randomUUID()}.${kind.ext}`;
    await this.s3.send(new PutObjectCommand({
      Bucket: visibility === 'private' ? this.priv : this.pub, Key: key, Body: file.buffer, ContentType: kind.mime,
    }));
    return key;
  }

  /** Lien temporaire (5 min) vers un fichier privé, pour les administrateurs uniquement. */
  signedPrivateUrl(key: string) {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.priv, Key: key }), { expiresIn: 300 });
  }

  publicUrl = (key: string | null) => (key ? `${process.env.PUBLIC_MEDIA_URL}/${key}` : null);

  async remove(key: string, visibility: 'private' | 'public') {
    await this.s3.send(new DeleteObjectCommand({ Bucket: visibility === 'private' ? this.priv : this.pub, Key: key })).catch(() => undefined);
  }
}
