import { useEffect, useState, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  XRSessionManager,
  XRSessionManagerOptions,
  XRSessionState,
} from '../../core'

export interface UseXROptions extends XRSessionManagerOptions {
  autoStart?: boolean
}

export interface UseXRReturn {
  sessionManager: XRSessionManager | null
  state: XRSessionState
  isSupported: boolean
  isPresenting: boolean
  startSession: () => Promise<void>
  endSession: () => Promise<void>
  error: Error | null
}

export function useXR(options: UseXROptions = {}): UseXRReturn {
  const { gl } = useThree()
  const [sessionManager, setSessionManager] = useState<XRSessionManager | null>(null)
  const [state, setState] = useState<XRSessionState>({
    isPresenting: false,
    session: null,
    referenceSpace: null,
    frame: null,
  })
  const [error, setError] = useState<Error | null>(null)
  const managerRef = useRef<XRSessionManager | null>(null)

  // Initialize session manager
  useEffect(() => {
    if (!gl || managerRef.current) return

    try {
      const manager = new XRSessionManager(gl as THREE.WebGLRenderer, options)
      managerRef.current = manager

      // Subscribe to state changes
      const unsubscribe = manager.subscribe((newState) => {
        setState(newState)
      })

      // Set up error handler
      manager.onError = (err) => {
        setError(err)
      }

      setSessionManager(manager)

      // Auto-start if requested
      if (options.autoStart) {
        manager.requestSession().catch((err) => {
          setError(err)
        })
      }

      return () => {
        unsubscribe()
        manager.dispose()
        managerRef.current = null
        setSessionManager(null)
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      setError(error)
    }
  }, [gl, options.mode, options.referenceSpace])

  const startSession = async () => {
    if (!managerRef.current) return
    try {
      await managerRef.current.requestSession()
      setError(null)
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      setError(error)
      throw error
    }
  }

  const endSession = async () => {
    if (!managerRef.current) return
    try {
      await managerRef.current.endSession()
      setError(null)
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      setError(error)
      throw error
    }
  }

  return {
    sessionManager,
    state,
    isSupported: XRSessionManager.isSupported(),
    isPresenting: state.isPresenting,
    startSession,
    endSession,
    error,
  }
}

