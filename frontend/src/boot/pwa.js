import { defineBoot } from '#q-app'
import { Notify } from 'quasar'

export default defineBoot(({ app }) => {
  let dismissOfflineNotice

  function updateConnection() {
    if (navigator.onLine) {
      dismissOfflineNotice?.()
      dismissOfflineNotice = undefined
    } else if (!dismissOfflineNotice) {
      dismissOfflineNotice = Notify.create({
        type: 'warning',
        message: 'No internet connection. Reconnect to send and receive messages.',
        timeout: 0,
        position: 'top',
      })
    }
  }

  window.addEventListener('online', updateConnection)
  window.addEventListener('offline', updateConnection)
  updateConnection()

  app.onUnmount(() => {
    window.removeEventListener('online', updateConnection)
    window.removeEventListener('offline', updateConnection)
    dismissOfflineNotice?.()
  })
})
