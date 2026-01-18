import * as THREE from 'three'

/**
 * IFCXR - Integration for IFC/BIM models in WebXR
 * 
 * This module provides utilities for loading and rendering IFC models
 * in WebXR environments with BIM-specific optimizations.
 */

export interface IFCXROptions {
  /**
   * Maximum number of elements to render per frame
   */
  maxElementsPerFrame?: number

  /**
   * Enable element highlighting
   */
  enableHighlighting?: boolean

  /**
   * Highlight color
   */
  highlightColor?: THREE.Color | string | number

  /**
   * Enable element selection
   */
  enableSelection?: boolean

  /**
   * Selection color
   */
  selectionColor?: THREE.Color | string | number
}

export class IFCXR {
  private scene: THREE.Scene
  private options: Required<IFCXROptions>
  private ifcModel: THREE.Object3D | null = null
  private selectedElements: Set<THREE.Object3D> = new Set()
  private highlightedElement: THREE.Object3D | null = null

  constructor(scene: THREE.Scene, options: IFCXROptions = {}) {
    this.scene = scene
    this.options = {
      maxElementsPerFrame: options.maxElementsPerFrame ?? 500,
      enableHighlighting: options.enableHighlighting ?? true,
      highlightColor: options.highlightColor ?? 0x00ff00,
      enableSelection: options.enableSelection ?? true,
      selectionColor: options.selectionColor ?? 0x0088ff,
    }
  }

  /**
   * Load IFC model into XR scene
   * 
   * @param ifcModel - The IFC model object (from web-ifc-three or similar)
   */
  public loadIFCModel(ifcModel: THREE.Object3D): void {
    // Remove existing model if any
    if (this.ifcModel) {
      this.scene.remove(this.ifcModel)
    }

    this.ifcModel = ifcModel
    this.scene.add(ifcModel)

    // Optimize for XR
    this.optimizeForXR(ifcModel)
  }

  /**
   * Optimize IFC model for XR rendering
   */
  private optimizeForXR(object: THREE.Object3D): void {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        // Enable frustum culling
        child.frustumCulled = true

        // Optimize geometry
        if (child.geometry) {
          // Compute normals if missing
          if (!child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals()
          }

          // Merge vertices if possible
          if (child.geometry instanceof THREE.BufferGeometry) {
            child.geometry.computeBoundingBox()
            child.geometry.computeBoundingSphere()
          }
        }

        // Optimize materials
        if (child.material) {
          const materials = Array.isArray(child.material)
            ? child.material
            : [child.material]

          materials.forEach((material) => {
            if (material instanceof THREE.MeshStandardMaterial) {
              // Optimize for performance
              material.roughness = 0.8
              material.metalness = 0.1
              material.flatShading = false
            }
          })
        }

        // Store original material for highlighting
        if (!child.userData.originalMaterial) {
          child.userData.originalMaterial = child.material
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
    if (!this.ifcModel) return null

    const allObjects = objects.length > 0 ? objects : [this.ifcModel]
    const intersections = raycaster.intersectObjects(allObjects, true)

    if (intersections.length > 0) {
      const intersection = intersections[0]
      const element = intersection.object

      if (this.options.enableSelection) {
        this.addSelection(element)
      }

      return intersection
    }

    return null
  }

  /**
   * Add element to selection
   */
  public addSelection(element: THREE.Object3D): void {
    if (!this.options.enableSelection) return

    this.selectedElements.add(element)
    this.highlightElement(element, this.options.selectionColor, true)
  }

  /**
   * Remove element from selection
   */
  public removeSelection(element: THREE.Object3D): void {
    this.selectedElements.delete(element)
    this.clearHighlight(element)
  }

  /**
   * Clear all selections
   */
  public clearSelection(): void {
    this.selectedElements.forEach((element) => {
      this.clearHighlight(element)
    })
    this.selectedElements.clear()
  }

  /**
   * Highlight element
   */
  public highlightElement(
    element: THREE.Object3D,
    color: THREE.Color | string | number = this.options.highlightColor,
    isSelection: boolean = false
  ): void {
    if (!this.options.enableHighlighting && !isSelection) return

    // Clear previous highlight if not selection
    if (!isSelection && this.highlightedElement) {
      this.clearHighlight(this.highlightedElement)
    }

    const colorValue =
      typeof color === 'string' || typeof color === 'number'
        ? new THREE.Color(color)
        : color

    element.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material]

        materials.forEach((material) => {
          if (material instanceof THREE.MeshStandardMaterial) {
            // Store original if not already stored
            if (!child.userData.originalMaterial) {
              child.userData.originalMaterial = material.clone()
            }

            // Apply highlight
            material.emissive.copy(colorValue)
            material.emissiveIntensity = isSelection ? 0.7 : 0.5
          }
        })
      }
    })

    if (!isSelection) {
      this.highlightedElement = element
    }
  }

  /**
   * Clear highlight
   */
  public clearHighlight(element: THREE.Object3D): void {
    element.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const originalMaterial = child.userData.originalMaterial

        if (originalMaterial) {
          // Restore original material
          if (Array.isArray(child.material)) {
            child.material = originalMaterial.map((mat: THREE.Material) => mat.clone())
          } else {
            child.material = originalMaterial.clone()
          }
        } else {
          // Fallback: clear emissive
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
      }
    })

    if (this.highlightedElement === element) {
      this.highlightedElement = null
    }
  }

  /**
   * Get selected elements
   */
  public getSelectedElements(): THREE.Object3D[] {
    return Array.from(this.selectedElements)
  }

  /**
   * Get IFC element data (if available from IFC.js)
   */
  public getElementData(element: THREE.Object3D): any {
    return element.userData.ifcData || null
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    this.clearSelection()

    if (this.highlightedElement) {
      this.clearHighlight(this.highlightedElement)
      this.highlightedElement = null
    }

    if (this.ifcModel) {
      this.scene.remove(this.ifcModel)
      this.ifcModel = null
    }
  }
}

