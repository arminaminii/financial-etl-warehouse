import { NextRequest, NextResponse } from 'next/server';
import { searchCodalReports, getCompanyFromTsetmc, parseCodalSearchXml, type CodalLetterDto } from '@/lib/codal/client';
import ZAI from 'z-ai-web-dev-sdk';

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get('symbol');
  const page = parseInt(request.nextUrl.searchParams.get('page') || '1');
  const length = parseInt(request.nextUrl.searchParams.get('length') || '20');
  const auditedOnly = request.nextUrl.searchParams.get('audited') === 'true';
  const letterType = request.nextUrl.searchParams.get('letterType') || '6';

  if (!symbol) {
    return NextResponse.json(
      { error: true, message: 'نماد یا نام شرکت را وارد کنید' },
      { status: 400 }
    );
  }

  const trimmedSymbol = symbol.trim();
  if (!trimmedSymbol) {
    return NextResponse.json({ error: true, message: 'نماد نامعتبر است' }, { status: 400 });
  }

  try {
    // Get company name from TSETMC for better matching
    const tsetmcInfo = await getCompanyFromTsetmc(trimmedSymbol);
    const officialName = tsetmcInfo?.name;

    // Search Codal
    const { reports: firstPage, companyName, symbolMatched } = await searchCodalReports(
      trimmedSymbol,
      officialName
    );

    // Also fetch full paginated list directly from Codal for complete results
    let allLetters: CodalLetterDto[] = [];
    try {
      const zai = await ZAI.create();
      const encoded = encodeURIComponent(trimmedSymbol);
      const auditedParam = auditedOnly ? 'true&NotAudited=false' : 'true&NotAudited=true';
      const searchUrl = `https://search.codal.ir/api/search/v2/q?Symbol=${encoded}&LetterType=${letterType}&Category=1&Audited=${auditedParam}&search=true&PageNumber=${page}&Length=${length}&Mains=true&Childs=true&Publisher=true&Consolidatable=true&IsNotAudited=true&AuditorRef=-1&CompanyState=0&CompanyType=-1&Length=${length}`;

      const result = await zai.functions.invoke('page_reader', { url: searchUrl });
      const xmlText = result.data?.html || '';
      allLetters = parseCodalSearchXml(xmlText);
    } catch {
      // Use firstPage results as fallback
    }

    // Classify reports
    const classified = allLetters.length > 0 ? allLetters : (firstPage as any[]).map((r: any) => ({
      title: r.title,
      lettercode: r.code,
      publishdatetime: r.date,
      url: r.url,
      excelurl: r.excelUrl,
      symbol: trimmedSymbol,
      companyname: companyName,
    }));

    const normalize = (s: string) => s.replace(/\s/g, '').trim();
    const normSymbol = normalize(trimmedSymbol);
    const normOfficialName = officialName ? normalize(officialName) : '';

    // Filter and enrich
    const enriched = classified
      .filter((l: any) => {
        const s = normalize(l.symbol || '');
        const n = normalize(l.companyname || '');
        if (normOfficialName) {
          return s === normSymbol || n === normOfficialName || s.includes(normSymbol) || n.includes(normSymbol);
        }
        return s === normSymbol || s.includes(normSymbol) || n.includes(normSymbol);
      })
      .map((l: any) => {
        const title = l.title || '';
        const isAudited = title.includes('حسابرسی شده');
        const isConsolidated = title.includes('تلفیقی');
        const isInterim = title.includes('میانی');
        const isAnnual = title.includes('سالانه') || title.includes('پایان دوره');

        let periodType = 'سایر';
        if (isInterim) periodType = 'میانی';
        else if (isAnnual) periodType = 'سالانه';

        let reportType = 'سایر';
        if (title.includes('صورت‌های مالی') || title.includes('صورت های مالی')) reportType = 'صورت‌های مالی';
        else if (title.includes('سود و زیان')) reportType = 'سود و زیان';
        else if (title.includes('ترازنامه')) reportType = 'ترازنامه';
        else if (title.includes('جریان نقد')) reportType = 'جریان وجوه نقد';
        else if (title.includes('تغییرات')) reportType = 'تغییرات حقوق صاحبان';

        const url = l.url?.startsWith('http') ? l.url : (l.url ? `https://codal.ir${l.url}` : '');
        const excelUrl = l.excelurl || '';
        const tracingNo = l.tracingno || '';

        return {
          title,
          letterCode: l.lettercode || '',
          date: l.publishdatetime || '',
          url,
          excelUrl,
          tracingNo,
          symbol: l.symbol || trimmedSymbol,
          companyName: l.companyname || companyName,
          isAudited,
          isConsolidated,
          periodType,
          reportType,
        };
      });

    return NextResponse.json({
      symbol: trimmedSymbol,
      companyName,
      tsetmcInfo: tsetmcInfo ? {
        name: tsetmcInfo.name,
        symbol: tsetmcInfo.symbol,
        listedCapital: tsetmcInfo.listedCapital,
        financialYear: tsetmcInfo.financialYear,
        isic: tsetmcInfo.isic,
        auditorName: tsetmcInfo.auditorName,
      } : null,
      reports: enriched,
      totalFound: firstPage.length,
      symbolMatched,
    });
  } catch (error) {
    console.error('[API /codal/reports] Error:', error);
    const msg = error instanceof Error ? error.message : 'خطای نامشخص';
    return NextResponse.json({ error: true, message: msg }, { status: 500 });
  }
}