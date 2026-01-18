import { useEffect, useState, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { XRController, XRControllerState } from '../../core'

export interface UseXRControllerOptions {
  index?: number
  showRay?: boolean
  rayLength?: number
  rayColor?: THREE.Color | string | number
}

export interface UseXRControllerReturn {
  controller: XRController | null
  state: XRControllerState | null
  isSelecting: boolean
  isSqueezing: boolean
  raycast: (objects: THREE.Object3D[]) => Promise<THREE.Intersection[]>
  raycastSync: (objects: THREE.Object3D[]) => THREE.Intersection[]
}

export function useXRController(
  options: UseXRControllerOptions = {}
): UseXRControllerReturn {
  const { gl, scene, camera } = useThree()
  const [controller, setController] = useState<XRController | null>(null)
  const [state, setState] = useState<XRControllerState | null>(null)
  const controllerRef = useRef<XRController | null>(null)
  const groupRef = useRef<THREE.Group | null>(null)

  useEffect(() => {
    if (!gl || !gl.xr || !gl.xr.getSession) {
      return
    }

    // Check if session is available
    const checkSession = () => {
      const session = gl.xr.getSession()
      if (!session) {
        return null
      }
      return session
    }

    // Create controller group
    const group = new THREE.Group()
    group.name = `XRController-${options.index ?? 0}`
    groupRef.current = group
    
    // Add group to scene
    scene.add(group)

    // Wait for input sources
    const setupController = () => {
      const session = checkSession()
      if (!session) {
        return
      }

      const inputSources = session.inputSources
      const inputSourceIndex = options.index ?? 0

      if (inputSourceIndex < inputSources.length) {
        const inputSource = inputSources[inputSourceIndex]
        
        // Only create if we don't already have a controller for this input source
        if (controllerRef.current) {
          return
        }
        
        const controllerInstance = new XRController(inputSource, group)

        // Apply options
        if (options.showRay !== undefined) {
          controllerInstance.setShowRay(options.showRay)
        }
        if (options.rayLength !== undefined) {
          controllerInstance.setRayLength(options.rayLength)
        }
        if (options.rayColor !== undefined) {
          controllerInstance.setRayColor(options.rayColor)
        }

        controllerRef.current = controllerInstance
        setController(controllerInstance)
        setState(controllerInstance.getState())
      }
    }

    // Try immediately
    setupController()

    // Track sessions we've added listeners to
    const sessionsWithListeners = new Set<XRSession>()

    // Set up polling interval to check for controllers (in case events don't fire)
    const pollInterval = setInterval(() => {
      const session = checkSession()
      if (session && !controllerRef.current) {
        setupController()
      }
    }, 500) // Check every 500ms

    // Also listen for input sources change on existing session
    const initialSession = checkSession()
    if (initialSession) {
      initialSession.addEventListener('inputsourceschange', setupController)
      sessionsWithListeners.add(initialSession)
      // Log removed to reduce console spam - event listener is set up silently
    }
    
    // Also check periodically in case session becomes available later
    const sessionCheckInterval = setInterval(() => {
      const currentSession = checkSession()
      if (currentSession && !sessionsWithListeners.has(currentSession)) {
        currentSession.addEventListener('inputsourceschange', setupController)
        sessionsWithListeners.add(currentSession)
        setupController()
      }
    }, 1000) // Check every second

    return () => {
      clearInterval(pollInterval)
      clearInterval(sessionCheckInterval)
      // Remove listeners from all sessions we've tracked
      sessionsWithListeners.forEach((session) => {
        session.removeEventListener('inputsourceschange', setupController)
      })
      sessionsWithListeners.clear()
      if (controllerRef.current) {
        controllerRef.current.dispose()
        controllerRef.current = null
      }
      if (groupRef.current) {
        scene.remove(groupRef.current)
        groupRef.current = null
      }
      setController(null)
      setState(null)
    }
  }, [gl, scene, options.index, options.showRay, options.rayLength, options.rayColor])

  // Update controller in render loop
  useFrame(() => {
    if (!controllerRef.current || !gl.xr || !gl.xr.getSession) return

    const session = gl.xr.getSession()
    if (!session) return

    const frame = gl.xr.getFrame()
    if (!frame) return

    const referenceSpace = gl.xr.getReferenceSpace()
    if (!referenceSpace) return

    controllerRef.current.update(frame, referenceSpace)
    const newState = controllerRef.current.getState()
    setState(newState)
  })

  const raycast = async (objects: THREE.Object3D[]): Promise<THREE.Intersection[]> => {
    if (!controllerRef.current) return []
    // Pass camera and dom for fragments raycast support
    return controllerRef.current.raycast(objects, camera, gl.domElement || undefined)
  }
  
  // Synchronous raycast for backwards compatibility (uses standard Three.js raycasting)
  const raycastSync = (objects: THREE.Object3D[]): THREE.Intersection[] => {
    if (!controllerRef.current) return []
    return controllerRef.current.raycastSync(objects)
  }

  return {
    controller,
    state,
    isSelecting: state?.isSelecting ?? false,
    isSqueezing: state?.isSqueezing ?? false,
    raycast,
    raycastSync,
  }
}

