import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── GET: Load proxy config ──
export async function GET() {
  try {
    const config = await db.proxyConfig.findFirst({ where: { isActive: true } });
    if (!config) {
      return NextResponse.json({ configured: false });
    }
    return NextResponse.json({
      configured: true,
      proxyUrl: config.proxyUrl,
      label: config.label,
      testedAt: config.testedAt?.toISOString() || null,
      testOk: config.testOk,
    });
  } catch (err) {
    return NextResponse.json({ error: true, message: String(err) }, { status: 500 });
  }
}

// ── POST: Save proxy config ──
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { proxyUrl, label } = body;

    if (!proxyUrl?.trim()) {
      return NextResponse.json({ error: true, message: 'آدرس پروکسی الزامی است' }, { status: 400 });
    }

    const url = proxyUrl.trim();
    // Validate URL format
    try {
      new URL(url);
    } catch {
      return NextResponse.json({ error: true, message: 'آدرس پروکسی نامعتبر است' }, { status: 400 });
    }

    // Upsert: deactivate old, create new
    await db.proxyConfig.updateMany({ where: { isActive: true }, data: { isActive: false } });

    const config = await db.proxyConfig.create({
      data: {
        proxyUrl: url,
        label: label?.trim() || '',
        isActive: true,
      },
    });

    return NextResponse.json({
      success: true,
      proxyUrl: config.proxyUrl,
      label: config.label,
    });
  } catch (err) {
    return NextResponse.json({ error: true, message: String(err) }, { status: 500 });
  }
}

// ── DELETE: Remove proxy config ──
export async function DELETE() {
  try {
    await db.proxyConfig.deleteMany({});
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: true, message: String(err) }, { status: 500 });
  }
}