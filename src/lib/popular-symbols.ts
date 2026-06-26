export interface StockSymbol {
  symbol: string;
  name: string;
  category: string;
}

export const POPULAR_SYMBOLS: StockSymbol[] = [
  // فولادی
  { symbol: 'فولاد', name: 'فولاد مبارکه اصفهان', category: 'فلزات' },
  { symbol: 'فخوز', name: 'فولاد خوزستان', category: 'فلزات' },
  { symbol: 'فاما', name: 'گروه صنعت پارس آریا', category: 'فلزات' },
  { symbol: 'کگل', name: 'گل‌گهر', category: 'فلزات' },
  { symbol: 'کچاد', name: 'چادرملو', category: 'فلزات' },
  { symbol: 'کبافق', name: 'بافق', category: 'فلزات' },
  { symbol: 'فسدید', name: 'سدید', category: 'فلزات' },
  { symbol: 'فرآور', name: 'آلومراد ایران', category: 'فلزات' },
  { symbol: 'فنولی', name: 'نورد ایران', category: 'فلزات' },
  // خودرویی
  { symbol: 'خودرو', name: 'ایران خودرو', category: 'خودرو' },
  { symbol: 'خساپا', name: 'سایپا', category: 'خودرو' },
  { symbol: 'خگستر', name: 'گسترش سرمایه‌گذاری ایران', category: 'خودرو' },
  { symbol: 'خموتور', name: 'به‌موتور', category: 'خودرو' },
  // پتروشیمی
  { symbol: 'شبندر', name: 'پتروشیمی بندرعباس', category: 'پتروشیمی' },
  { symbol: 'شپارس', name: 'پتروشیمی پارس', category: 'پتروشیمی' },
  { symbol: 'شپنا', name: 'پتروشیمی نفت', category: 'پتروشیمی' },
  { symbol: 'شاراک', name: 'پتروشیمی شازند', category: 'پتروشیمی' },
  { symbol: 'شیران', name: 'پتروشیمی ایران', category: 'پتروشیمی' },
  { symbol: 'شفن', name: 'پتروشیمی فناوران', category: 'پتروشیمی' },
  // پالایشی
  { symbol: 'شبریز', name: 'پالایش نفت تبریز', category: 'پالایشی' },
  { symbol: 'شپاز', name: 'پالایش نفت لاوان', category: 'پالایشی' },
  { symbol: 'شتران', name: 'پتروشیمی تاران', category: 'پالایشی' },
  // دارویی
  { symbol: 'دعبید', name: 'عبیدی', category: 'دارویی' },
  { symbol: 'دارو', name: 'داروسازی ابوریحان', category: 'دارویی' },
  { symbol: 'دلر', name: 'البرز دارو', category: 'دارویی' },
  { symbol: 'دکیمی', name: 'کیمی دارو', category: 'دارویی' },
  { symbol: 'دسینا', name: 'سینا دارو', category: 'دارویی' },
  // غذایی
  { symbol: 'غبشهر', name: 'بشهر', category: 'غذایی' },
  { symbol: 'غصینو', name: 'صنعتی مینو', category: 'غذایی' },
  { symbol: 'غپینو', name: 'پارس مینو', category: 'غذایی' },
  { symbol: 'غگلپا', name: 'گلوکوزان پارس', category: 'غذایی' },
  // سیمانی
  { symbol: 'سفارس', name: 'سیمان فارس', category: 'سیمان' },
  { symbol: 'ستران', name: 'سیمان تهران', category: 'سیمان' },
  { symbol: 'سبزوار', name: 'سیمان سبزوار', category: 'سیمان' },
  // بانکی
  { symbol: 'وبملت', name: 'بانک ملت', category: 'بانکی' },
  { symbol: 'وبصادر', name: 'بانک صادرات', category: 'بانکی' },
  { symbol: 'وتجارت', name: 'بانک تجارت', category: 'بانکی' },
  { symbol: 'وپاسار', name: 'پاسارگاد', category: 'بانکی' },
  { symbol: 'وپاکور', name: 'بانک کوثر', category: 'بانکی' },
  { symbol: 'وانصار', name: 'بانک انصار', category: 'بانکی' },
  // سرمایه‌گذاری
  { symbol: 'وغدیر', name: 'غدیر', category: 'سرمایه‌گذاری' },
  { symbol: 'وصنعت', name: 'صنعت و معدن', category: 'سرمه‌گذاری' },
  { symbol: 'وامید', name: 'امید', category: 'سرمایه‌گذاری' },
  { symbol: 'وثنوس', name: 'تنو', category: 'سرمایه‌گذاری' },
  { symbol: 'واخاب', name: 'اخاب ایرانیان', category: 'سرمایه‌گذاری' },
  { symbol: 'وکاباد', name: 'کابادکو', category: 'سرمایه‌گذاری' },
  { symbol: 'وسپهر', name: 'سپهر', category: 'سرمایه‌گذاری' },
  // فناوری
  { symbol: 'مداران', name: 'مداران', category: 'فناوری' },
  { symbol: 'رکیش', name: 'کیش رایانه', category: 'فناوری' },
  // مخابرات
  { symbol: 'همراه', name: 'همراه اول', category: 'مخابرات' },
  // نیروگاهی
  { symbol: 'بنیان', name: 'بنیان نیرو', category: 'نیروگاهی' },
  // محصولات شیرینی
  { symbol: 'شپدیس', name: 'پدیس شیراز', category: 'شیرینی' },
  // لاستیک
  { symbol: 'پلاست', name: 'پلاستیک ایران', category: 'لاستیک' },
  // نیروگاهی
  { symbol: 'بنیان', name: 'بنیان نیرو', category: 'نیروگاهی' },
  // معدنی
  { symbol: 'چادرملو', name: 'چادرملو', category: 'معدنی' },
  { symbol: 'کگل', name: 'گل‌گهر', category: 'معدنی' },
  { symbol: 'ومعادن', name: 'معادن', category: 'معدنی' },
  // حمل و نقل
  { symbol: 'حتاید', name: 'تاید واتر', category: 'حمل‌ونقل' },
  { symbol: 'حفارس', name: 'فارس حمل', category: 'حمل‌ونقل' },
  // قند
  { symbol: 'قشکر', name: 'قند اصفهان', category: 'غذایی' },
  // رایانه
  { symbol: 'رکیش', name: 'کیش رایانه', category: 'رایانه' },
  // ابنیه
  { symbol: 'ثمسکن', name: 'مسکن', category: 'ساختمانی' },
  { symbol: 'ثاباد', name: 'آبادگران', category: 'ساختمانی' },
  // ریل
  { symbol: 'رنیل', name: 'ریل ایران', category: 'حمل‌ونقل' },
  // بیمه
  { symbol: 'ملت', name: 'بیمه ملت', category: 'بیمه' },
  // لیزینگ
  { symbol: 'ولیز', name: 'لیزینگ ایران', category: 'لیزینگ' },
  // فرآورده نفتی
  { symbol: 'شپارس', name: 'پالایش پارس', category: 'فرآورده نفتی' },
  { symbol: 'پتروش', name: 'پتروشیمی', category: 'فرآورده نفتی' },
  // کانه فلزی
  { symbol: 'وملل', name: 'ملل', category: 'فلزات' },
  { symbol: 'فولاد', name: 'فولاد مبارکه', category: 'فلزات' },
  // انرژی
  { symbol: 'توان', name: 'توان', category: 'سرمایه‌گذاری' },
];

// Remove duplicates by symbol
const uniqueSymbols = new Map<string, StockSymbol>();
for (const s of POPULAR_SYMBOLS) {
  if (!uniqueSymbols.has(s.symbol)) uniqueSymbols.set(s.symbol, s);
}
const SYMBOLS_LIST = Array.from(uniqueSymbols.values());

export function searchSymbols(query: string): StockSymbol[] {
  if (!query || query.length < 1) return [];
  const q = query.replace(/\s/g, '').trim();
  if (!q) return [];

  const results: StockSymbol[] = [];
  const seen = new Set<string>();

  // Priority 1: Symbol starts with query
  for (const s of SYMBOLS_LIST) {
    if (s.symbol.startsWith(q) && !seen.has(s.symbol)) {
      results.push(s);
      seen.add(s.symbol);
    }
  }

  // Priority 2: Name contains query
  for (const s of SYMBOLS_LIST) {
    const nameClean = s.name.replace(/\s/g, '');
    if (!seen.has(s.symbol) && (nameClean.includes(q) || s.symbol.includes(q))) {
      results.push(s);
      seen.add(s.symbol);
    }
  }

  return results.slice(0, 8);
}