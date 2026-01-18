import * as THREE from 'three'

// Type definition for ThatOpen FragmentsModel (to avoid direct dependency)
interface FragmentsModel {
  raycast(params: {
    camera: THREE.Camera
    mouse: { x: number; y: number }
    dom: HTMLElement
  }): Promise<FragmentsRaycastResult | null>
  object: THREE.Object3D
}

interface FragmentsRaycastResult {
  localId: number
  itemId: number
  point: THREE.Vector3
  normal?: THREE.Vector3
  distance: number
  object: THREE.Object3D
  fragments: FragmentsModel
}

export interface XRControllerState {
  position: THREE.Vector3
  rotation: THREE.Quaternion
  targetRaySpace: XRSpace | null
  gripSpace: XRSpace | null
  gamepad: Gamepad | null
  buttons: Map<number, XRInputSourceButton>
  axes: Map<number, number>
  isSelecting: boolean
  isSqueezing: boolean
}

export interface XRControllerEvents {
  selectstart: () => void
  selectend: () => void
  select: () => void
  squeezestart: () => void
  squeezeend: () => void
  squeeze: () => void
  connected: () => void
  disconnected: () => void
}

export class XRController {
  private inputSource: XRInputSource
  private group: THREE.Group
  private raycaster: THREE.Raycaster
  private targetRay: THREE.Line | null = null
  private gripSpace: XRSpace | null = null
  private targetRaySpace: XRSpace | null = null
  private state: XRControllerState
  private eventListeners: Map<keyof XRControllerEvents, Set<() => void>> = new Map()

  // Visual representation
  private showRay: boolean = true
  private rayLength: number = 10
  private rayColor: THREE.Color = new THREE.Color(0x00ff00)
  private previousButtons: Map<number, XRInputSourceButton> = new Map()

  constructor(inputSource: XRInputSource, group: THREE.Group) {
    this.inputSource = inputSource
    this.group = group
    this.raycaster = new THREE.Raycaster()

    // Get spaces
    this.targetRaySpace = inputSource.targetRaySpace ?? null
    this.gripSpace = inputSource.gripSpace ?? null

    // Initialize state
    this.state = {
      position: new THREE.Vector3(),
      rotation: new THREE.Quaternion(),
      targetRaySpace: this.targetRaySpace,
      gripSpace: this.gripSpace,
      gamepad: inputSource.gamepad ?? null,
      buttons: new Map(),
      axes: new Map(),
      isSelecting: false,
      isSqueezing: false,
    }

    // Set up event listeners
    this.setupEventListeners()

    // Create visual representation
    this.createVisualRepresentation()
  }

  /**
   * Update controller state from XR frame
   */
  public update(frame: XRFrame, referenceSpace: XRReferenceSpace): void {
    if (!this.targetRaySpace) {
      return
    }

    // Get pose for target ray (controller pointing direction)
    const targetRayPose = frame.getPose(this.targetRaySpace, referenceSpace)
    if (targetRayPose) {
      const pos = targetRayPose.transform.position
      const orient = targetRayPose.transform.orientation

      this.state.position.set(pos.x, pos.y, pos.z)
      this.state.rotation.set(orient.x, orient.y, orient.z, orient.w)

      // Update group transform
      this.group.position.copy(this.state.position)
      this.group.quaternion.copy(this.state.rotation)

      // Update raycaster
      this.raycaster.set(this.state.position, this.getDirection())

      // Update ray visualization
      if (this.showRay && this.targetRay) {
        this.updateRayVisualization()
      }
    }

    // Update grip space if available
    if (this.gripSpace) {
      const gripPose = frame.getPose(this.gripSpace, referenceSpace)
      if (gripPose) {
        // Could update a separate grip object here
      }
    }

    // Update gamepad state
    if (this.inputSource.gamepad) {
      // Check for button events before updating state
      this.checkButtonEvents(new Map(this.previousButtons))
      this.updateGamepadState(this.inputSource.gamepad)
      // Store current state as previous for next frame
      this.previousButtons = new Map(this.state.buttons)
    }
  }

  /**
   * Get controller direction
   */
  public getDirection(): THREE.Vector3 {
    const direction = new THREE.Vector3(0, 0, -1)
    direction.applyQuaternion(this.state.rotation)
    return direction.normalize()
  }

  /**
   * Get raycaster for object selection
   */
  public getRaycaster(): THREE.Raycaster {
    return this.raycaster
  }

  /**
   * Perform raycast - uses ThatOpen fragments raycast if fragments models are detected,
   * otherwise falls back to standard Three.js raycasting
   */
  public async raycast(
    objects: THREE.Object3D[],
    camera?: THREE.Camera,
    dom?: HTMLElement
  ): Promise<THREE.Intersection[]> {
    // First, try to find fragments models in the scene
    const fragmentsModels = this.findFragmentsModels(objects)
    
    if (fragmentsModels.length > 0 && camera && dom) {
      // Use fragments raycast for fragments models
      return this.raycastFragments(fragmentsModels, camera, dom)
    }
    
    // Fallback to standard Three.js raycasting for non-fragments objects
    return this.raycaster.intersectObjects(objects, false)
  }

