import * as THREE from 'three'

export interface XRPlayerCollisionOptions {
  /**
   * Minimum distance from player to geometry before collision is detected
   * Default: 0.2 (20cm)
   */
  collisionRadius?: number
  
  /**
   * Number of raycast directions to check (more = more accurate but slower)
   * Default: 8 (forward, backward, left, right, and 4 diagonals)
   */
  raycastDirections?: number
  
  /**
   * Maximum raycast distance
   * Default: 2.0
   */
  maxRaycastDistance?: number
  
  /**
   * Objects to exclude from collision detection
   */
  excludeObjects?: THREE.Object3D[]
  
  /**
   * Whether to check collision in all directions or just movement direction
   * Default: true (check all directions for better collision detection)
   */
  checkAllDirections?: boolean
}

export interface CollisionCheckResult {
  /**
   * Whether there's a collision blocking movement
   */
  hasCollision: boolean
  
  /**
   * Distance to nearest geometry
   */
  distance: number
  
  /**
   * Direction that has collision (if any)
   */
  blockedDirection?: THREE.Vector3
}

// Fragments model interface (same as in XRController)
interface FragmentsModel {
  raycast(params: { camera: THREE.Camera; mouse: THREE.Vector2; dom: HTMLElement }): Promise<FragmentsRaycastResult | null>
  object?: THREE.Object3D
}

interface FragmentsRaycastResult {
  point: THREE.Vector3
  normal?: THREE.Vector3
  distance: number
  localId: number
  object: THREE.Object3D
}

export class XRPlayerCollision {
  private scene: THREE.Scene
  private camera: THREE.Camera
  private raycaster: THREE.Raycaster
  private options: Required<Omit<XRPlayerCollisionOptions, 'excludeObjects'>> & {
    excludeObjects?: THREE.Object3D[]
  }
  private excludeSet: Set<THREE.Object3D> = new Set()
  private lastSceneAnalysisTime: number = 0
  private cachedFragmentsModels: FragmentsModel[] | null = null
  private domElement: HTMLElement | null = null

  constructor(scene: THREE.Scene, camera: THREE.Camera, options: XRPlayerCollisionOptions = {}) {
    this.scene = scene
    this.camera = camera
    this.raycaster = new THREE.Raycaster()
    
    this.options = {
      collisionRadius: options.collisionRadius ?? 0.2,
      raycastDirections: options.raycastDirections ?? 8,
      maxRaycastDistance: options.maxRaycastDistance ?? 2.0,
      excludeObjects: options.excludeObjects,
      checkAllDirections: options.checkAllDirections ?? true,
    }
    
    if (this.options.excludeObjects) {
      this.options.excludeObjects.forEach(obj => this.excludeSet.add(obj))
    }
    
    // Try to find DOM element from camera (if it's a PerspectiveCamera from R3F)
    if (camera instanceof THREE.PerspectiveCamera) {
      // Try to get DOM element from renderer if available
      const renderer = (camera as any).renderer
      if (renderer && renderer.domElement) {
        this.domElement = renderer.domElement
      }
    }
  }
  
  /**
   * Set the DOM element for fragments raycasting
   */
  public setDomElement(dom: HTMLElement) {
    this.domElement = dom
  }
  
  /**
   * Find fragments models in the scene (similar to XRController)
   */
  private findFragmentsModels(): FragmentsModel[] {
    // Use cached models if available and scene hasn't changed significantly
    if (this.cachedFragmentsModels !== null) {
      return this.cachedFragmentsModels
    }
    
    const fragmentsModels: FragmentsModel[] = []
    const foundModels = new Set<FragmentsModel>()
    
    this.scene.traverse((child) => {
      // Method 1: Check userData for fragmentsModel reference
      const userData = child.userData
      if (userData && typeof userData.fragmentsModel === 'object') {
        const model = userData.fragmentsModel as FragmentsModel
        if (model && typeof model.raycast === 'function' && !foundModels.has(model)) {
          fragmentsModels.push(model)
          foundModels.add(model)
        }
      }
      
      // Method 2: Check if the object itself is a fragments model
      if (typeof (child as any).raycast === 'function' && (child as any).object) {
        const model = child as any as FragmentsModel
        if (!foundModels.has(model)) {
          fragmentsModels.push(model)
          foundModels.add(model)
        }
      }
      
      // Method 3: Check parent chain for fragments models
      let parent = child.parent
      while (parent) {
        if (parent.userData?.fragmentsModel) {
          const model = parent.userData.fragmentsModel as FragmentsModel
          if (model && typeof model.raycast === 'function' && !foundModels.has(model)) {
            fragmentsModels.push(model)
            foundModels.add(model)
          }
        }
        parent = parent.parent
      }
    })
    
    // Cache the results
    this.cachedFragmentsModels = fragmentsModels
    
    return fragmentsModels
  }
  
  /**
   * Perform raycast using fragments API (similar to XRController)
   */
  private async raycastFragments(
    fragmentsModels: FragmentsModel[],
    position: THREE.Vector3,
    direction: THREE.Vector3
  ): Promise<THREE.Intersection[]> {
    if (!this.domElement || !this.camera) {
      return []
    }
    
    const intersections: THREE.Intersection[] = []
    
    // Create a temporary perspective camera at position
    const tempCamera = new THREE.PerspectiveCamera(
      this.camera instanceof THREE.PerspectiveCamera ? this.camera.fov : 75,
      this.domElement.clientWidth / this.domElement.clientHeight,
      0.1,
      1000
    )
    tempCamera.position.copy(position)
    
    // Calculate look-at point from direction
    const lookAtPoint = position.clone().add(direction.multiplyScalar(10))
    tempCamera.lookAt(lookAtPoint)
    tempCamera.updateMatrixWorld()
    
    // Center of screen (direction points straight ahead)
    const mouse = new THREE.Vector2(0, 0)
    
    // Try raycasting with each fragments model
    for (const model of fragmentsModels) {
      try {
        const result = await model.raycast({
          camera: tempCamera,
          mouse: mouse,
          dom: this.domElement
        })
        
        if (result) {
          const distance = position.distanceTo(result.point)
          
          const intersection: THREE.Intersection = {
            distance: distance,
            distanceToRay: distance,
            point: result.point.clone(),
            index: result.localId,
            face: null,
            faceIndex: undefined,
            object: result.object,
            uv: undefined,
            normal: result.normal?.clone() || new THREE.Vector3(0, 1, 0),
          }
          
          intersections.push(intersection)
        }
      } catch (error) {
        // Continue to next model if raycast fails
        continue
      }
    }
    
    // Sort by distance (closest first)
    intersections.sort((a, b) => a.distance - b.distance)
    
    return intersections
  }

