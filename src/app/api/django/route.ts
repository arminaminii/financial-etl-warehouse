import { NextRequest, NextResponse } from 'next/server'

const DJANGO_URL = 'http://localhost:8001'

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get('path') || '/'

  try {
    const res = await fetch(`${DJANGO_URL}${path}`, {
      headers: {
        'Accept': 'text/html',
      },
    })

    const html = await res.text()
    return new NextResponse(html, {
      status: res.status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
      },
    })
  } catch {
    return new NextResponse('Django server is not running', { status: 502 })
  }
}