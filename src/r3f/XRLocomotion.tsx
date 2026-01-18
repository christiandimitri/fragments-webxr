import { ReactNode } from 'react'
import { useXRLocomotion, UseXRLocomotionOptions } from './hooks/useXRLocomotion'

export interface XRLocomotionProps extends UseXRLocomotionOptions {
  children?: ReactNode
}

export function XRLocomotion(props: XRLocomotionProps) {
  useXRLocomotion(props)
  return <>{props.children}</>
}

