import * as THREE from 'three'

export type XRMode = 'immersive-vr' | 'immersive-ar' | 'inline'
export type XRReferenceSpaceType = 'local' | 'local-floor' | 'bounded-floor' | 'viewer'

export interface XRSessionManagerOptions {
  mode?: XRMode
  referenceSpace?: XRReferenceSpaceType
  requiredFeatures?: string[]
  optionalFeatures?: string[]
}

export interface XRSessionState {
  isPresenting: boolean
  session: XRSession | null
  referenceSpace: XRReferenceSpace | null
  frame: XRFrame | null
}

export class XRSessionManager {
  private renderer: THREE.WebGLRenderer
  private session: XRSession | null = null
  private referenceSpace: XRReferenceSpace | null = null
  private frame: XRFrame | null = null
  private animationFrameId: number | null = null
  private options: Required<XRSessionManagerOptions>
  private stateListeners: Set<(state: XRSessionState) => void> = new Set()

  // Event callbacks
  public onSessionStart?: () => void
  public onSessionEnd?: () => void
  public onError?: (error: Error) => void

  constructor(renderer: THREE.WebGLRenderer, options: XRSessionManagerOptions = {}) {
    this.renderer = renderer
    this.options = {
      mode: options.mode || 'immersive-vr',
      referenceSpace: options.referenceSpace || 'local-floor',
      requiredFeatures: options.requiredFeatures || [],
      optionalFeatures: options.optionalFeatures || [],
    }

    // Enable XR in renderer
    if (this.renderer.xr) {
      this.renderer.xr.enabled = true
    }
  }