  /**
   * Check if an object has valid raycastable geometry
   */
  private hasValidGeometry(object: THREE.Object3D): boolean {
    try {
      // Check for Mesh, InstancedMesh, LineSegments, Line, or Points
      if (object instanceof THREE.Mesh || 
          object instanceof THREE.InstancedMesh ||
          object instanceof THREE.LineSegments ||
          object instanceof THREE.Line ||
          object instanceof THREE.Points) {
        const geometry = (object as any).geometry
        
        // Must have geometry
        if (!geometry) {
          return false
        }
        
        // Must have attributes
        if (!geometry.attributes) {
          return false
        }
        
        // Must have position attribute
        const positionAttr = geometry.attributes.position
        if (!positionAttr) {
          return false
        }
        
        // Check if it's a valid BufferAttribute (regular or interleaved)
        // Also check for any buffer-like structure that fragments might use
        if (positionAttr instanceof THREE.BufferAttribute || 
            positionAttr instanceof THREE.InterleavedBufferAttribute) {
          // Must have valid count
          if (positionAttr.count <= 0) {
            return false
          }
          
          // For BufferAttribute, if count > 0, accept it even if array is not directly accessible
          // Three.js raycasting can handle BufferAttributes even if array is not directly available
          // (it might be in a buffer or managed differently by fragments library)
          if (positionAttr instanceof THREE.BufferAttribute && positionAttr.count > 0) {
            // For InstancedMesh, also check instance count
            if (object instanceof THREE.InstancedMesh) {
              if (object.count <= 0) {
                return false
              }
            }
            // Removed excessive logging - only log once per mesh
            return true
          }
          
          // For InterleavedBufferAttribute, check if array exists
          if (positionAttr instanceof THREE.InterleavedBufferAttribute) {
            if (!positionAttr.array || positionAttr.array.length === 0) {
              return false
            }
          }
          
          // For InstancedMesh, also check instance count
          if (object instanceof THREE.InstancedMesh) {
            if (object.count <= 0) {
              return false
            }
          }
          
          return true
        }
        
        // Fallback: check if it has buffer-like properties (for fragments compatibility)
        if (positionAttr && typeof positionAttr.count === 'number' && positionAttr.count > 0) {
          // Check if it has an array or buffer property
          if (positionAttr.array || positionAttr.data || positionAttr.buffer) {
            // For InstancedMesh, also check instance count
            if (object instanceof THREE.InstancedMesh) {
              if (object.count <= 0) {
                return false
              }
            }
            return true
          }
        }
        
        // Very lenient fallback: if it's a Mesh with geometry that has attributes, include it
        // This catches fragments models that might use custom attribute structures
        if (object instanceof THREE.Mesh && geometry && geometry.attributes && positionAttr) {
          // If it has a position attribute with any count > 0, include it
          // Fragments might use custom attribute structures that don't match standard BufferAttribute
          // Accept it if count is a number > 0, regardless of whether it has array/data/buffer
          if (typeof positionAttr.count === 'number' && positionAttr.count > 0) {
            return true
          }
        }
        
        // Even more lenient: if geometry has attributes, try to include it
        // Some fragments models might have non-standard position attributes
        if (object instanceof THREE.Mesh && geometry && geometry.attributes) {
          const attrKeys = Object.keys(geometry.attributes)
          if (attrKeys.length > 0) {
            // Check if any attribute has a count > 0 (might be position under different name)
            for (const key of attrKeys) {
              const attr = geometry.attributes[key]
              if (attr && typeof attr.count === 'number' && attr.count > 0) {
                return true
              }
            }
          }
        }
      }
      
      return false
    } catch (e) {
      // If any error occurs, assume invalid geometry
      return false
    }
  }

  /**
   * Check if object should be excluded from collision detection
   */
  private shouldExcludeObject(object: THREE.Object3D): boolean {
    // Skip explicitly excluded objects
    if (this.excludeSet.has(object)) {
      return true
    }
    
    // Skip XR controller rays (they're visual aids, not collision geometry)
    if (object.name === 'XRControllerRay' || 
        object.name?.includes('ControllerRay') ||
        object.userData?.isControllerRay) {
      return true
    }
    
    // Skip teleportation arc and its children
    let parent = object.parent
    while (parent) {
      if (parent.name === 'XRTeleportationArc' || 
          parent.name?.includes('TeleportArc') ||
          parent.userData?.isTeleportArc) {
        return true
      }
      parent = parent.parent
    }
    
    // Also check object's own name
    if (object.name?.includes('TeleportArc') || 
        object.userData?.isTeleportArc) {
      return true
    }
    
    // Skip ground/floor meshes - players walk ON them, not collide with them
    // Ground meshes typically have names like 'ground', 'floor', 'plane', etc.
    const name = object.name?.toLowerCase() || ''
    if (name.includes('ground') || 
        name.includes('floor') || 
        name.includes('plane') ||
        object.userData?.isGround ||
        object.userData?.isFloor) {
      return true
    }
    
    return false
  }

