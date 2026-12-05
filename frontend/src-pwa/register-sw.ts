import { Notify } from 'quasar'
import { register } from 'register-service-worker'

// Quasar's service worker lifecycle: https://quasar.dev/quasar-cli-vite/developing-pwa/handling-service-worker/
let reloadRequested = false
let offeredWorker: ServiceWorker | null = null

navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (reloadRequested) window.location.reload()
})

function offerUpdate(registration: ServiceWorkerRegistration) {
  const worker = registration.waiting
  if (!worker || worker === offeredWorker) return
  offeredWorker = worker
  Notify.create({
    message: 'A new version of Serpent is available.',
    timeout: 0,
    actions: [
      {
        label: 'Reload',
        color: 'primary',
        handler: () => {
          reloadRequested = true
          worker.postMessage({ type: 'SKIP_WAITING' })
        },
      },
      { label: 'Later', color: 'grey-5' },
    ],
  })
}

register(import.meta.env.QUASAR_SERVICE_WORKER_FILE, {
  registered(registration) {
    // Offer an update that was already waiting before this page opened.
    if (navigator.serviceWorker.controller) offerUpdate(registration)
  },
  updated: offerUpdate,
  error() {
    Notify.create({
      type: 'warning',
      message: 'Offline support could not be enabled. Reload when connected.',
    })
  },
})
