// Crée les deux buckets (privé + public) et rend le bucket public lisible. Sans risque si déjà faits.
import { CreateBucketCommand, PutBucketPolicyCommand, S3Client } from '@aws-sdk/client-s3';

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION ?? 'us-east-1', forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY },
});
const priv = process.env.S3_PRIVATE_BUCKET, pub = process.env.S3_PUBLIC_BUCKET;

for (const Bucket of [priv, pub]) {
  try { await s3.send(new CreateBucketCommand({ Bucket })); console.log(`Bucket créé : ${Bucket}`); }
  catch (e) {
    if (['BucketAlreadyOwnedByYou', 'BucketAlreadyExists'].includes(e.name)) console.log(`Bucket déjà présent : ${Bucket}`);
    else { console.error(`Échec pour ${Bucket} :`, e.message); process.exit(1); }
  }
}
await s3.send(new PutBucketPolicyCommand({
  Bucket: pub,
  Policy: JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: '*', Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${pub}/*`] }] }),
}));
console.log(`Lecture publique activée sur ${pub} (le bucket ${priv} reste privé).`);