  /**
   * Check if WebXR is supported
   */
  public static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'xr' in navigator
  }

  /**
   * Check if WebXR Emulator is available (for development)
   */
  public static async checkEmulatorAvailable(): Promise<{ available: boolean; message: string }> {
    if (!this.isSupported()) {
      return {
        available: false,
        message: 'WebXR is not supported in this browser. Please use Chrome/Edge.'
      }
    }

    try {
      const xr = navigator.xr as XRSystem
      const isSupported = await xr.isSessionSupported('immersive-vr')
      
      if (isSupported) {
        return {
          available: true,
          message: 'WebXR Emulator is available and ready.'
        }
      } else {
        return {
          available: false,
          message: 'WebXR Emulator is not available. Please:\n' +
            '1. Install the WebXR Emulator Chrome extension\n' +
            '2. Click the extension icon to enable it\n' +
            '3. Refresh this page\n' +
            'Extension: https://chrome.google.com/webstore/detail/webxr-api-emulator/mjddjgeghldjajlklcajglccjfjpbkdm'
        }
      }
    } catch (error) {
      return {
        available: false,
        message: 'Error checking WebXR availability: ' + (error instanceof Error ? error.message : String(error))
      }
    }
  }

  /**
   * Check if a specific XR mode is supported
   */
  public static async isModeSupported(mode: XRMode): Promise<boolean> {
    if (!this.isSupported()) return false

    try {
      const xr = navigator.xr as XRSystem
      return await xr.isSessionSupported(mode)
    } catch {
      return false
    }
  }

  /**
   * Get available XR modes
   */
  public static async getAvailableModes(): Promise<XRMode[]> {
    const modes: XRMode[] = []
    const allModes: XRMode[] = ['immersive-vr', 'immersive-ar', 'inline']

    for (const mode of allModes) {
      if (await this.isModeSupported(mode)) {
        modes.push(mode)
      }
    }

    return modes
  }

  /**
   * Request XR session
   */
  public async requestSession(): Promise<XRSession> {
    if (!XRSessionManager.isSupported()) {
      throw new Error('WebXR is not supported in this browser. Please use Chrome/Edge with WebXR Emulator extension installed.')
    }

    if (this.session) {
      return this.session
    }

    try {
      const xr = navigator.xr as XRSystem
      
      // Check if the mode is supported before requesting
      const isSupported = await xr.isSessionSupported(this.options.mode)
      if (!isSupported) {
        throw new Error(
          `XR mode '${this.options.mode}' is not supported. ` +
          `Please install and enable the WebXR Emulator Chrome extension, then refresh the page. ` +
          `Available at: https://chrome.google.com/webstore/detail/webxr-api-emulator/mjddjgeghldjajlklcajglccjfjpbkdm`
        )
      }
      
      // Build required and optional features
      const requiredFeatures: string[] = [...this.options.requiredFeatures]
      const optionalFeatures: string[] = [...this.options.optionalFeatures]
      
      // Add reference space as required feature if needed
      if (this.options.referenceSpace === 'local-floor') {
        if (!requiredFeatures.includes('local-floor')) {
          optionalFeatures.push('local-floor')
        }
      } else if (this.options.referenceSpace === 'bounded-floor') {
        if (!requiredFeatures.includes('bounded-floor')) {
          optionalFeatures.push('bounded-floor')
        }
      }
      
      const sessionInit: XRSessionInit = {
        requiredFeatures: requiredFeatures.length > 0 ? requiredFeatures : undefined,
        optionalFeatures: optionalFeatures.length > 0 ? optionalFeatures : undefined,
      }

      this.session = await xr.requestSession(this.options.mode, sessionInit)

      // Set up session event handlers
      this.session.addEventListener('end', this.handleSessionEnd.bind(this))
      this.session.addEventListener('inputsourceschange', this.handleInputSourcesChange.bind(this))

      // Request reference space with fallback
      try {
        this.referenceSpace = await this.session.requestReferenceSpace(this.options.referenceSpace)
      } catch (refError) {
        // Fallback to 'local' if requested reference space is not supported
        this.referenceSpace = await this.session.requestReferenceSpace('local')
      }

      // Set renderer's XR session
      if (this.renderer.xr) {
        await this.renderer.xr.setSession(this.session)
      }

      // Start animation loop
      this.startAnimationLoop()

      this.onSessionStart?.()
      this.notifyStateChange()

      return this.session
    } catch (error) {
      // Provide helpful error messages
      if (error instanceof Error) {
        if (error.message.includes('No XR hardware found') || error.message.includes('XR hardware')) {
          throw new Error(
            'No XR hardware found. Please:\n' +
            '1. Install the WebXR Emulator Chrome extension: https://chrome.google.com/webstore/detail/webxr-api-emulator/mjddjgeghldjajlklcajglccjfjpbkdm\n' +
            '2. Enable the extension in Chrome\n' +
            '3. Refresh this page\n' +
            '4. Click the extension icon and ensure it\'s active'
          )
        }
        throw error
      }
      const err = error instanceof Error ? error : new Error(String(error))
      this.onError?.(err)
      throw err
    }
  }

  /**
   * End XR session
   */
  public async endSession(): Promise<void> {
    if (!this.session) return

    this.stopAnimationLoop()

    try {
      await this.session.end()
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error))
      this.onError?.(err)
    }

    this.session = null
    this.referenceSpace = null
    this.frame = null

    if (this.renderer.xr) {
      this.renderer.xr.setSession(null)
    }

    this.onSessionEnd?.()
    this.notifyStateChange()
  }

  /**
   * Get current session state
   */
  public getState(): XRSessionState {
    return {
      isPresenting: this.session !== null,
      session: this.session,
      referenceSpace: this.referenceSpace,
      frame: this.frame,
    }
  }

  /**
   * Subscribe to state changes
   */
  public subscribe(listener: (state: XRSessionState) => void): () => void {
    this.stateListeners.add(listener)
    return () => {
      this.stateListeners.delete(listener)
    }
  }

  /**
   * Get current reference space
   */
  public getReferenceSpace(): XRReferenceSpace | null {
    return this.referenceSpace
  }

  /**
   * Get current frame
   */
  public getFrame(): XRFrame | null {
    return this.frame
  }

  /**
   * Start animation loop
   */
  private startAnimationLoop(): void {
    if (!this.session || this.animationFrameId !== null) return

    const onAnimationFrame = (_time: number, frame: XRFrame) => {
      if (!this.session) return

      this.frame = frame
      this.notifyStateChange()

      this.animationFrameId = this.session.requestAnimationFrame(onAnimationFrame)
    }

    this.animationFrameId = this.session.requestAnimationFrame(onAnimationFrame)
  }

  /**
   * Stop animation loop
   */
  private stopAnimationLoop(): void {
    if (this.animationFrameId !== null) {
      // Note: We can't cancel XR animation frames directly
      // They'll stop when the session ends
      this.animationFrameId = null
    }
    this.frame = null
  }

  /**
   * Handle session end
   */
  private handleSessionEnd(): void {
    this.endSession().catch((error) => {
      this.onError?.(error instanceof Error ? error : new Error(String(error)))
    })
  }

  /**
   * Handle input sources change
   */
  private handleInputSourcesChange(): void {
    // This can be extended to notify about controller changes
    this.notifyStateChange()
  }

  /**
   * Notify state listeners
   */
  private notifyStateChange(): void {
    const state = this.getState()
    this.stateListeners.forEach((listener) => {
      try {
        listener(state)
      } catch (error) {
        // Silently handle listener errors
      }
    })
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    this.endSession()
    this.stateListeners.clear()
    this.onSessionStart = undefined
    this.onSessionEnd = undefined
    this.onError = undefined
  }
}

