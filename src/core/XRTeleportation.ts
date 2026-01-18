import * as THREE from 'three'
import { XRController } from './XRController'

export interface XRTeleportationOptions {
  enabled?: boolean
  arcColor?: THREE.Color | string | number
  arcSegments?: number
  arcHeight?: number
  maxDistance?: number
  minDistance?: number
  validSurfaceColor?: THREE.Color | string | number
  invalidSurfaceColor?: THREE.Color | string | number
  surfaceNormalThreshold?: number
}

export interface TeleportTarget {
  position: THREE.Vector3
  normal: THREE.Vector3
  valid: boolean
  distance: number
}

export class XRTeleportation {
  private scene: THREE.Scene
  private camera: THREE.Camera
  private controller: XRController | null = null
  private enabled: boolean = true
  private options: Required<XRTeleportationOptions>
  private arcGroup: THREE.Group | null = null
  private arcLine: THREE.Line | null = null
  private targetMarker: THREE.Mesh | null = null
  private currentTarget: TeleportTarget | null = null
  private wasTriggerPressed: boolean = false

  // Event callbacks
  public onTeleport?: (position: THREE.Vector3) => void
  public onTargetChange?: (target: TeleportTarget | null) => void

  constructor(scene: THREE.Scene, camera: THREE.Camera, options: XRTeleportationOptions = {}) {
    this.scene = scene
    this.camera = camera

    this.options = {
      enabled: options.enabled ?? true,
      arcColor: options.arcColor ?? 0x00ff00,
      arcSegments: options.arcSegments ?? 30,
      arcHeight: options.arcHeight ?? 2.0,
      maxDistance: options.maxDistance ?? 10.0,
      minDistance: options.minDistance ?? 0.5,
      validSurfaceColor: options.validSurfaceColor ?? 0x00ff00,
      invalidSurfaceColor: options.invalidSurfaceColor ?? 0xff0000,
      surfaceNormalThreshold: options.surfaceNormalThreshold ?? 0.7, // cos(45°)
    }

    this.createVisualization()
  }

  /**
   * Set controller for teleportation
   */
  public setController(controller: XRController): void {
    this.controller = controller
  }

