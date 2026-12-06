import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../locales'
import { TurnstileChallenge, type TurnstileWidgetOptions } from './TurnstileChallenge'

afterEach(() => {
  cleanup()
  delete window.turnstile
})

describe('TurnstileChallenge', () => {
  it('passes verification tokens, clears expired tokens and removes its widget', async () => {
    let options: TurnstileWidgetOptions | undefined
    const renderWidget = vi.fn((_container: HTMLElement, widgetOptions: TurnstileWidgetOptions) => {
      options = widgetOptions
      return 'widget-id'
    })
    const removeWidget = vi.fn()
    const onTokenChange = vi.fn()
    window.turnstile = { render: renderWidget, remove: removeWidget }

    const challenge = render(<TurnstileChallenge siteKey="public-site-key" onTokenChange={onTokenChange} />)
    await waitFor(() => expect(renderWidget).toHaveBeenCalledOnce())
    expect(options?.sitekey).toBe('public-site-key')

    act(() => options?.callback('verified-token'))
    expect(onTokenChange).toHaveBeenLastCalledWith('verified-token')

    act(() => options?.['expired-callback']())
    expect(onTokenChange).toHaveBeenLastCalledWith(null)

    challenge.unmount()
    expect(removeWidget).toHaveBeenCalledWith('widget-id')
  })
})