  /**
   * Synchronous raycast (for backwards compatibility)
   * Uses standard Three.js raycasting
   */
  public raycastSync(objects: THREE.Object3D[]): THREE.Intersection[] {
    return this.raycaster.intersectObjects(objects, false)
  }

  /**
   * Find fragments models in the scene
   * Fragments models can be found by:
   * 1. Checking userData.fragmentsModel on objects
   * 2. Checking if object has a raycast method (fragments models expose this)
   * 3. Traversing the scene to find fragments model objects
   */
  private findFragmentsModels(objects: THREE.Object3D[]): FragmentsModel[] {
    const fragmentsModels: FragmentsModel[] = []
    const foundModels = new Set<FragmentsModel>()
    
    for (const obj of objects) {
      obj.traverse((child) => {
        // Method 1: Check userData for fragments model reference
        if (child.userData?.fragmentsModel) {
          const model = child.userData.fragmentsModel as FragmentsModel
          if (model && typeof model.raycast === 'function' && !foundModels.has(model)) {
            fragmentsModels.push(model)
            foundModels.add(model)
          }
        }
        
        // Method 2: Check if the object itself is a fragments model (has raycast method)
        // This happens when fragments models are stored directly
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
    }
    
    return fragmentsModels
  }

  /**
   * Perform raycast using ThatOpen fragments raycast API
   * Converts XR controller position/direction to fragments-compatible format
   */
  private async raycastFragments(
    fragmentsModels: FragmentsModel[],
    camera: THREE.Camera,
    dom: HTMLElement
  ): Promise<THREE.Intersection[]> {
    const intersections: THREE.Intersection[] = []
    const controllerPosition = this.state.position.clone()
    const controllerDirection = this.getDirection().clone()
    
    // Create a temporary perspective camera at controller position
    // Fragments raycast needs a camera to calculate the ray from mouse position
    const tempCamera = new THREE.PerspectiveCamera(
      camera instanceof THREE.PerspectiveCamera ? camera.fov : 75,
      dom.clientWidth / dom.clientHeight,
      0.1,
      1000
    )
    tempCamera.position.copy(controllerPosition)
    
    // Calculate look-at point from controller direction
    const lookAtPoint = controllerPosition.clone().add(controllerDirection.multiplyScalar(10))
    tempCamera.lookAt(lookAtPoint)
    tempCamera.updateMatrixWorld()
    
    // Convert controller ray to screen coordinates (center of screen = controller direction)
    // Fragments expects mouse coordinates in screen space (0,0 = center, normalized to -1 to 1)
    const mouse = new THREE.Vector2(0, 0) // Center of screen (controller points straight ahead)
    
    // Try raycasting with each fragments model
    for (const model of fragmentsModels) {
      try {
        const result = await model.raycast({
          camera: tempCamera,
          mouse: mouse,
          dom: dom
        })
        
        if (result) {
          // Calculate distance from controller to hit point
          const distance = controllerPosition.distanceTo(result.point)
          
          // Convert fragments raycast result to Three.js Intersection format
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
        // If fragments raycast fails, continue to next model
        continue
      }
    }
    
    // Sort by distance (closest first)
    intersections.sort((a, b) => a.distance - b.distance)
    
    return intersections
  }

  /**
   * Get controller state
   */
  public getState(): XRControllerState {
    return { ...this.state }
  }

  /**
   * Check if button is pressed
   */
  public isButtonPressed(buttonIndex: number): boolean {
    const button = this.state.buttons.get(buttonIndex)
    return button?.pressed ?? false
  }

  /**
   * Get button value (0-1)
   */
  public getButtonValue(buttonIndex: number): number {
    const button = this.state.buttons.get(buttonIndex)
    return button?.value ?? 0
  }

  /**
   * Get axis value (-1 to 1)
   * Reads from cached state (updated each frame)
   */
  public getAxisValue(axisIndex: number): number {
    return this.state.axes.get(axisIndex) ?? 0
  }

  /**
   * Get axis value directly from gamepad (fresh read)
   * Use this for real-time input that needs to be polled
   * In WebXR, gamepad is a live object that updates each frame
   */
  public getAxisValueLive(axisIndex: number): number {
    // Get fresh gamepad reference - in WebXR this updates each frame
    const gamepad = this.inputSource.gamepad
    if (gamepad && gamepad.axes && axisIndex < gamepad.axes.length) {
      return gamepad.axes[axisIndex]
    }
    // Fallback to cached state
    return this.state.axes.get(axisIndex) ?? 0
  }
  
  /**
   * Get the live gamepad object (for direct access)
   */
  public getGamepad(): Gamepad | null {
    return this.inputSource.gamepad ?? null
  }

  /**
   * Show/hide ray visualization
   */
  public setShowRay(show: boolean): void {
    this.showRay = show
    if (this.targetRay) {
      this.targetRay.visible = show
    }
  }

  /**
   * Set ray length
   */
  public setRayLength(length: number): void {
    this.rayLength = length
    this.updateRayVisualization()
  }

  /**
   * Set ray color
   */
  public setRayColor(color: THREE.Color | string | number): void {
    if (typeof color === 'string' || typeof color === 'number') {
      this.rayColor.set(color)
    } else {
      this.rayColor.copy(color)
    }
    if (this.targetRay) {
      const material = this.targetRay.material as THREE.LineBasicMaterial
      material.color.copy(this.rayColor)
    }
  }

  /**
   * Add event listener
   */
  public addEventListener(event: keyof XRControllerEvents, listener: () => void): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set())
    }
    this.eventListeners.get(event)!.add(listener)
  }

