import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

export interface TurnstileWidgetOptions {
  sitekey: string
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
  theme: 'auto'
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileWidgetOptions) => string
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const scriptUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptPromise: Promise<void> | null = null

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = scriptUrl
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.turnstile) resolve()
      else {
        scriptPromise = null
        reject(new Error('Turnstile API was unavailable after loading.'))
      }
    }
    script.onerror = () => {
      script.remove()
      scriptPromise = null
      reject(new Error('Turnstile script could not be loaded.'))
    }
    document.head.append(script)
  })
  return scriptPromise
}

export function TurnstileChallenge({
  siteKey,
  onTokenChange,
}: {
  siteKey: string
  onTokenChange: (token: string | null) => void
}) {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    let widgetId: string | undefined
    setLoadError(false)
    onTokenChange(null)

    void loadTurnstile().then(() => {
      if (!active || !containerRef.current || !window.turnstile) return
      widgetId = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'auto',
        callback: (token) => {
          setLoadError(false)
          onTokenChange(token)
        },
        'expired-callback': () => onTokenChange(null),
        'error-callback': () => {
          onTokenChange(null)
          setLoadError(true)
        },
      })
    }).catch(() => {
      if (active) setLoadError(true)
    })

    return () => {
      active = false
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId)
    }
  }, [onTokenChange, retry, siteKey])

  return <div className="turnstile-challenge">
    <div ref={containerRef} />
    {loadError && <div className="inline-error" role="alert">
      {t('captchaFailed')}
      <button className="text-link" type="button" onClick={() => setRetry((count) => count + 1)}>{t('retry')}</button>
    </div>}
  </div>
}
