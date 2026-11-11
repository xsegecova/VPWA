import { io } from 'socket.io-client'
import { TOKEN_KEY } from './api'

const apiUrl = import.meta.env.API_BASE_URL || 'http://localhost:3333/api/v1'


//preparation of socket
export const socket = io(new URL(apiUrl).origin, {
  autoConnect: false,

  auth: (callback) => {
    callback({
      token: sessionStorage.getItem(TOKEN_KEY),
    })
  },
})
