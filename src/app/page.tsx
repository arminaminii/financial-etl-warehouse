'use client'

import { useState } from 'react'

type Page = 'home' | 'about' | 'contact' | 'login' | 'register' | 'profile'

export default function Home() {
  const [page, setPage] = useState<Page>('home')
  const [mobileMenu, setMobileMenu] = useState(false)

  const navigate = (p: Page) => {
    setPage(p)
    setMobileMenu(false)
    window.scrollTo(0, 0)
  }

  return (
    <div className="bg-gray-50 text-gray-800 min-h-screen flex flex-col" dir="rtl" style={{ fontFamily: "'Vazirmatn', system-ui, sans-serif" }}>
      <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" />

      {/* ===== NAVBAR ===== */}
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-50 backdrop-blur-sm bg-white/95">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <button onClick={() => navigate('home')} className="flex items-center gap-2 cursor-pointer">
              <span className="text-2xl">🚀</span>
              <span className="text-xl font-bold text-gray-900">سایت من</span>
            </button>
            <div className="hidden md:flex items-center gap-1">
              {[
                { p: 'home' as Page, label: 'صفحه اصلی' },
                { p: 'about' as Page, label: 'درباره ما' },
                { p: 'contact' as Page, label: 'تماس' },
              ].map(item => (
                <button key={item.p} onClick={() => navigate(item.p)}
                  className={`px-4 py-2 rounded-lg font-medium transition-all ${page === item.p ? 'text-emerald-600 bg-emerald-50' : 'text-gray-600 hover:text-emerald-600 hover:bg-emerald-50'}`}>
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              {page === 'profile' ? (
                <>
                  <span className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg text-gray-600 bg-emerald-50">
                    <span className="w-8 h-8 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-sm font-bold">ا</span>
                    <span className="text-sm font-medium">کاربر</span>
                  </span>
                  <button onClick={() => navigate('login')} className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-red-600 transition-colors">خروج</button>
                </>
              ) : (
                <>
                  <button onClick={() => navigate('login')} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-emerald-600 transition-colors">ورود</button>
                  <button onClick={() => navigate('register')} className="px-5 py-2 bg-emerald-600 text-white text-sm font-medium rounded-xl hover:bg-emerald-700 transition-colors">ثبت‌نام</button>
                </>
              )}
              <button onClick={() => setMobileMenu(!mobileMenu)} className="md:hidden p-2 rounded-lg hover:bg-gray-100 transition-colors">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mobileMenu ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
                </svg>
              </button>
            </div>
          </div>
          {mobileMenu && (
            <div className="md:hidden pb-4 space-y-1">
              {[
                { p: 'home' as Page, label: 'صفحه اصلی' },
                { p: 'about' as Page, label: 'درباره ما' },
                { p: 'contact' as Page, label: 'تماس' },
                { p: 'login' as Page, label: 'ورود' },
                { p: 'register' as Page, label: 'ثبت‌نام' },
              ].map(item => (
                <button key={item.p} onClick={() => navigate(item.p)}
                  className={`block w-full text-right px-4 py-2.5 rounded-lg font-medium transition-all ${page === item.p ? 'text-emerald-600 bg-emerald-50' : 'text-gray-600 hover:text-emerald-600 hover:bg-emerald-50'}`}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* ===== MAIN CONTENT ===== */}
      <main className="flex-1">
        {page === 'home' && <HomePage navigate={navigate} />}
        {page === 'about' && <AboutPage />}
        {page === 'contact' && <ContactPage />}
        {page === 'login' && <LoginPage navigate={navigate} />}
        {page === 'register' && <RegisterPage navigate={navigate} />}
        {page === 'profile' && <ProfilePage />}
      </main>

      {/* ===== FOOTER ===== */}
      <footer className="bg-gray-900 text-gray-300 mt-auto">
        <div className="max-w-7xl mx-auto px-4 py-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <button onClick={() => navigate('home')} className="flex items-center gap-2 mb-4 cursor-pointer">
                <span className="text-2xl">🚀</span>
                <span className="text-xl font-bold text-white">سایت من</span>
              </button>
              <p className="text-gray-400 leading-relaxed">وب‌سایت حرفه‌ای ساخته شده با فریم‌ورک جنگو و پایتون.</p>
            </div>
            <div>
              <h3 className="text-white font-bold mb-4">لینک‌ها</h3>
              <ul className="space-y-2">
                <li><button onClick={() => navigate('home')} className="hover:text-emerald-400 transition-colors cursor-pointer">صفحه اصلی</button></li>
                <li><button onClick={() => navigate('about')} className="hover:text-emerald-400 transition-colors cursor-pointer">درباره ما</button></li>
                <li><button onClick={() => navigate('contact')} className="hover:text-emerald-400 transition-colors cursor-pointer">تماس با ما</button></li>
              </ul>
            </div>
            <div>
              <h3 className="text-white font-bold mb-4">اطلاعات</h3>
              <ul className="space-y-2 text-gray-400">
                <li>پایتون / جنگو</li>
                <li>تهران، ایران</li>
                <li dir="ltr" className="text-right">info@example.com</li>
              </ul>
            </div>
          </div>
          <div className="border-t border-gray-800 mt-10 pt-6 text-center text-gray-500 text-sm">
            <p>تمامی حقوق محفوظ است &copy; {new Date().getFullYear()}</p>
          </div>
        </div>
      </footer>
    </div>
  )
}

/* ============================================================
   PAGES
   ============================================================ */

function HomePage({ navigate }: { navigate: (p: Page) => void }) {
  return (
    <>
      {/* Hero */}
      <section className="bg-gradient-to-bl from-emerald-600 to-teal-700 text-white">
        <div className="max-w-7xl mx-auto px-4 py-24 md:py-36">
          <div className="max-w-3xl">
            <h1 className="text-4xl md:text-6xl font-extrabold leading-tight mb-6">
              وب‌سایت حرفه‌ای شما<br />
              <span className="text-emerald-200">با جنگو (Django)</span>
            </h1>
            <p className="text-lg md:text-xl text-emerald-100 mb-8 leading-relaxed">
              یک پایه قدرتمند برای ساخت هر نوع وب‌سایت. شامل احراز هویت،
              مدیریت کاربران، قالب‌های واکنش‌گرا و بهترین شیوه‌های توسعه.
            </p>
            <div className="flex flex-wrap gap-4">
              <button onClick={() => navigate('about')}
                className="inline-block bg-white text-emerald-700 font-semibold px-8 py-3 rounded-xl hover:bg-emerald-50 transition-all hover:shadow-lg cursor-pointer">
                درباره ما
              </button>
              <button onClick={() => navigate('contact')}
                className="inline-block border-2 border-white text-white font-semibold px-8 py-3 rounded-xl hover:bg-white/10 transition-all cursor-pointer">
                تماس با ما
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">ویژگی‌های پروژه</h2>
            <p className="text-gray-500 text-lg">هر آنچه برای شروع یک پروژه حرفه‌ای نیاز دارید</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              { icon: '🔐', title: 'احراز هویت کامل', desc: 'سیستم ثبت‌نام، ورود، خروج و مدیریت پروفایل کاربران با مدل سفارشی.' },
              { icon: '🎨', title: 'طراحی واکنش‌گرا', desc: 'قالب‌های آماده با Tailwind CSS و پشتیبانی کامل از زبان فارسی و RTL.' },
              { icon: '🐳', title: 'آماده داکر', desc: 'فایل‌های Docker و docker-compose برای استقرار آسان روی هر سروری.' },
              { icon: '⚙️', title: 'تنظیمات مجزا', desc: 'تنظیمات مجزا برای محیط توسعه و تولید با مدیریت متغیرهای محیطی.' },
              { icon: '🛡️', title: 'امنیت بالا', desc: 'HSTS، CSRF Protection، XSS Filtering و سایر تدابیر امنیتی برای محیط تولید.' },
              { icon: '🚀', title: 'آماده استقرار', desc: 'Gunicorn، WhiteNoise، Compressor و تنظیمات بهینه برای سرورهای واقعی.' },
            ].map((f, i) => (
              <div key={i} className="bg-white p-8 rounded-2xl shadow-sm hover:shadow-xl transition-shadow border border-gray-100">
                <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center text-2xl mb-5">{f.icon}</div>
                <h3 className="text-xl font-bold text-gray-900 mb-3">{f.title}</h3>
                <p className="text-gray-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

function AboutPage() {
  return (
    <>
      <section className="bg-gradient-to-bl from-emerald-600 to-teal-700 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <h1 className="text-4xl md:text-5xl font-extrabold mb-4">درباره ما</h1>
          <p className="text-emerald-100 text-lg">کمی بیشتر درباره این پروژه بدانید</p>
        </div>
      </section>
      <section className="py-20">
        <div className="max-w-4xl mx-auto px-4">
          <div className="bg-white rounded-2xl shadow-sm p-8 md:p-12 border border-gray-100">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">پروژه جنگو - پایه حرفه‌ای</h2>
            <div className="text-gray-600 leading-relaxed space-y-4">
              <p>این پروژه یک پایه (boilerplate) کامل و حرفه‌ای برای ساخت وب‌سایت با فریم‌ورک <strong>جنگو (Django 5.1+)</strong> و زبان برنامه‌نویسی <strong>پایتون</strong> است.</p>
              <p>تمام نیازمندی‌های یک پروژه واقعی از جمله سیستم احراز هویت، مدیریت کاربران، قالب‌های واکنش‌گرا، پشتیبانی از زبان فارسی و تنظیمات داکر در آن گنجانده شده.</p>
              <h3 className="text-xl font-bold text-gray-900 mt-8 mb-4">تکنولوژی‌ها</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {['Python 3.12+', 'Django 5.1+', 'Tailwind CSS', 'Docker & Docker Compose', 'Gunicorn (Production)', 'SQLite / PostgreSQL'].map((t, i) => (
                  <div key={i} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                    <span className="text-emerald-500 font-bold text-lg">●</span>
                    <span>{t}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

function ContactPage() {
  return (
    <>
      <section className="bg-gradient-to-bl from-emerald-600 to-teal-700 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <h1 className="text-4xl md:text-5xl font-extrabold mb-4">تماس با ما</h1>
          <p className="text-emerald-100 text-lg">ما مشتاق شنیدن نظرات شما هستیم</p>
        </div>
      </section>
      <section className="py-20">
        <div className="max-w-4xl mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-6">
              {[
                { icon: '📧', title: 'ایمیل', info: 'info@example.com' },
                { icon: '📞', title: 'تلفن', info: '+98 912 345 6789' },
                { icon: '📍', title: 'آدرس', info: 'ایران، تهران' },
              ].map((c, i) => (
                <div key={i} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 text-center">
                  <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center text-xl mx-auto mb-3">{c.icon}</div>
                  <h3 className="font-bold text-gray-900 mb-1">{c.title}</h3>
                  <p className="text-gray-500 text-sm" dir={c.title === 'تلفن' ? 'ltr' : 'rtl'}>{c.info}</p>
                </div>
              ))}
            </div>
            <div className="md:col-span-2">
              <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-5">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">نام و نام خانوادگی</label>
                  <input type="text" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all" placeholder="نام خود را وارد کنید" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">ایمیل</label>
                  <input type="email" dir="ltr" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all text-left" placeholder="example@email.com" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">پیام</label>
                  <textarea rows={5} className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all resize-none" placeholder="پیام خود را بنویسید..." />
                </div>
                <button className="w-full bg-emerald-600 text-white font-semibold py-3 rounded-xl hover:bg-emerald-700 transition-colors focus:ring-4 focus:ring-emerald-300 cursor-pointer">
                  ارسال پیام
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

function LoginPage({ navigate }: { navigate: (p: Page) => void }) {
  return (
    <section className="min-h-[calc(100vh-200px)] flex items-center justify-center py-12 px-4">
      <div className="w-full max-w-md">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100">
          <div className="text-center mb-8">
            <span className="text-4xl mb-3 block">🔐</span>
            <h1 className="text-2xl font-bold text-gray-900">ورود به حساب</h1>
            <p className="text-gray-500 mt-2">خوش آمدید! لطفاً وارد شوید.</p>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">نام کاربری</label>
              <input type="text" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all" placeholder="نام کاربری" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">رمز عبور</label>
              <input type="password" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all" placeholder="رمز عبور" />
            </div>
            <button onClick={() => navigate('profile')}
              className="w-full bg-emerald-600 text-white font-semibold py-3 rounded-xl hover:bg-emerald-700 transition-colors focus:ring-4 focus:ring-emerald-300 cursor-pointer">
              ورود
            </button>
          </div>
          <p className="text-center text-gray-500 text-sm mt-6">
            حساب ندارید؟
            <button onClick={() => navigate('register')} className="text-emerald-600 font-medium hover:underline cursor-pointer mr-1">ثبت‌نام کنید</button>
          </p>
        </div>
      </div>
    </section>
  )
}

function RegisterPage({ navigate }: { navigate: (p: Page) => void }) {
  return (
    <section className="min-h-[calc(100vh-200px)] flex items-center justify-center py-12 px-4">
      <div className="w-full max-w-md">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100">
          <div className="text-center mb-8">
            <span className="text-4xl mb-3 block">📝</span>
            <h1 className="text-2xl font-bold text-gray-900">ایجاد حساب کاربری</h1>
            <p className="text-gray-500 mt-2">اطلاعات خود را وارد کنید.</p>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">نام کاربری</label>
              <input type="text" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all" placeholder="نام کاربری" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">ایمیل</label>
              <input type="email" dir="ltr" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all text-left" placeholder="example@email.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">رمز عبور</label>
              <input type="password" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all" placeholder="رمز عبور" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">تکرار رمز عبور</label>
              <input type="password" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all" placeholder="تکرار رمز عبور" />
            </div>
            <button onClick={() => navigate('profile')}
              className="w-full bg-emerald-600 text-white font-semibold py-3 rounded-xl hover:bg-emerald-700 transition-colors focus:ring-4 focus:ring-emerald-300 cursor-pointer">
              ثبت‌نام
            </button>
          </div>
          <p className="text-center text-gray-500 text-sm mt-6">
            قبلاً ثبت‌نام کرده‌اید؟
            <button onClick={() => navigate('login')} className="text-emerald-600 font-medium hover:underline cursor-pointer mr-1">وارد شوید</button>
          </p>
        </div>
      </div>
    </section>
  )
}

function ProfilePage() {
  return (
    <section className="min-h-[calc(100vh-200px)] py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100">
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-3xl font-bold mx-auto mb-4">ا</div>
            <h1 className="text-2xl font-bold text-gray-900">پروفایل کاربری</h1>
            <p className="text-gray-500 mt-1">@username</p>
          </div>
          <div className="space-y-4">
            {[
              { label: 'نام', placeholder: 'نام', dir: 'rtl' },
              { label: 'نام خانوادگی', placeholder: 'نام خانوادگی', dir: 'rtl' },
              { label: 'ایمیل', placeholder: 'example@email.com', dir: 'ltr' },
              { label: 'شماره تلفن', placeholder: '09123456789', dir: 'ltr' },
            ].map((f, i) => (
              <div key={i}>
                <label className="block text-sm font-medium text-gray-700 mb-2">{f.label}</label>
                <input type="text" dir={f.dir as 'rtl' | 'ltr'} className={`w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all ${f.dir === 'ltr' ? 'text-left' : ''}`} placeholder={f.placeholder} />
              </div>
            ))}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">بیوگرافی</label>
              <textarea rows={4} className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all resize-none" placeholder="درباره خودتان بنویسید..." />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">وب‌سایت</label>
              <input type="url" dir="ltr" className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all text-left" placeholder="https://yoursite.com" />
            </div>
            <button className="w-full bg-emerald-600 text-white font-semibold py-3 rounded-xl hover:bg-emerald-700 transition-colors focus:ring-4 focus:ring-emerald-300 cursor-pointer">
              ذخیره تغییرات
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}