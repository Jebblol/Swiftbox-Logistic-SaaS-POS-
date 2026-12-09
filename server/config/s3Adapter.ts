import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const BUCKET_NAME = process.env.S3_POD_BUCKET || 'swiftbox-pod-photos';
const AWS_REGION = process.env.AWS_REGION || 'ap-southeast-3';
const useAwsS3 = process.env.STORAGE_DRIVER === 's3';

const s3Client = useAwsS3 ? new S3Client({ region: AWS_REGION }) : null;

const localBucketDir = path.join(process.cwd(), 'storage', 'swiftbox-pod-photos');
fs.mkdirSync(localBucketDir, { recursive: true });

export interface StoredPodPhoto {
  objectKey: string;
  signedUrl: string;
  bucket: string;
}

/**
 * Generates a realistic, timestamped SVG doorstep Proof-of-Delivery photo card
 * when a driver taps "Quick Capture Doorstep PoD" during a classroom/laptop demo.
 */
export function buildGeneratedDoorstepSvg(params: {
  trackingId: string;
  recipientSignoff: string;
  siteOrRoute: string;
  deviceCode: string;
}): Buffer {
  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' WIB';
  const safeTracking = params.trackingId.replace(/[^a-zA-Z0-9-_]/g, '');
  const safeSignoff = (params.recipientSignoff || 'Verified Recipient').replace(/[<>&"]/g, '');
  const safeRoute = params.siteOrRoute.replace(/[<>&"]/g, '');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="box" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#b45309"/>
    </linearGradient>
  </defs>
  <rect width="640" height="420" fill="url(#bg)"/>
  <rect x="0" y="290" width="640" height="130" fill="#334155"/>
  <rect x="180" y="32" width="280" height="258" rx="8" fill="#1e293b" stroke="#475569" stroke-width="3"/>
  <rect x="220" y="150" width="200" height="155" rx="8" fill="url(#box)" stroke="#78350f" stroke-width="3"/>
  <rect x="308" y="150" width="24" height="155" fill="#fef3c7" opacity="0.8"/>
  <rect x="238" y="175" width="110" height="68" rx="4" fill="#ffffff"/>
  <text x="246" y="192" font-family="monospace" font-size="9" font-weight="bold" fill="#0f172a">SWIFTBOX EXPRESS</text>
  <text x="246" y="207" font-family="monospace" font-size="8.5" fill="#334155">${safeTracking}</text>
  <rect x="246" y="216" width="88" height="16" fill="#0f172a"/>
  <rect x="18" y="18" width="276" height="56" rx="8" fill="#020617" opacity="0.84"/>
  <circle cx="38" cy="40" r="6" fill="#10b981"/>
  <text x="52" y="44" font-family="sans-serif" font-size="12" font-weight="bold" fill="#f8fafc">LIVE DRIVER POD UPLOAD</text>
  <text x="32" y="62" font-family="monospace" font-size="10" fill="#94a3b8">Bucket: ${BUCKET_NAME} (${AWS_REGION})</text>
  <rect x="18" y="340" width="604" height="62" rx="8" fill="#020617" opacity="0.88"/>
  <text x="34" y="364" font-family="monospace" font-size="12" font-weight="bold" fill="#38bdf8">PARCEL: ${safeTracking}  |  SIGNOFF: ${safeSignoff}</text>
  <text x="34" y="387" font-family="monospace" font-size="11" fill="#cbd5e1">ROUTE: ${safeRoute}  |  DEVICE: ${params.deviceCode}  |  ${timestamp}</text>
</svg>`;
  return Buffer.from(svg, 'utf8');
}

export async function uploadPodPhoto(params: {
  trackingId: string;
  dataUrl?: string;
  recipientSignoff?: string;
  siteOrRoute?: string;
  deviceCode?: string;
}): Promise<StoredPodPhoto> {
  let buffer: Buffer;
  let contentType = 'image/svg+xml';
  let ext = 'svg';

  if (params.dataUrl && params.dataUrl.startsWith('data:image/')) {
    const match = params.dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) {
      throw new Error('Invalid Proof-of-Delivery image data URL');
    }
    contentType = match[1];
    if (contentType.includes('png')) ext = 'png';
    else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = 'jpg';
    else if (contentType.includes('webp')) ext = 'webp';
    buffer = Buffer.from(match[2], 'base64');
  } else {
    buffer = buildGeneratedDoorstepSvg({
      trackingId: params.trackingId,
      recipientSignoff: params.recipientSignoff || 'Front Desk / Recipient',
      siteOrRoute: params.siteOrRoute || 'ROUTE-JKT-04',
      deviceCode: params.deviceCode || 'BYOD-DRV-105',
    });
  }

  const fileName = `${params.trackingId}-${Date.now()}.${ext}`;
  const objectKey = `pod/${fileName}`;

  if (useAwsS3 && s3Client) {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: objectKey,
        Body: buffer,
        ContentType: contentType,
      })
    );
    const signedUrl = await getSignedUrl(
      s3Client,
      new GetObjectCommand({ Bucket: BUCKET_NAME, Key: objectKey }),
      { expiresIn: 3600 }
    );
    return { objectKey, signedUrl, bucket: BUCKET_NAME };
  }

  const fullLocalPath = path.join(localBucketDir, fileName);
  fs.writeFileSync(fullLocalPath, buffer);
  const sig = crypto
    .createHash('sha256')
    .update(`${objectKey}:${process.env.JWT_SECRET || 'swiftbox-dev'}`)
    .digest('hex')
    .slice(0, 16);

  return {
    objectKey,
    signedUrl: `/storage/swiftbox-pod-photos/${fileName}?X-Amz-Expires=3600&X-SwiftBox-Sig=${sig}`,
    bucket: BUCKET_NAME,
  };
}

export function getS3Info() {
  return {
    bucket: BUCKET_NAME,
    region: AWS_REGION,
    driver: useAwsS3 ? 'Amazon S3 (Pre-Signed URLs)' : 'Local S3 Bucket Emulator (/storage/swiftbox-pod-photos)',
  };
}