  /**
   * Get valid objects for raycasting (exclude invalid geometry and excluded objects)
   */
  private getRaycastableObjects(): THREE.Object3D[] {
    const validObjects: THREE.Object3D[] = []
    let totalTraversed = 0
    let excludedCount = 0
    const invalidGeometryObjects: Array<{name: string, type: string, reason: string}> = []
    const excludedObjects: Array<{name: string, type: string, reason: string}> = []
    
    const traverse = (object: THREE.Object3D, depth: number = 0) => {
      totalTraversed++
      
      // Skip excluded objects
      if (this.shouldExcludeObject(object)) {
        excludedCount++
        const reason = object.name === 'XRControllerRay' ? 'controller ray' :
                      object.name?.includes('TeleportArc') || object.parent?.name === 'XRTeleportationArc' ? 'teleportation arc' :
                      'explicitly excluded'
        if (excludedObjects.length < 5) {
          excludedObjects.push({
            name: object.name || 'unnamed',
            type: object.constructor.name,
            reason
          })
        }
        // Still traverse children in case they contain valid geometry
        if (object.children.length > 0) {
          object.children.forEach(child => traverse(child, depth + 1))
        }
        return
      }
      
      // Check if object has valid raycastable geometry
      if (this.hasValidGeometry(object)) {
        validObjects.push(object)
      } else {
        // Only count as invalid if it's a potential geometry type
        if (object instanceof THREE.Mesh || 
            object instanceof THREE.InstancedMesh ||
            object instanceof THREE.LineSegments ||
            object instanceof THREE.Line ||
            object instanceof THREE.Points) {
          const geometry = (object as any).geometry
          let reason = 'unknown'
          if (!geometry) {
            reason = 'no geometry'
          } else if (!geometry.attributes) {
            reason = 'no attributes'
          } else if (!geometry.attributes.position) {
            reason = 'no position attribute'
          } else {
            const posAttr = geometry.attributes.position
            const posAttrType = posAttr?.constructor?.name || 'unknown'
            const posAttrCount = posAttr?.count
            const hasArray = !!posAttr?.array
            const hasData = !!posAttr?.data
            const hasBuffer = !!posAttr?.buffer
            const isBufferAttr = posAttr instanceof THREE.BufferAttribute
            const isInterleaved = posAttr instanceof THREE.InterleavedBufferAttribute
            
            if (posAttr.count <= 0) {
              reason = `invalid count: ${posAttr.count} (type: ${posAttrType})`
            } else if (!posAttr.array && !posAttr.data && !posAttr.buffer) {
              reason = `no array/data/buffer (type: ${posAttrType}, count: ${posAttrCount}, isBufferAttr: ${isBufferAttr}, isInterleaved: ${isInterleaved})`
            } else {
              reason = `validation failed (type: ${posAttrType}, count: ${posAttrCount}, hasArray: ${hasArray}, hasData: ${hasData}, hasBuffer: ${hasBuffer}, isBufferAttr: ${isBufferAttr}, isInterleaved: ${isInterleaved})`
            }
          }
          
          if (invalidGeometryObjects.length < 5) {
            invalidGeometryObjects.push({
              name: object.name || 'unnamed',
              type: object.constructor.name,
              reason
            })
          }
        }
      }
      
      // Always traverse children to find nested meshes (including Groups, etc.)
      // This is important for fragments/IFC models which use Groups to organize meshes
      if (object.children.length > 0) {
        object.children.forEach(child => traverse(child, depth + 1))
      }
    }
    
    // Traverse all scene children (including IFC models, groups, etc.)
    this.scene.children.forEach(child => traverse(child, 0))
    
    // Debug logging - log only occasionally to avoid spam
    const now = Date.now()
    if (!this.lastSceneAnalysisTime || now - this.lastSceneAnalysisTime > 10000) { // Log every 10 seconds max
      this.lastSceneAnalysisTime = now
      
      const sceneStructure: string[] = []
      const allMeshes: Array<{name: string, type: string, parent: string, hasGeometry: boolean, attrCount: number, positionAttr: boolean}> = []
      
      this.scene.children.forEach((child) => {
        const childCount = child.children.length
        const childTypes = new Set<string>()
        let meshCount = 0
        child.traverse((c) => {
          childTypes.add(c.constructor.name)
          if (c instanceof THREE.Mesh || c instanceof THREE.InstancedMesh) {
            meshCount++
            const geom = (c as any).geometry
            const attrCount = geom?.attributes ? Object.keys(geom.attributes).length : 0
            const hasPosition = !!(geom?.attributes?.position)
            if (allMeshes.length < 30) {
              allMeshes.push({
                name: c.name || 'unnamed',
                type: c.constructor.name,
                parent: c.parent?.name || c.parent?.type || 'no parent',
                hasGeometry: !!geom,
                attrCount,
                positionAttr: hasPosition
              })
            }
          }
          if (childTypes.size >= 5) return // Limit to 5 types
        })
        sceneStructure.push(`${child.name || child.type || 'unnamed'} (${child.constructor.name}, ${childCount} children, ${meshCount} meshes, types: ${Array.from(childTypes).slice(0, 3).join(', ')})`)
      })
      
      console.log('[XRPlayerCollision] ===== SCENE ANALYSIS =====')
      console.log('Scene children:', this.scene.children.length)
      console.log('Total objects traversed:', totalTraversed)
      console.log('Valid objects found:', validObjects.length)
      console.log('Excluded objects:', excludedCount)
      console.log('Invalid geometry objects:', invalidGeometryObjects.length)
      
      if (excludedObjects.length > 0) {
        console.log('Excluded samples:', excludedObjects)
      }
      
      if (invalidGeometryObjects.length > 0) {
        console.log('Invalid geometry samples:', invalidGeometryObjects)
        // Log detailed info about the first invalid mesh
        const firstInvalid = invalidGeometryObjects[0]
        console.log('First invalid mesh details:', {
          name: firstInvalid.name,
          type: firstInvalid.type,
          reason: firstInvalid.reason
        })
      }
      
      console.log('Scene structure:')
      sceneStructure.forEach((struct, idx) => {
        console.log(`  ${idx + 1}. ${struct}`)
      })
      
      console.log('All meshes found in scene:', allMeshes.length)
      if (allMeshes.length > 0) {
        allMeshes.forEach((mesh, idx) => {
          // Get the actual mesh object to inspect its geometry
          let meshObj: THREE.Mesh | null = null
          this.scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh && !meshObj) {
              if (idx === 0 && obj.parent?.name === 'ifc-1767563546078') {
                meshObj = obj
              } else if (idx === 1 && obj.parent?.name === 'XRTeleportationArc') {
                meshObj = obj
              }
            }
          })
          
          const geom = meshObj ? (meshObj as any).geometry : null
          const posAttr = geom?.attributes?.position
          const posAttrDetails = posAttr ? {
            type: posAttr.constructor.name,
            count: posAttr.count,
            hasArray: !!posAttr.array,
            hasData: !!posAttr.data,
            hasBuffer: !!posAttr.buffer,
            arrayLength: posAttr.array?.length,
            isBufferAttribute: posAttr instanceof THREE.BufferAttribute,
            isInterleaved: posAttr instanceof THREE.InterleavedBufferAttribute
          } : null
          
          console.log(`  Mesh ${idx + 1}:`, {
            name: mesh.name,
            type: mesh.type,
            parent: mesh.parent,
            hasGeometry: mesh.hasGeometry,
            attributeCount: mesh.attrCount,
            hasPositionAttr: mesh.positionAttr,
            positionAttrDetails: posAttrDetails
          })
        })
      } else {
        console.log('  ⚠️ NO MESHES FOUND IN SCENE!')
      }
      
      if (validObjects.length > 0) {
        console.log('Valid raycastable objects:')
        validObjects.forEach((obj, idx) => {
          console.log(`  ${idx + 1}. ${obj.name || 'unnamed'} (${obj.constructor.name})`)
        })
      } else {
        console.log('  ⚠️ NO VALID RAYCASTABLE OBJECTS FOUND!')
      }
      
      console.log('[XRPlayerCollision] ===== END ANALYSIS =====')
    }
    
    return validObjects
  }

  /**
   * Check if movement in a given direction would cause collision (synchronous)
   * Uses standard Three.js raycasting which works on fragments meshes
   */
  public checkCollisionSync(movementDirection: THREE.Vector3, cameraPosition: THREE.Vector3): CollisionCheckResult {
    const raycastableObjects = this.getRaycastableObjects()
    
    if (raycastableObjects.length === 0) {
      return { hasCollision: false, distance: Infinity }
    }
    
    // Debug: Log that collision check is running (very rarely to avoid spam)
    const shouldLogCheck = Math.random() < 0.001 // 0.1% chance
    if (shouldLogCheck) {
      console.log('[XRPlayerCollision] 🔍 Collision check running:', {
        direction: movementDirection.toArray().map(v => v.toFixed(2)).join(', '),
        position: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
        objectsToCheck: raycastableObjects.length
      })
    }

    // Normalize movement direction (handle zero vector case)
    const normalizedDirection = movementDirection.length() > 0.001 
      ? movementDirection.clone().normalize()
      : new THREE.Vector3(0, 0, -1) // Default forward direction
    
    // Use all raycastable objects - don't filter too strictly
    // Fragments meshes might have custom attribute structures that still work with Three.js raycasting
    const safeRaycastableObjects = raycastableObjects.filter(obj => {
      // Only exclude if we're certain it won't work
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const positionAttr = obj.geometry.attributes.position
        if (!positionAttr || positionAttr.count <= 0) {
          return false
        }
        // For fragments meshes, even if array isn't directly accessible,
        // Three.js raycasting might still work, so be lenient
        return true
      }
      return true
    })
    
    if (safeRaycastableObjects.length === 0) {
      return { hasCollision: false, distance: Infinity }
    }
    
    // Ensure all meshes are visible and raycastable, and update their world matrices
    safeRaycastableObjects.forEach(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.visible = true
        // Update world matrix to ensure raycasting works correctly
        obj.updateMatrixWorld(true)
        
        // Compute bounding box/sphere if not already computed (needed for fallback collision detection)
        if (obj.geometry) {
          if (!obj.geometry.boundingBox) {
            try {
              obj.geometry.computeBoundingBox()
            } catch (e) {
              // Silently fail if bounding box can't be computed
            }
          }
          if (!obj.geometry.boundingSphere) {
            try {
              obj.geometry.computeBoundingSphere()
            } catch (e) {
              // Silently fail if bounding sphere can't be computed
            }
          }
        }
        
        // Also compute bounding box for parent groups (fragments models are often in groups)
        // This helps with collision detection when individual mesh bounding boxes aren't accurate
        let parent = obj.parent
        while (parent && parent !== this.scene) {
          if (parent instanceof THREE.Group || parent instanceof THREE.Object3D) {
            // Only compute once per parent to avoid redundant calculations
            if (!parent.userData.computedBoundingBox) {
              parent.updateMatrixWorld(true)
              // Compute bounding box for the group by combining all child bounding boxes
              let minX = Infinity, minY = Infinity, minZ = Infinity
              let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
              let hasChildren = false
              
              parent.traverse((child) => {
                if (child instanceof THREE.Mesh && child.geometry) {
                  child.updateMatrixWorld(true)
                  if (child.geometry.boundingBox) {
                    const childBox = child.geometry.boundingBox.clone()
                    childBox.applyMatrix4(child.matrixWorld)
                    
                    // Expand group bounds by child box corners
                    minX = Math.min(minX, childBox.min.x, childBox.max.x)
                    minY = Math.min(minY, childBox.min.y, childBox.max.y)
                    minZ = Math.min(minZ, childBox.min.z, childBox.max.z)
                    maxX = Math.max(maxX, childBox.min.x, childBox.max.x)
                    maxY = Math.max(maxY, childBox.min.y, childBox.max.y)
                    maxZ = Math.max(maxZ, childBox.min.z, childBox.max.z)
                    hasChildren = true
                  }
                }
              })
              
              if (hasChildren) {
                // Create bounding box from computed min/max
                const groupBox = new THREE.Box3(
                  new THREE.Vector3(minX, minY, minZ),
                  new THREE.Vector3(maxX, maxY, maxZ)
                )
                // Store computed bounding box in userData for later use
                parent.userData.computedBoundingBox = groupBox
              }
            }
          }
          parent = parent.parent
        }
        
        // Ensure material is not transparent (transparent materials might not raycast properly)
        if (obj.material) {
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
          materials.forEach(mat => {
            if (mat.transparent && mat.opacity < 0.1) {
              // Make slightly visible for raycasting
              mat.opacity = Math.max(mat.opacity, 0.1)
            }
          })
        }
      }
    })
    
    // Check collisions in multiple directions, not just movement direction
    // This prevents the player from getting too close to walls from any angle
    const directionsToCheck: THREE.Vector3[] = []
    
    // Always check movement direction
    if (normalizedDirection.length() > 0.001) {
      directionsToCheck.push(normalizedDirection.clone())
    }
    
    // Also check surrounding directions if enabled
    if (this.options.checkAllDirections) {
      const surroundingDirs = this.getRaycastDirections()
      // Add surrounding directions that are close to movement direction
      surroundingDirs.forEach(dir => {
        // Only add if it's not too similar to movement direction
        if (normalizedDirection.length() < 0.001 || dir.dot(normalizedDirection) < 0.9) {
          directionsToCheck.push(dir)
        }
      })
    }
    
    // Check all directions and find the closest intersection
    // IMPORTANT: Track collisions per direction to only block movement towards collisions
    let closestDistance = Infinity
    let collisionInMovementDirection: THREE.Intersection | null = null
    let collisionInMovementDistance = Infinity
    
    // Also check if player is already inside geometry by casting rays in all directions from current position
    const checkDirections = directionsToCheck.length > 0 ? directionsToCheck : this.getRaycastDirections()
    
    // Debug: Log raycast attempt (occasionally)
    const shouldDebug = Math.random() < 0.1 // 10% chance
    
    for (const dir of checkDirections) {
      this.raycaster.set(cameraPosition, dir)
      this.raycaster.near = 0 // Start from exact position to detect if already inside
      this.raycaster.far = this.options.maxRaycastDistance
      
      try {
        let intersections: THREE.Intersection[] = []
        
        // Method 1: Try raycasting the entire scene recursively (most reliable for fragments)
        // This catches all nested meshes including fragments meshes
        try {
          const sceneIntersections = this.raycaster.intersectObjects([this.scene], true)
          intersections.push(...sceneIntersections)
          
          if (shouldDebug && sceneIntersections.length > 0) {
            console.log('[XRPlayerCollision] Scene raycast found:', sceneIntersections.length, 'intersections')
          }
        } catch (e) {
          if (shouldDebug) {
            console.warn('[XRPlayerCollision] Scene raycast failed:', e)
          }
        }
        
        // Method 2: Also try individual meshes (backup method)
        for (const obj of safeRaycastableObjects) {
          try {
            // Try recursive to catch nested geometry
            const objIntersections = this.raycaster.intersectObject(obj, true)
            intersections.push(...objIntersections)
          } catch (e) {
            // Skip this object if raycasting fails
            continue
          }
        }
        
        // Filter out intersections with excluded objects
        intersections = intersections.filter(intersection => {
          // Check if the intersected object or any of its parents should be excluded
          let obj: THREE.Object3D | null = intersection.object
          while (obj) {
            if (this.shouldExcludeObject(obj)) {
              return false
            }
            obj = obj.parent
          }
          return true
        })
        
        // Sort by distance
        intersections.sort((a, b) => a.distance - b.distance)
        
        if (intersections.length > 0) {
          const intersection = intersections[0]
          // If distance is very small (< 0.05), player might be inside geometry
          // Treat this as a collision
          const effectiveDistance = intersection.distance < 0.05 ? 0 : intersection.distance
          
          if (shouldDebug) {
            console.log('[XRPlayerCollision] Found intersection:', {
              distance: intersection.distance.toFixed(3),
              object: intersection.object.name || intersection.object.type || 'unnamed',
              point: intersection.point.toArray().map(v => v.toFixed(2)).join(', ')
            })
          }
          
          // Track closest intersection overall (for awareness)
          if (effectiveDistance < closestDistance) {
            closestDistance = effectiveDistance
          }
          
          // IMPORTANT: Track collision specifically in the movement direction
          // Only block movement if collision is in the direction we want to move
          if (normalizedDirection.length() > 0.001) {
            const dirDot = dir.dot(normalizedDirection)
            // If this direction is similar to movement direction (dot product > 0.5)
            // or if it's the exact movement direction, track it separately
            if (dirDot > 0.5 || (dirDot > 0.99 && effectiveDistance < collisionInMovementDistance)) {
              if (effectiveDistance < collisionInMovementDistance) {
                collisionInMovementDistance = effectiveDistance
                collisionInMovementDirection = intersection
              }
            }
          }
        }
      } catch (error) {
        if (shouldDebug) {
          console.warn('[XRPlayerCollision] Raycast error:', error)
        }
        // Continue to next direction if this one fails
        continue
      }
    }
    
    // Fallback: If no raycast intersections found, try bounding box/sphere checks
    // This helps catch cases where raycasting doesn't work but geometry is nearby
    // ALWAYS check bounding boxes/spheres as they're more reliable for fragments meshes
    if (safeRaycastableObjects.length > 0) {
      const boundingBox = new THREE.Box3()
      const boundingSphere = new THREE.Sphere()
      const playerSphere = new THREE.Sphere(cameraPosition, this.options.collisionRadius)
      let closestBoundingDistance = Infinity
      let closestBoundingObject: THREE.Object3D | null = null
      
      // Check both individual meshes and their parent groups
      const objectsToCheck: Array<{obj: THREE.Object3D, box?: THREE.Box3, sphere?: THREE.Sphere}> = []
      
      // Add individual meshes (but exclude ground/floor meshes)
      for (const obj of safeRaycastableObjects) {
        if (obj instanceof THREE.Mesh && obj.geometry && !this.shouldExcludeObject(obj)) {
          objectsToCheck.push({ obj })
        }
      }
      
      // Add parent groups with computed bounding boxes
      const checkedGroups = new Set<THREE.Object3D>()
      for (const obj of safeRaycastableObjects) {
        let parent = obj.parent
        while (parent && parent !== this.scene) {
          if ((parent instanceof THREE.Group || parent instanceof THREE.Object3D) && !checkedGroups.has(parent)) {
            checkedGroups.add(parent)
            if (parent.userData.computedBoundingBox) {
              objectsToCheck.push({ obj: parent, box: parent.userData.computedBoundingBox })
            }
          }
          parent = parent.parent
        }
      }
      
      for (const { obj, box: precomputedBox } of objectsToCheck) {
        try {
          // Skip ground/floor objects - players walk on them, not collide with them
          if (this.shouldExcludeObject(obj)) {
            continue
          }
          
          // Update world matrix
          obj.updateMatrixWorld(true)
          
          // Use precomputed box if available, otherwise compute from mesh geometry
          if (precomputedBox) {
            boundingBox.copy(precomputedBox)
          } else if (obj instanceof THREE.Mesh && obj.geometry?.boundingBox) {
            boundingBox.copy(obj.geometry.boundingBox)
            boundingBox.applyMatrix4(obj.matrixWorld)
          } else {
            continue
          }
          
          // Check if player is inside bounding box, but only consider it a collision if:
          // 1. It's not a ground-like object (player is above it), OR
          // 2. Player is actually intersecting the geometry (not just the bounding box)
          const boxMin = boundingBox.min
          const boxMax = boundingBox.max
          const isInsideBox = cameraPosition.x >= boxMin.x && cameraPosition.x <= boxMax.x &&
                             cameraPosition.y >= boxMin.y && cameraPosition.y <= boxMax.y &&
                             cameraPosition.z >= boxMin.z && cameraPosition.z <= boxMax.z
          
          if (isInsideBox) {
            // Check if this is a ground-like object (flat, horizontal surface)
            const boxHeight = boxMax.y - boxMin.y
            const boxWidth = Math.max(boxMax.x - boxMin.x, boxMax.z - boxMin.z)
            const isGroundLike = boxHeight < boxWidth * 0.1 && cameraPosition.y > boxMax.y * 0.9
            
            // Only treat as collision if it's NOT ground-like, or if player is actually below the top surface
            if (!isGroundLike || cameraPosition.y < boxMax.y - 0.1) {
              // Player is inside bounding box - check if movement direction would take them further in
              // Calculate direction to closest exit point
              const boxCenter = new THREE.Vector3(
                (boxMin.x + boxMax.x) / 2,
                (boxMin.y + boxMax.y) / 2,
                (boxMin.z + boxMax.z) / 2
              )
              const exitDirection = cameraPosition.clone().sub(boxCenter).normalize()
              
              // Only block if moving further into the box (towards center) or perpendicular
              // Allow movement away from center (backwards/escape)
              const movementDotExit = normalizedDirection.dot(exitDirection)
              
              // If moving away from center (negative dot product), allow movement
              // Only block if moving towards center or perpendicular (dot product >= -0.3)
              if (movementDotExit >= -0.3) {
                console.log('[XRPlayerCollision] ⚠️ COLLISION DETECTED (INSIDE BOUNDING BOX) - Movement blocked:', {
                  object: obj.name || obj.type || 'unnamed',
                  cameraPosition: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
                  movementDirection: normalizedDirection.toArray().map(v => v.toFixed(2)).join(', '),
                  exitDirection: exitDirection.toArray().map(v => v.toFixed(2)).join(', '),
                  dotProduct: movementDotExit.toFixed(2)
                })
                return {
                  hasCollision: true,
                  distance: 0,
                  blockedDirection: normalizedDirection.clone(),
                }
              }
              // If moving away from center, allow movement (player can escape)
            }
            // If it's ground-like and player is above it, skip collision (player walks on it)
          }
          
          // Check if player sphere intersects bounding box
          if (playerSphere.intersectsBox(boundingBox)) {
            // Check if this is a ground-like object
            const boxMin = boundingBox.min
            const boxMax = boundingBox.max
            const boxHeight = boxMax.y - boxMin.y
            const boxWidth = Math.max(boxMax.x - boxMin.x, boxMax.z - boxMin.z)
            const isGroundLike = boxHeight < boxWidth * 0.1
            
            // For ground-like objects, only check horizontal distance (ignore vertical)
            // This prevents false collisions when player is walking on the ground
            if (isGroundLike && cameraPosition.y > boxMax.y) {
              // Player is above ground - only check horizontal distance
              const horizontalDistance = Math.sqrt(
                Math.pow(cameraPosition.x - (boxMin.x + boxMax.x) / 2, 2) +
                Math.pow(cameraPosition.z - (boxMin.z + boxMax.z) / 2, 2)
              )
              const boxRadius = Math.max(boxMax.x - boxMin.x, boxMax.z - boxMin.z) / 2
              
              // Only consider collision if player is very close horizontally AND below the top surface
              if (horizontalDistance < boxRadius + this.options.collisionRadius && cameraPosition.y < boxMax.y + 0.5) {
                const distanceToBox = Math.max(0, horizontalDistance - boxRadius)
                if (distanceToBox < closestBoundingDistance) {
                  closestBoundingDistance = distanceToBox
                  closestBoundingObject = obj
                }
              }
            } else {
              // For walls/vertical objects, check full 3D distance
              const closestPoint = new THREE.Vector3(
                Math.max(boxMin.x, Math.min(cameraPosition.x, boxMax.x)),
                Math.max(boxMin.y, Math.min(cameraPosition.y, boxMax.y)),
                Math.max(boxMin.z, Math.min(cameraPosition.z, boxMax.z))
              )
              const distanceToBox = cameraPosition.distanceTo(closestPoint)
              
              // Only track this collision if movement is towards the box
              // Calculate direction from player to closest point on box
              const directionToBox = closestPoint.clone().sub(cameraPosition).normalize()
              const movementDotBox = normalizedDirection.dot(directionToBox)
              
              // Only consider it a collision if moving towards the box (dot product > 0)
              // This allows movement away from the box
              if (movementDotBox > 0 && distanceToBox < closestBoundingDistance) {
                closestBoundingDistance = distanceToBox
                closestBoundingObject = obj
              }
            }
          }
          
          // Try bounding sphere as fallback (but only for vertical collisions, not horizontal)
          // Bounding spheres can be too large and include the player when they shouldn't
          // Only use bounding sphere if bounding box check didn't find anything
          // Also skip if this object should be excluded (like ground)
          if (obj instanceof THREE.Mesh && obj.geometry?.boundingSphere && !closestBoundingObject && !this.shouldExcludeObject(obj)) {
            boundingSphere.copy(obj.geometry.boundingSphere)
            boundingSphere.applyMatrix4(obj.matrixWorld)
            
            // Check if player is inside bounding sphere
            const isInsideSphere = boundingSphere.containsPoint(cameraPosition)
            
            if (isInsideSphere) {
              // Check if this is a ground-like object (player is above the center)
              const isGroundLike = cameraPosition.y > boundingSphere.center.y
              
              if (!isGroundLike) {
                // Player is inside sphere - check if movement direction would take them further in
                // Calculate direction from sphere center to player (exit direction)
                const exitDirection = cameraPosition.clone().sub(boundingSphere.center).normalize()
                const movementDotExit = normalizedDirection.dot(exitDirection)
                
                // Only block if moving further into the sphere (towards center) or perpendicular
                // Allow movement away from center (backwards/escape)
                if (movementDotExit >= -0.3) {
                  // Only log occasionally to avoid spam
                  if (Math.random() < 0.01) {
                    console.log('[XRPlayerCollision] ⚠️ COLLISION DETECTED (INSIDE BOUNDING SPHERE) - Movement blocked:', {
                      object: obj.name || obj.type || 'unnamed',
                      cameraPosition: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
                      movementDirection: normalizedDirection.toArray().map(v => v.toFixed(2)).join(', '),
                      exitDirection: exitDirection.toArray().map(v => v.toFixed(2)).join(', '),
                      dotProduct: movementDotExit.toFixed(2)
                    })
                  }
                  return {
                    hasCollision: true,
                    distance: 0,
                    blockedDirection: normalizedDirection.clone(),
                  }
                }
                // If moving away from center, allow movement (player can escape)
              }
              // If it's ground-like, skip collision (player walks on ground)
            } else {
              // Player is outside sphere - check distance
              // Only check horizontal distance (ignore vertical component for ground-like objects)
              const horizontalDistance = Math.sqrt(
                Math.pow(cameraPosition.x - boundingSphere.center.x, 2) +
                Math.pow(cameraPosition.z - boundingSphere.center.z, 2)
              )
              const verticalDistance = cameraPosition.y - boundingSphere.center.y
              
              // Only consider it a collision if:
              // 1. Horizontal distance is close AND
              // 2. Player is at or below the sphere center (not above it, which would be ground)
              const isGroundLike = verticalDistance > 0 && cameraPosition.y > boundingSphere.center.y
              
              if (!isGroundLike && horizontalDistance < boundingSphere.radius + this.options.collisionRadius) {
                // For walls/vertical objects, check full 3D distance
                const distanceToSphere = Math.max(0, cameraPosition.distanceTo(boundingSphere.center) - boundingSphere.radius)
                
                // Only track this collision if movement is towards the sphere
                const directionToSphere = boundingSphere.center.clone().sub(cameraPosition).normalize()
                const movementDotSphere = normalizedDirection.dot(directionToSphere)
                
                // Only consider it a collision if moving towards the sphere (dot product > 0)
                // This allows movement away from the sphere
                if (movementDotSphere > 0 && distanceToSphere < this.options.collisionRadius && distanceToSphere < closestBoundingDistance) {
                  closestBoundingDistance = distanceToSphere
                  closestBoundingObject = obj
                }
              }
              // If it's ground-like, skip it (player walks on ground, doesn't collide with it)
            }
          }
        } catch (e) {
          // Skip if bounding box/sphere check fails
          continue
        }
      }
      
      // If we found a close bounding box/sphere collision, use it
      // Note: We already filtered to only collisions in movement direction above
      if (closestBoundingObject && closestBoundingDistance < this.options.collisionRadius) {
        // Only log occasionally to avoid spam
        if (Math.random() < 0.1) {
          console.log('[XRPlayerCollision] ⚠️ COLLISION DETECTED (BOUNDING CHECK) - Movement blocked:', {
            distance: closestBoundingDistance.toFixed(3),
            collisionRadius: this.options.collisionRadius.toFixed(3),
            movementDirection: normalizedDirection.toArray().map(v => v.toFixed(2)).join(', '),
            object: closestBoundingObject.name || closestBoundingObject.type || 'unnamed',
            method: 'boundingBox'
          })
        }
        return {
          hasCollision: true,
          distance: closestBoundingDistance,
          blockedDirection: normalizedDirection.clone(),
        }
      }
    }
    
    // IMPORTANT: Only block movement if collision is in the movement direction
    // This allows the player to move away from collisions (backwards, sideways, etc.)
    if (collisionInMovementDirection && (collisionInMovementDistance < this.options.collisionRadius || collisionInMovementDistance < 0.05)) {
      const isInside = collisionInMovementDistance < 0.05
      console.log(`[XRPlayerCollision] ⚠️ COLLISION DETECTED${isInside ? ' (INSIDE GEOMETRY)' : ''} - Movement blocked in direction:`, {
        distance: collisionInMovementDistance.toFixed(3),
        collisionRadius: this.options.collisionRadius.toFixed(3),
        isInside,
        movementDirection: normalizedDirection.toArray().map(v => v.toFixed(2)).join(', '),
        cameraPosition: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
        object: collisionInMovementDirection.object.name || collisionInMovementDirection.object.type || collisionInMovementDirection.object.uuid.substring(0, 8),
        intersectionPoint: collisionInMovementDirection.point.toArray().map(v => v.toFixed(2)).join(', ')
      })
      return {
        hasCollision: true,
        distance: collisionInMovementDistance,
        blockedDirection: normalizedDirection.clone(),
      }
    }
    
    // Return no collision - player can move freely (including backwards away from obstacles)
    return { hasCollision: false, distance: closestDistance < Infinity ? closestDistance : Infinity }
  }
  
  /**
   * Check if movement in a given direction would cause collision
   * Note: This method is async because it may use fragments raycasting
   */
  public async checkCollision(movementDirection: THREE.Vector3, cameraPosition: THREE.Vector3): Promise<CollisionCheckResult> {
    const raycastableObjects = this.getRaycastableObjects()
    
    // Camera is stored for setCamera method
    void this.camera
    
    // Log detected objects for debugging (only occasionally to avoid spam)
    if (raycastableObjects.length > 0 && Math.random() < 0.005) { // 0.5% chance to reduce spam
      const objectTypes = new Map<string, number>()
      const sampleObjects: string[] = []
      let meshCount = 0
      let instancedMeshCount = 0
      
      raycastableObjects.forEach((obj, idx) => {
        const type = obj.constructor.name
        objectTypes.set(type, (objectTypes.get(type) || 0) + 1)
        
        if (obj instanceof THREE.Mesh) meshCount++
        if (obj instanceof THREE.InstancedMesh) instancedMeshCount++
        
        // Collect sample object info
        if (idx < 15) {
          const name = obj.name || obj.type || 'unnamed'
          const geometry = (obj as any).geometry
          const vertexCount = geometry?.attributes?.position?.count || 0
          const parentName = obj.parent?.name || obj.parent?.type || 'no parent'
          sampleObjects.push(`${name} (${type}, verts: ${vertexCount}, parent: ${parentName})`)
        }
      })
      
      console.log('[XRPlayerCollision] Detected raycastable objects:', {
        total: raycastableObjects.length,
        meshes: meshCount,
        instancedMeshes: instancedMeshCount,
        types: Array.from(objectTypes.entries()).map(([type, count]) => `${type}: ${count}`).join(', '),
        samples: sampleObjects.slice(0, 10).join(' | ')
      })
    }
    
    if (raycastableObjects.length === 0) {
      return { hasCollision: false, distance: Infinity }
    }

    // Normalize movement direction
    const normalizedDirection = movementDirection.clone().normalize()
    
    // Check if we have fragments models - use fragments raycasting if available
    const fragmentsModels = this.findFragmentsModels()
    let intersections: THREE.Intersection[] = []
    
    // Filter out objects with invalid geometries that would cause errors during raycasting
    const safeRaycastableObjects = raycastableObjects.filter(obj => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const positionAttr = obj.geometry.attributes.position
        if (positionAttr && positionAttr.count > 0) {
          // Validate that the attribute has accessible data
          try {
            if (positionAttr instanceof THREE.BufferAttribute) {
              // Check that array exists and is a valid TypedArray or has a buffer
              if (!positionAttr.array) {
                return false
              }
              // Check if array is actually accessible by checking its type
              // TypedArrays have a buffer property, regular arrays don't
              const array = positionAttr.array
              const isTypedArray = array instanceof Float32Array || 
                    array instanceof Float64Array || 
                    array instanceof Int32Array || 
                    array instanceof Uint32Array ||
                    array instanceof Int16Array ||
                    array instanceof Uint16Array ||
                    array instanceof Int8Array ||
                    array instanceof Uint8Array ||
                    array instanceof Uint8ClampedArray
              
              if (!isTypedArray) {
                // If it's not a standard TypedArray, check if it has a buffer property
                // (which TypedArrays should have)
                const arrayWithBuffer = array as any
                if (!arrayWithBuffer.buffer || !(arrayWithBuffer.buffer instanceof ArrayBuffer)) {
                  return false
                }
              }
              // Additional check: ensure the array has enough elements for the count
              // BufferAttribute stores 3 values per vertex (x, y, z), so we need at least count * itemSize elements
              const minLength = positionAttr.count * positionAttr.itemSize
              if (array.length < minLength) {
                return false
              }
            } else if (positionAttr instanceof THREE.InterleavedBufferAttribute) {
              // Check that data exists and is valid
              if (!positionAttr.data || !positionAttr.data.array) {
                return false
              }
            } else {
              // For other types, check if we can safely access the data
              if (!positionAttr.array && !positionAttr.data && !positionAttr.buffer) {
                return false
              }
            }
            return true
          } catch (e) {
            // If we can't access the attribute data, exclude this object
            return false
          }
        }
      }
      return true
    })
    
    // Try fragments raycasting first if available
    if (fragmentsModels.length > 0 && this.domElement) {
      try {
        const fragmentsIntersections = await this.raycastFragments(fragmentsModels, cameraPosition, normalizedDirection)
        intersections = [...intersections, ...fragmentsIntersections]
      } catch (error) {
        console.warn('[XRPlayerCollision] Fragments raycast failed, falling back to standard raycast:', error)
      }
    }
    
    // Use standard Three.js raycasting for non-fragments objects
    if (safeRaycastableObjects.length > 0) {
      // Check collision in movement direction
      this.raycaster.set(cameraPosition, normalizedDirection)
      this.raycaster.far = this.options.maxRaycastDistance
      
      try {
        // Ensure meshes are visible and raycastable
        safeRaycastableObjects.forEach(obj => {
          if (obj instanceof THREE.Mesh) {
            obj.visible = true
            // Try to compute bounding box/sphere if not already computed
            if (obj.geometry && !obj.geometry.boundingBox) {
              try {
                obj.geometry.computeBoundingBox()
              } catch (e) {
                // Silently skip
              }
            }
            if (obj.geometry && !obj.geometry.boundingSphere) {
              try {
                obj.geometry.computeBoundingSphere()
              } catch (e) {
                // Silently skip
              }
            }
          }
        })
        
        // Use recursive=true to ensure we catch all nested objects
        const standardIntersections = this.raycaster.intersectObjects(safeRaycastableObjects, true)
        // Combine with fragments intersections
        intersections = [...intersections, ...standardIntersections]
        // Sort by distance (closest first)
        intersections.sort((a, b) => a.distance - b.distance)
      } catch (error) {
        // If raycasting fails, log the error for debugging
        console.warn('[XRPlayerCollision] Standard raycasting error:', error)
        // Continue with fragments intersections if available
      }
    }
    
    // Log ALL intersections found (not just collisions) - this helps debug headset raycast hits
    if (intersections.length > 0) {
      const closest = intersections[0]
      const distance = closest.distance
      
      // Always log when we hit geometry (for debugging headset raycast)
      console.log('[XRPlayerCollision] ✅ HEADSET RAYCAST HIT:', {
        distance: distance.toFixed(3),
        collisionRadius: this.options.collisionRadius.toFixed(3),
        isCollision: distance < this.options.collisionRadius,
        direction: normalizedDirection.toArray().map(v => v.toFixed(2)).join(', '),
        cameraPosition: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
        object: closest.object.name || closest.object.type || closest.object.uuid.substring(0, 8),
        objectType: closest.object.constructor.name,
        intersectionPoint: closest.point.toArray().map(v => v.toFixed(2)).join(', '),
        totalIntersections: intersections.length,
        objectsChecked: raycastableObjects.length
      })
      
      // Check if distance is less than collision radius (actual collision)
      if (distance < this.options.collisionRadius) {
        console.log('[XRPlayerCollision] ⚠️ COLLISION DETECTED - Movement blocked:', {
          distance: distance.toFixed(3),
          collisionRadius: this.options.collisionRadius.toFixed(3),
          blockedDirection: normalizedDirection.toArray().map(v => v.toFixed(3)).join(', '),
          cameraPosition: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
          object: closest.object.name || closest.object.type || closest.object.uuid.substring(0, 8),
          intersectionPoint: closest.point.toArray().map(v => v.toFixed(2)).join(', ')
        })
        return {
          hasCollision: true,
          distance,
          blockedDirection: normalizedDirection.clone(),
        }
      }
    }
    
    // If checking all directions, also check surrounding directions (for awareness only)
    // IMPORTANT: Only block movement if collision is in the movement direction
    // This allows movement away from collisions (backwards, sideways, etc.)
    if (this.options.checkAllDirections) {
      const directions = this.getRaycastDirections()
      
      for (const dir of directions) {
        // Skip if this is the movement direction (already checked)
        if (dir.dot(normalizedDirection) > 0.99) {
          continue
        }
        
        this.raycaster.set(cameraPosition, dir)
        this.raycaster.far = this.options.maxRaycastDistance
        
        let dirIntersections: THREE.Intersection[] = []
        try {
          // Use recursive=true to ensure we catch all nested objects
          dirIntersections = this.raycaster.intersectObjects(safeRaycastableObjects, true)
        } catch (error) {
          continue
        }
        
        if (dirIntersections.length > 0) {
          const distance = dirIntersections[0].distance
          
          // Log all intersections in surrounding directions too (for awareness)
          if (dirIntersections.length > 0) {
            console.log('[XRPlayerCollision] ✅ HEADSET RAYCAST HIT (surrounding direction):', {
              distance: distance.toFixed(3),
              collisionRadius: this.options.collisionRadius.toFixed(3),
              isCollision: distance < this.options.collisionRadius,
              direction: dir.toArray().map(v => v.toFixed(2)).join(', '),
              cameraPosition: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
              object: dirIntersections[0].object.name || dirIntersections[0].object.type || dirIntersections[0].object.uuid.substring(0, 8),
              intersectionPoint: dirIntersections[0].point.toArray().map(v => v.toFixed(2)).join(', ')
            })
          }
          
          // IMPORTANT: Only block if this direction is similar to movement direction
          // This prevents blocking movement away from collisions
          const dirDotMovement = dir.dot(normalizedDirection)
          if (distance < this.options.collisionRadius && dirDotMovement > 0.5) {
            // Only block if collision is in a direction similar to movement direction
            console.log('[XRPlayerCollision] ⚠️ COLLISION DETECTED in surrounding direction - Movement blocked:', {
              distance: distance.toFixed(3),
              collisionRadius: this.options.collisionRadius.toFixed(3),
              blockedDirection: dir.toArray().map(v => v.toFixed(3)).join(', '),
              movementDirection: normalizedDirection.toArray().map(v => v.toFixed(3)).join(', '),
              dotProduct: dirDotMovement.toFixed(2),
              cameraPosition: cameraPosition.toArray().map(v => v.toFixed(2)).join(', '),
              object: dirIntersections[0].object.name || dirIntersections[0].object.type || dirIntersections[0].object.uuid.substring(0, 8),
              intersectionPoint: dirIntersections[0].point.toArray().map(v => v.toFixed(2)).join(', ')
            })
            return {
              hasCollision: true,
              distance,
              blockedDirection: dir.clone(),
            }
          }
          // If collision is in a different direction (dot product <= 0.5), allow movement
          // This allows the player to move away from the collision
        }
      }
    }
    
    return { hasCollision: false, distance: Infinity }
  }

  /**
   * Get raycast directions based on configuration
   */
  private getRaycastDirections(): THREE.Vector3[] {
    const directions: THREE.Vector3[] = []
    const count = this.options.raycastDirections
    
    // Always include cardinal directions
    directions.push(new THREE.Vector3(1, 0, 0))   // Right
    directions.push(new THREE.Vector3(-1, 0, 0))   // Left
    directions.push(new THREE.Vector3(0, 0, 1))   // Forward
    directions.push(new THREE.Vector3(0, 0, -1))  // Backward
    
    // Add diagonal directions if more directions are requested
    if (count >= 8) {
      const sqrt2 = Math.sqrt(2) / 2
      directions.push(new THREE.Vector3(sqrt2, 0, sqrt2))    // Forward-right
      directions.push(new THREE.Vector3(-sqrt2, 0, sqrt2))    // Forward-left
      directions.push(new THREE.Vector3(sqrt2, 0, -sqrt2))  // Backward-right
      directions.push(new THREE.Vector3(-sqrt2, 0, -sqrt2))  // Backward-left
    }
    
    // Add more directions if requested (evenly spaced around circle)
    if (count > 8) {
      for (let i = 8; i < count; i++) {
        const angle = (i * 2 * Math.PI) / count
        directions.push(new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)))
      }
    }
    
    return directions
  }

  /**
   * Update excluded objects
   */
  public setExcludeObjects(objects: THREE.Object3D[]): void {
    this.excludeSet.clear()
    objects.forEach(obj => this.excludeSet.add(obj))
  }

  /**
   * Add object to exclusion list
   */
  public addExcludedObject(object: THREE.Object3D): void {
    this.excludeSet.add(object)
  }

  /**
   * Remove object from exclusion list
   */
  public removeExcludedObject(object: THREE.Object3D): void {
    this.excludeSet.delete(object)
  }

  /**
   * Update camera reference
   */
  public setCamera(camera: THREE.Camera): void {
    this.camera = camera
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    this.excludeSet.clear()
  }
}

