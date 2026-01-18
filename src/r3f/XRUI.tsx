import { useEffect, useRef, ReactNode } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { XRUIOverlay, XRUIOverlayOptions } from '../core'

export interface XRUIProps extends XRUIOverlayOptions {
  children?: ReactNode
  onRender?: (context: CanvasRenderingContext2D, width: number, height: number) => void
}

export function XRUI({ children, onRender, ...options }: XRUIProps) {
  const { scene, camera } = useThree()
  const overlayRef = useRef<XRUIOverlay | null>(null)

  useEffect(() => {
    const overlay = new XRUIOverlay(scene, camera, options)

    if (onRender) {
      overlay.onRender = onRender
    }

    overlayRef.current = overlay

    return () => {
      overlay.dispose()
      overlayRef.current = null
    }
  }, [scene, camera, JSON.stringify(options)])

  // Update overlay in render loop
  useFrame(() => {
    if (overlayRef.current) {
      overlayRef.current.update()
    }
  })

  return <>{children}</>
}

