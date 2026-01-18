import { ReactNode } from 'react'
import { useXRTeleport, UseXRTeleportOptions } from './hooks/useXRTeleport'

export interface XRTeleportProps extends UseXRTeleportOptions {
  children?: ReactNode
  onTeleport?: (position: { x: number; y: number; z: number }) => void
}

export function XRTeleport({ children, onTeleport, ...options }: XRTeleportProps) {
  const { teleportation } = useXRTeleport(options)

  // Set up teleport callback
  if (teleportation && onTeleport) {
    teleportation.onTeleport = (position) => {
      onTeleport({ x: position.x, y: position.y, z: position.z })
    }
  }

  return <>{children}</>
}

