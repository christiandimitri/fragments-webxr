import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { XRTeleportation, XRTeleportationOptions, TeleportTarget } from '../../core'
import { useXRController } from './useXRController'

export interface UseXRTeleportOptions extends XRTeleportationOptions {
  controllerIndex?: number
}

export interface UseXRTeleportReturn {
  teleportation: XRTeleportation | null
  currentTarget: TeleportTarget | null
  teleport: (position: THREE.Vector3) => void
}

export function useXRTeleport(options: UseXRTeleportOptions = {}): UseXRTeleportReturn {
  const { scene, camera } = useThree()
  const { controller } = useXRController({ index: options.controllerIndex })
  const teleportationRef = useRef<XRTeleportation | null>(null)
  const [currentTarget, setCurrentTarget] = useState<TeleportTarget | null>(null)

  useEffect(() => {
    const teleportation = new XRTeleportation(scene, camera, options)

    // Set up target change callback
    teleportation.onTargetChange = (target) => {
      setCurrentTarget(target)
    }

    teleportationRef.current = teleportation

    return () => {
      teleportation.dispose()
      teleportationRef.current = null
    }
  }, [scene, camera, JSON.stringify(options)])

  // Set controller when available
  useEffect(() => {
    if (teleportationRef.current && controller) {
      teleportationRef.current.setController(controller)
    }
  }, [controller])

  // Update teleportation in render loop
  useFrame(() => {
    if (teleportationRef.current) {
      teleportationRef.current.update()
    }
  })

  const teleport = (position: THREE.Vector3) => {
    if (teleportationRef.current) {
      // Direct teleport (can be called programmatically)
      teleportationRef.current.performTeleport(position)
    }
  }

  return {
    teleportation: teleportationRef.current,
    currentTarget,
    teleport,
  }
}

