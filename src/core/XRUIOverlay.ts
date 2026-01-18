import * as THREE from 'three'

export interface XRUIOverlayOptions {
  width?: number
  height?: number
  pixelRatio?: number
  position?: THREE.Vector3
  rotation?: THREE.Euler
  scale?: THREE.Vector3
  billboard?: boolean
  alwaysFaceCamera?: boolean
}

export class XRUIOverlay {
  private scene: THREE.Scene
  private camera: THREE.Camera
  private canvas: HTMLCanvasElement
  private context: CanvasRenderingContext2D
  private texture: THREE.CanvasTexture
  private sprite: THREE.Sprite | null = null
  private mesh: THREE.Mesh | null = null
  private options: Required<XRUIOverlayOptions>
  private needsUpdate: boolean = false

  // Event callbacks
  public onRender?: (context: CanvasRenderingContext2D, width: number, height: number) => void

  constructor(scene: THREE.Scene, camera: THREE.Camera, options: XRUIOverlayOptions = {}) {
    this.scene = scene
    this.camera = camera

    this.options = {
      width: options.width ?? 512,
      height: options.height ?? 512,
      pixelRatio: options.pixelRatio ?? window.devicePixelRatio ?? 1,
      position: options.position ?? new THREE.Vector3(0, 1.6, -0.5),
      rotation: options.rotation ?? new THREE.Euler(0, 0, 0),
      scale: options.scale ?? new THREE.Vector3(1, 1, 1),
      billboard: options.billboard ?? true,
      alwaysFaceCamera: options.alwaysFaceCamera ?? true,
    }

    // Create canvas
    this.canvas = document.createElement('canvas')
    this.canvas.width = this.options.width * this.options.pixelRatio
    this.canvas.height = this.options.height * this.options.pixelRatio
    this.canvas.style.width = `${this.options.width}px`
    this.canvas.style.height = `${this.options.height}px`

    // Get context
    const ctx = this.canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Failed to get 2D context from canvas')
    }
    this.context = ctx

    // Scale context for high DPI
    this.context.scale(this.options.pixelRatio, this.options.pixelRatio)

    // Create texture
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.needsUpdate = true

    // Create visualization
    this.createVisualization()
  }

  /**
   * Get canvas context for drawing
   */
  public getContext(): CanvasRenderingContext2D {
    return this.context
  }

  /**
   * Get canvas element
   */
  public getCanvas(): HTMLCanvasElement {
    return this.canvas
  }

  /**
   * Clear canvas
   */
  public clear(): void {
    this.context.clearRect(0, 0, this.options.width, this.options.height)
    this.needsUpdate = true
  }

  /**
   * Mark texture for update
   */
  public update(): void {
    if (this.onRender) {
      this.onRender(this.context, this.options.width, this.options.height)
    }

    if (this.needsUpdate) {
      this.texture.needsUpdate = true
      this.needsUpdate = false
    }

    // Update billboard rotation if needed
    if (this.options.alwaysFaceCamera && this.sprite) {
      this.updateBillboardRotation()
    }
  }

  /**
   * Set position
   */
  public setPosition(position: THREE.Vector3): void {
    this.options.position.copy(position)
    if (this.sprite) {
      this.sprite.position.copy(position)
    }
    if (this.mesh) {
      this.mesh.position.copy(position)
    }
  }

  /**
   * Set rotation
   */
  public setRotation(rotation: THREE.Euler): void {
    this.options.rotation.copy(rotation)
    if (this.mesh) {
      this.mesh.rotation.copy(rotation)
    }
  }

  /**
   * Set scale
   */
  public setScale(scale: THREE.Vector3): void {
    this.options.scale.copy(scale)
    if (this.sprite) {
      this.sprite.scale.copy(scale)
    }
    if (this.mesh) {
      this.mesh.scale.copy(scale)
    }
  }

  /**
   * Show/hide overlay
   */
  public setVisible(visible: boolean): void {
    if (this.sprite) {
      this.sprite.visible = visible
    }
    if (this.mesh) {
      this.mesh.visible = visible
    }
  }

  /**
   * Resize canvas
   */
  public resize(width: number, height: number): void {
    this.options.width = width
    this.options.height = height
    this.canvas.width = width * this.options.pixelRatio
    this.canvas.height = height * this.options.pixelRatio
    this.canvas.style.width = `${width}px`
    this.canvas.style.height = `${height}px`
    this.context.scale(this.options.pixelRatio, this.options.pixelRatio)
    this.texture.needsUpdate = true
  }

  /**
   * Create visualization
   */
  private createVisualization(): void {
    if (this.options.billboard) {
      // Use sprite for billboard
      const spriteMaterial = new THREE.SpriteMaterial({
        map: this.texture,
        transparent: true,
        alphaTest: 0.1,
      })

      this.sprite = new THREE.Sprite(spriteMaterial)
      this.sprite.position.copy(this.options.position)
      this.sprite.scale.set(
        this.options.width / 100,
        this.options.height / 100,
        1
      )
      this.scene.add(this.sprite)
    } else {
      // Use plane mesh for world space UI
      const geometry = new THREE.PlaneGeometry(
        this.options.width / 100,
        this.options.height / 100
      )
      const material = new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        side: THREE.DoubleSide,
      })

      this.mesh = new THREE.Mesh(geometry, material)
      this.mesh.position.copy(this.options.position)
      this.mesh.rotation.copy(this.options.rotation)
      this.mesh.scale.copy(this.options.scale)
      this.scene.add(this.mesh)
    }
  }

  /**
   * Update billboard rotation to face camera
   */
  private updateBillboardRotation(): void {
    if (!this.sprite) return

    const cameraPosition = new THREE.Vector3()
    this.camera.getWorldPosition(cameraPosition)

    const spritePosition = this.sprite.position
    const direction = new THREE.Vector3()
    direction.subVectors(cameraPosition, spritePosition).normalize()

    // Calculate rotation to face camera
    const angle = Math.atan2(direction.x, direction.z)
    this.sprite.rotation.y = angle
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    if (this.sprite) {
      this.scene.remove(this.sprite)
      if (this.sprite.material instanceof THREE.Material) {
        this.sprite.material.dispose()
      }
      this.sprite = null
    }

    if (this.mesh) {
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      if (this.mesh.material instanceof THREE.Material) {
        this.mesh.material.dispose()
      }
      this.mesh = null
    }

    this.texture.dispose()
    this.onRender = undefined
  }
}

