import { useEffect, useRef, ReactNode } from 'react'
import { useXR, UseXROptions } from './hooks/useXR'

export interface XRSessionProps extends UseXROptions {
  children?: ReactNode
  onSessionStart?: () => void
  onSessionEnd?: () => void
  onError?: (error: Error) => void
}

export function XRSession({
  children,
  onSessionStart,
  onSessionEnd,
  onError,
  ...options
}: XRSessionProps) {
  const { sessionManager, error } = useXR(options)
  const callbacksRef = useRef({ onSessionStart, onSessionEnd, onError })

  // Update callbacks ref
  useEffect(() => {
    callbacksRef.current = { onSessionStart, onSessionEnd, onError }
  }, [onSessionStart, onSessionEnd, onError])

  // Set up session manager callbacks
  useEffect(() => {
    if (!sessionManager) return

    sessionManager.onSessionStart = () => {
      callbacksRef.current.onSessionStart?.()
    }

    sessionManager.onSessionEnd = () => {
      callbacksRef.current.onSessionEnd?.()
    }

    sessionManager.onError = (err) => {
      callbacksRef.current.onError?.(err)
    }
  }, [sessionManager])

  // Handle errors
  useEffect(() => {
    if (error) {
      callbacksRef.current.onError?.(error)
    }
  }, [error])

  return <>{children}</>
}

