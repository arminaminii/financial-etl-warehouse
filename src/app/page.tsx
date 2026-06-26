'use client'

import { useEffect, useState } from 'react'

export default function Home() {
  const [html, setHtml] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/django?path=/')
      .then(res => res.text())
      .then(text => {
        setHtml(text)
        setLoading(false)
      })
      .catch(() => {
        setHtml('<div style="display:flex;align-items:center;justify-content:center;min-height:60vh"><p style="color:#ef4444;font-size:1.2rem">خطا در اتصال به سرور Django</p></div>')
        setLoading(false)
      })
  }, [])

  // Intercept link clicks to navigate within Django
  useEffect(() => {
    if (!html) return

    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      const anchor = target.closest('a') as HTMLAnchorElement
      if (!anchor) return

      const href = anchor.getAttribute('href')
      if (!href || href.startsWith('http') || href.startsWith('#')) return

      e.preventDefault()
      setLoading(true)
      setHtml('')

      fetch(`/api/django?path=${href}`)
        .then(res => res.text())
        .then(text => {
          setHtml(text)
          setLoading(false)
          window.scrollTo(0, 0)
        })
    }

    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [html])

  // Handle form submissions
  useEffect(() => {
    if (!html) return

    const handler = (e: Event) => {
      const form = e.target as HTMLFormElement
      if (!form) return

      e.preventDefault()
      const formData = new FormData(form)
      const action = form.getAttribute('action') || '/'
      const method = (form.getAttribute('method') || 'GET').toUpperCase()

      setLoading(true)
      setHtml('')

      if (method === 'GET') {
        const params = new URLSearchParams(formData as unknown as Record<string, string>).toString()
        fetch(`/api/django?path=${action}${params ? '?' + params : ''}`)
          .then(res => res.text())
          .then(text => {
            setHtml(text)
            setLoading(false)
          })
      } else {
        fetch(`/api/django?path=${action}`, {
          method: 'POST',
          body: formData,
        })
          .then(res => res.text())
          .then(text => {
            setHtml(text)
            setLoading(false)
          })
      }
    }

    document.addEventListener('submit', handler)
    return () => document.removeEventListener('submit', handler)
  }, [html])

  // Re-attach mobile menu handler after HTML updates
  useEffect(() => {
    if (!html) return
    const btn = document.getElementById('mobile-menu-btn')
    const menu = document.getElementById('mobile-menu')
    if (btn && menu) {
      btn.addEventListener('click', () => menu.classList.toggle('hidden'))
    }

    // Set footer year
    const yearEl = document.getElementById('current-year')
    if (yearEl) yearEl.textContent = new Date().getFullYear().toString()
  }, [html])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-500 font-medium" style={{ fontFamily: 'Vazirmatn, sans-serif' }}>در حال بارگذاری...</p>
        </div>
      </div>
    )
  }

  return (
    <div
      dangerouslySetInnerHTML={{ __html: html }}
      suppressHydrationWarning
    />
  )
}