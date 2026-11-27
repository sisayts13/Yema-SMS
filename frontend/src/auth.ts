import { createContext, useContext } from 'react'

export interface AuthUser {
  id: string | number
  username: string
  email: string | null
  fullName: string
  role: string
  mustChangePassword?: boolean
}

// Provided by the protected layout so any page can read the signed-in user.
export const AuthContext = createContext<AuthUser | null>(null)

export function useCurrentUser(): AuthUser | null {
  return useContext(AuthContext)
}