  /**
   * Enable/disable teleportation
   */
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) {
      this.hideVisualization()
    }
  }

  /**
   * Update teleportation (call in render loop)
   */
  public update(): void {
    if (!this.enabled || !this.controller) {
      this.hideVisualization()
      this.wasTriggerPressed = false
      return
    }

    // Check if trigger is pressed - try multiple button indices
    let triggerPressed = this.controller.isButtonPressed(0) // Primary trigger (index 0)
    
    // Also check trigger value (analog) - some controllers use value > 0.5
    if (!triggerPressed) {
      const triggerValue = this.controller.getButtonValue(0)
      triggerPressed = triggerValue > 0.5
    }

    if (triggerPressed) {
      // Update arc while trigger is held
      this.updateArc()
      this.wasTriggerPressed = true
    } else {
      // Trigger is not pressed
      if (this.wasTriggerPressed) {
        // Trigger was just released - perform teleport
        if (this.currentTarget && this.currentTarget.valid) {
          this.performTeleport(this.currentTarget.position)
        }
        this.wasTriggerPressed = false
      }
      this.hideVisualization()
    }
  }

  /**
   * Update arc visualization
   */
  private updateArc(): void {
    if (!this.controller) return

    const raycaster = this.controller.getRaycaster()
    const direction = this.controller.getDirection()
    const origin = this.controller.getState().position

    // Calculate arc trajectory
    const arcPoints = this.calculateArc(origin, direction)

    // Raycast to find intersection - include all objects in scene
    const intersections = raycaster.intersectObjects(this.scene.children, true)
    
    // Also raycast along the arc path to find ground intersections
    const arcRaycaster = new THREE.Raycaster()
    let closestIntersection: THREE.Intersection | null = null
    let minDistance = Infinity
    
    // Sample points along the arc and raycast downward
    for (let i = 0; i < arcPoints.length; i++) {
      const point = arcPoints[i]
      arcRaycaster.set(point, new THREE.Vector3(0, -1, 0)) // Raycast downward
      const downwardIntersections = arcRaycaster.intersectObjects(this.scene.children, true)
      
      for (const intersection of downwardIntersections) {
        const distance = intersection.distance
        if (distance < minDistance && distance < 5) { // Max 5 units down
          minDistance = distance
          closestIntersection = intersection
        }
      }
    }
    
    // Use the closest intersection from either method
    const allIntersections = closestIntersection 
      ? [...intersections, closestIntersection]
      : intersections
    
    const validTarget = this.findValidTarget(allIntersections, arcPoints)

    // Update visualization
    this.updateArcVisualization(arcPoints, validTarget)
    this.currentTarget = validTarget
    this.onTargetChange?.(validTarget)
  }

  /**
   * Calculate arc trajectory using a smooth parabolic curve
   */
  private calculateArc(origin: THREE.Vector3, direction: THREE.Vector3): THREE.Vector3[] {
    const points: THREE.Vector3[] = []
    const segments = this.options.arcSegments
    const maxDistance = this.options.maxDistance
    const arcHeight = this.options.arcHeight

    // Normalize direction for horizontal component
    const horizontalDir = new THREE.Vector3(direction.x, 0, direction.z)
    const horizontalLength = horizontalDir.length()
    
    if (horizontalLength < 0.001) {
      // If direction is mostly vertical, create a simple vertical arc
      for (let i = 0; i <= segments; i++) {
        const t = i / segments
        const distance = t * maxDistance
        const y = origin.y + direction.y * distance - arcHeight * t * (1 - t)
        points.push(new THREE.Vector3(origin.x, y, origin.z))
      }
      return points
    }
    
    horizontalDir.normalize()

    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const distance = t * maxDistance

      // Horizontal position (follows direction)
      const x = origin.x + horizontalDir.x * distance
      const z = origin.z + horizontalDir.z * distance
      
      // Vertical position (parabolic curve)
      // Use a quadratic bezier-like curve: starts at origin.y, peaks at arcHeight, ends lower
      // Formula: y = y0 + (direction.y * distance) + arcHeight * (4 * t * (1 - t))
      // The 4 multiplier makes the curve more pronounced
      const verticalOffset = direction.y * distance
      const parabolicHeight = arcHeight * 4 * t * (1 - t) // More pronounced curve
      const y = origin.y + verticalOffset + parabolicHeight

      points.push(new THREE.Vector3(x, y, z))
    }

    return points
  }

  /**
   * Find valid teleport target
   */
  private findValidTarget(
    intersections: THREE.Intersection[],
    _arcPoints: THREE.Vector3[]
  ): TeleportTarget | null {
    if (intersections.length === 0) return null

    // Find closest intersection along the arc
    let closestIntersection: THREE.Intersection | null = null
    let minDistance = Infinity

    for (const intersection of intersections) {
      const distance = intersection.distance
      if (distance < minDistance && distance >= this.options.minDistance) {
        minDistance = distance
        closestIntersection = intersection
      }
    }

    if (!closestIntersection) return null

    const position = closestIntersection.point.clone()
    const normal = closestIntersection.face?.normal
      ? new THREE.Vector3()
          .copy(closestIntersection.face.normal)
          .transformDirection(closestIntersection.object.matrixWorld)
      : new THREE.Vector3(0, 1, 0)

    // Check if surface is valid (not too steep)
    const isValid = normal.y >= this.options.surfaceNormalThreshold

    return {
      position,
      normal,
      valid: isValid,
      distance: minDistance,
    }
  }

  /**
   * Update arc visualization
   */
  private updateArcVisualization(arcPoints: THREE.Vector3[], target: TeleportTarget | null): void {
    if (!this.arcLine) return

    // Update arc line geometry
    const geometry = this.arcLine.geometry as THREE.BufferGeometry
    geometry.setFromPoints(arcPoints)

    // Update color based on validity
    const material = this.arcLine.material as THREE.LineBasicMaterial
    if (target && target.valid) {
      material.color.set(this.options.validSurfaceColor as number)
    } else {
      material.color.set(this.options.invalidSurfaceColor as number)
    }

    // Update target marker
    if (this.targetMarker) {
      if (target && target.valid) {
        this.targetMarker.position.copy(target.position)
        this.targetMarker.position.y += 0.01 // Slightly above surface
        this.targetMarker.visible = true
        const markerMaterial = this.targetMarker.material as THREE.MeshBasicMaterial
        markerMaterial.color.set(this.options.validSurfaceColor as number)
      } else {
        this.targetMarker.visible = false
      }
    }

    this.arcGroup!.visible = true
  }

  /**
   * Perform teleport
   */
  public performTeleport(position: THREE.Vector3): void {
    // Store current camera position
    const currentPos = this.camera.position.clone()
    
    // Calculate offset to maintain relative position
    const offset = new THREE.Vector3()
    offset.subVectors(position, currentPos)
    
    // Keep camera at standing height (1.6m above ground)
    const targetY = position.y + 1.6
    offset.y = targetY - currentPos.y

    // Update camera position
    this.camera.position.add(offset)

    // If camera has a parent (common in R3F), update parent position instead
    if (this.camera.parent) {
      this.camera.parent.position.add(offset)
    } else {
      // Direct camera position update
      this.camera.position.copy(new THREE.Vector3(position.x, targetY, position.z))
    }

    this.onTeleport?.(position.clone())
  }

  /**
   * Create visualization
   */
  private createVisualization(): void {
    this.arcGroup = new THREE.Group()
    this.arcGroup.name = 'XRTeleportationArc'
    this.arcGroup.visible = false

    // Create arc line
    const arcGeometry = new THREE.BufferGeometry()
    const arcMaterial = new THREE.LineBasicMaterial({
      color: this.options.arcColor as number,
      linewidth: 3,
      transparent: true,
      opacity: 0.8,
    })

    this.arcLine = new THREE.Line(arcGeometry, arcMaterial)
    this.arcGroup.add(this.arcLine)

    // Create target marker
    const markerGeometry = new THREE.RingGeometry(0.1, 0.2, 32)
    const markerMaterial = new THREE.MeshBasicMaterial({
      color: this.options.validSurfaceColor as number,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
    })

    this.targetMarker = new THREE.Mesh(markerGeometry, markerMaterial)
    this.targetMarker.rotation.x = -Math.PI / 2
    this.targetMarker.visible = false
    this.arcGroup.add(this.targetMarker)

    this.scene.add(this.arcGroup)
  }

  /**
   * Hide visualization
   */
  private hideVisualization(): void {
    if (this.arcGroup) {
      this.arcGroup.visible = false
    }
    if (this.targetMarker) {
      this.targetMarker.visible = false
    }
    this.currentTarget = null
    this.onTargetChange?.(null)
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    if (this.arcGroup) {
      this.scene.remove(this.arcGroup)

      if (this.arcLine) {
        this.arcLine.geometry.dispose()
        if (this.arcLine.material instanceof THREE.Material) {
          this.arcLine.material.dispose()
        }
      }

      if (this.targetMarker) {
        this.targetMarker.geometry.dispose()
        if (this.targetMarker.material instanceof THREE.Material) {
          this.targetMarker.material.dispose()
        }
      }

      this.arcGroup = null
      this.arcLine = null
      this.targetMarker = null
    }

    this.controller = null
    this.onTeleport = undefined
    this.onTargetChange = undefined
  }
}

