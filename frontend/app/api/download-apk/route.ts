import { NextResponse } from 'next/server';
import fs from 'fs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const apkPath = '/home/ubuntu/Kosisko/frontend/public/Kosisko.apk';
  if (!fs.existsSync(apkPath)) {
    return NextResponse.json({ error: 'APK not found' }, { status: 404 });
  }
  const fileBuffer = fs.readFileSync(apkPath);
  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="Kosisko.apk"',
      'Content-Length': String(fileBuffer.length),
      'Cache-Control': 'no-store',
    },
  });
}
