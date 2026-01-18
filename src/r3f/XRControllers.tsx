import { useEffect, useRef, ReactNode } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useXRController, UseXRControllerOptions } from './hooks/useXRController'

export interface XRControllersProps extends UseXRControllerOptions {
  children?: ReactNode
  onSelect?: (controllerIndex: number, target: THREE.Object3D | null) => void
  onSelectStart?: (controllerIndex: number) => void
  onSelectEnd?: (controllerIndex: number) => void
  maxControllers?: number
}

// Individual controller component
function XRControllerItem({
  index,
  options,
  onSelect,
  onSelectStart,
  onSelectEnd,
}: {
  index: number
  options: UseXRControllerOptions
  onSelect?: (controllerIndex: number, target: THREE.Object3D | null) => void
  onSelectStart?: (controllerIndex: number) => void
  onSelectEnd?: (controllerIndex: number) => void
}) {
  const { scene } = useThree()
  const { controller, raycast } = useXRController({ ...options, index })
  const loggedControllerRef = useRef<typeof controller | null>(null)

  useEffect(() => {
    if (!controller) {
      return
    }

    if (loggedControllerRef.current !== controller) {
      loggedControllerRef.current = controller
    }
  }, [controller, index])

  // Set up event listeners separately to avoid re-running when callbacks change
  useEffect(() => {
    if (!controller) {
      return
    }

    const handleSelectStart = () => {
      onSelectStart?.(index)
    }

    const handleSelectEnd = async () => {
      onSelectEnd?.(index)

      // Perform raycast on select (async for fragments support)
      if (onSelect) {
        const intersections = await raycast(scene.children)
        const target = intersections.length > 0 ? intersections[0].object : null
        onSelect(index, target)
      }
    }

    controller.addEventListener('selectstart', handleSelectStart)
    controller.addEventListener('selectend', handleSelectEnd)

    return () => {
      controller.removeEventListener('selectstart', handleSelectStart)
      controller.removeEventListener('selectend', handleSelectEnd)
    }
  }, [controller, index, scene, onSelect, onSelectStart, onSelectEnd, raycast])

  return null
}

export function XRControllers({
  children,
  onSelect,
  onSelectStart,
  onSelectEnd,
  maxControllers = 2,
  ...options
}: XRControllersProps) {
  return (
    <>
      {Array.from({ length: maxControllers }, (_, i) => (
        <XRControllerItem
          key={i}
          index={i}
          options={options}
          onSelect={onSelect}
          onSelectStart={onSelectStart}
          onSelectEnd={onSelectEnd}
        />
      ))}
      {children}
    </>
  )
}

