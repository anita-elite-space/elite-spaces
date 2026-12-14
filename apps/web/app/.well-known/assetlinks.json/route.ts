// Android "Digital Asset Links": proves the Play Store app (Trusted Web Activity) belongs to this website, so it
// opens full-screen without a browser bar. Filled from server settings once the app is signed:
//   ANDROID_PACKAGE_NAME=in.elitespaces.app            (the package name chosen in PWABuilder)
//   ANDROID_SHA256_FINGERPRINTS=AB:CD:...[,EF:01:...]   (from the signing key; Play App Signing adds a second one)
// Not set: an empty list (nothing is linked yet).
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_NAME?.trim();
  const fingerprints = (process.env.ANDROID_SHA256_FINGERPRINTS ?? '')
    .split(',')
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  const body = pkg && fingerprints.length
    ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fingerprints } }]
    : [];
  return NextResponse.json(body, { headers: { 'cache-control': 'public, max-age=3600' } });
}