  /**
   * Remove event listener
   */
  public removeEventListener(event: keyof XRControllerEvents, listener: () => void): void {
    this.eventListeners.get(event)?.delete(listener)
  }

  /**
   * Set up event listeners for input source
   * Note: XRInputSource doesn't have addEventListener, so we poll gamepad state instead
   */
  private setupEventListeners(): void {
    // Events are handled by polling gamepad state in update() method
    // This is a placeholder for future event-based handling if available
  }
  
  /**
   * Check for button state changes and emit events
   */
  private checkButtonEvents(previousButtons: Map<number, XRInputSourceButton>): void {
    if (!this.inputSource.gamepad) {
      return
    }
    
    // Check primary trigger (button 0) for select events
    const triggerButton = this.inputSource.gamepad.buttons[0]
    const prevTrigger = previousButtons.get(0)
    
    if (triggerButton) {
      if (triggerButton.pressed && (!prevTrigger || !prevTrigger.pressed)) {
        this.state.isSelecting = true
        this.emit('selectstart')
      } else if (!triggerButton.pressed && prevTrigger?.pressed) {
        this.state.isSelecting = false
        this.emit('selectend')
        this.emit('select')
      }
    }
    
    // Check grip button (button 1) for squeeze events
    const gripButton = this.inputSource.gamepad.buttons[1]
    const prevGrip = previousButtons.get(1)
    
    if (gripButton) {
      if (gripButton.pressed && (!prevGrip || !prevGrip.pressed)) {
        this.state.isSqueezing = true
        this.emit('squeezestart')
      } else if (!gripButton.pressed && prevGrip?.pressed) {
        this.state.isSqueezing = false
        this.emit('squeezeend')
        this.emit('squeeze')
      }
    }
  }

  /**
   * Update gamepad state
   */
  private updateGamepadState(gamepad: Gamepad): void {
    // Update buttons
    for (let i = 0; i < gamepad.buttons.length; i++) {
      const button = gamepad.buttons[i]
      this.state.buttons.set(i, {
        pressed: button.pressed,
        touched: button.touched,
        value: button.value,
      })
    }

    // Update axes
    for (let i = 0; i < gamepad.axes.length; i++) {
      this.state.axes.set(i, gamepad.axes[i])
    }
  }

  /**
   * Create visual representation
   */
  private createVisualRepresentation(): void {
    if (!this.showRay) return

    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -this.rayLength),
    ])

    const material = new THREE.LineBasicMaterial({
      color: this.rayColor,
      linewidth: 2,
    })

    this.targetRay = new THREE.Line(geometry, material)
    this.targetRay.name = 'XRControllerRay'
    this.group.add(this.targetRay)
  }

  /**
   * Update ray visualization
   */
  private updateRayVisualization(): void {
    if (!this.targetRay) return

    const geometry = this.targetRay.geometry as THREE.BufferGeometry
    const positions = geometry.attributes.position
    if (positions) {
      positions.setXYZ(1, 0, 0, -this.rayLength)
      positions.needsUpdate = true
    }
  }

  /**
   * Emit event
   */
  private emit(event: keyof XRControllerEvents): void {
    const listeners = this.eventListeners.get(event)
    if (listeners) {
      listeners.forEach((listener) => {
        try {
          listener()
        } catch (error) {
          // Silently handle listener errors
        }
      })
    }
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    if (this.targetRay) {
      this.group.remove(this.targetRay)
      this.targetRay.geometry.dispose()
      if (this.targetRay.material instanceof THREE.Material) {
        this.targetRay.material.dispose()
      }
      this.targetRay = null
    }

    this.eventListeners.clear()
  }
}

// Type definition for XR input source button
interface XRInputSourceButton {
  pressed: boolean
  touched: boolean
  value: number
}

