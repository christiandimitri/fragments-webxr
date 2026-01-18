import * as THREE from 'three'

/**
 * FragmentsXR - Integration for ThatOpen fragments in WebXR
 * 
 * This module provides utilities for loading and rendering ThatOpen fragments
 * in WebXR environments with performance optimizations.
 */

export interface FragmentsXROptions {
  /**
   * Maximum number of fragments to render per frame (for performance)
   */
  maxFragmentsPerFrame?: number

  /**
   * LOD (Level of Detail) distance thresholds
   */
  lodDistances?: number[]

  /**
   * Enable frustum culling
   */
  frustumCulling?: boolean

  /**
   * Enable occlusion culling (if supported)
   */
  occlusionCulling?: boolean
}

export class FragmentsXR {
  private scene: THREE.Scene
  private options: Required<FragmentsXROptions>
  private fragmentsObject: THREE.Object3D | null = null

  constructor(scene: THREE.Scene, options: FragmentsXROptions = {}) {
    this.scene = scene
    this.options = {
      maxFragmentsPerFrame: options.maxFragmentsPerFrame ?? 1000,
      lodDistances: options.lodDistances ?? [10, 25, 50],
      frustumCulling: options.frustumCulling ?? true,
      occlusionCulling: options.occlusionCulling ?? false,
    }
  }

  /**
   * Load fragments object into XR scene
   * 
   * @param fragmentsObject - The fragments object from @thatopen/fragments
   */
  public loadFragments(fragmentsObject: THREE.Object3D): void {
    // Remove existing fragments if any
    if (this.fragmentsObject) {
      this.scene.remove(this.fragmentsObject)
    }

    this.fragmentsObject = fragmentsObject
    this.scene.add(fragmentsObject)

    // Optimize for XR
    this.optimizeForXR(fragmentsObject)
  }

  /**
   * Optimize fragments for XR rendering
   */
  private optimizeForXR(object: THREE.Object3D): void {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        // Enable frustum culling
        child.frustumCulled = this.options.frustumCulling

        // Optimize geometry
        if (child.geometry) {
          // Merge vertices if possible
          if (!child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals()
          }
        }

        // Optimize materials
        if (child.material) {
          const materials = Array.isArray(child.material)
            ? child.material
            : [child.material]

          materials.forEach((material) => {
            if (material instanceof THREE.MeshStandardMaterial) {
              // Use lower quality settings for better performance
              material.roughness = 0.7
              material.metalness = 0.1
            }
          })
        }
      }
    })
  }

  /**
   * Update LOD based on camera distance
   */
  public updateLOD(cameraPosition: THREE.Vector3): void {
    if (!this.fragmentsObject) return

    this.fragmentsObject.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const distance = cameraPosition.distanceTo(child.position)

        // Adjust visibility based on distance
        if (distance > this.options.lodDistances[this.options.lodDistances.length - 1]) {
          child.visible = false
        } else {
          child.visible = true
        }
      }
    })
  }

  /**
   * Select element in XR space
   */
  public selectElement(
    raycaster: THREE.Raycaster,
    objects: THREE.Object3D[] = []
  ): THREE.Intersection | null {
    if (!this.fragmentsObject) return null

    const allObjects = objects.length > 0 ? objects : [this.fragmentsObject]
    const intersections = raycaster.intersectObjects(allObjects, true)

    return intersections.length > 0 ? intersections[0] : null
  }

  /**
   * Highlight element
   */
  public highlightElement(object: THREE.Object3D, color: THREE.Color | number = 0x00ff00): void {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material]

        materials.forEach((material) => {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.emissive.set(color)
            material.emissiveIntensity = 0.5
          }
        })
      }
    })
  }

  /**
   * Clear highlight
   */
  public clearHighlight(object: THREE.Object3D): void {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material]

        materials.forEach((material) => {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.emissive.set(0x000000)
            material.emissiveIntensity = 0
          }
        })
      }
    })
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    if (this.fragmentsObject) {
      this.scene.remove(this.fragmentsObject)
      this.fragmentsObject = null
    }
  }
}

