import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HashRouter } from 'react-router-dom'
import './locales'
import './styles.css'
import { InventoryProvider } from './app/InventoryProvider'
import { App } from './app/App'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <InventoryProvider>
        <HashRouter>
          <App />
        </HashRouter>
      </InventoryProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)
