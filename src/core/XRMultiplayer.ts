import * as THREE from 'three'

export interface XRMultiplayerOptions {
  serverUrl?: string
  roomId?: string
  userId?: string
  updateRate?: number // Updates per second
  positionThreshold?: number // Minimum position change to send update
  rotationThreshold?: number // Minimum rotation change to send update
}

export interface XRUserState {
  userId: string
  position: THREE.Vector3
  rotation: THREE.Quaternion
  controllerStates: {
    left?: {
      position: THREE.Vector3
      rotation: THREE.Quaternion
    }
    right?: {
      position: THREE.Vector3
      rotation: THREE.Quaternion
    }
  }
  timestamp: number
}

export interface XRAvatar {
  userId: string
  group: THREE.Group
  head: THREE.Mesh
  leftController: THREE.Group | null
  rightController: THREE.Group | null
}

export class XRMultiplayer {
  private scene: THREE.Scene
  private localUserId: string
  private localPosition: THREE.Vector3 = new THREE.Vector3()
  private localRotation: THREE.Quaternion = new THREE.Quaternion()
  private localControllerStates: {
    left?: { position: THREE.Vector3; rotation: THREE.Quaternion }
    right?: { position: THREE.Vector3; rotation: THREE.Quaternion }
  } = {}

  private options: Required<XRMultiplayerOptions>
  private socket: WebSocket | null = null
  private avatars: Map<string, XRAvatar> = new Map()
  private lastUpdateTime: number = 0
  private lastSentState: XRUserState | null = null

  // Event callbacks
  public onUserJoined?: (userId: string) => void
  public onUserLeft?: (userId: string) => void
  public onStateUpdate?: (userId: string, state: XRUserState) => void
  public onError?: (error: Error) => void

  constructor(scene: THREE.Scene, options: XRMultiplayerOptions = {}) {
    this.scene = scene
    this.localUserId = options.userId || `user-${Math.random().toString(36).substr(2, 9)}`

    this.options = {
      serverUrl: options.serverUrl || 'ws://localhost:8080',
      roomId: options.roomId || 'default',
      userId: this.localUserId,
      updateRate: options.updateRate || 20,
      positionThreshold: options.positionThreshold || 0.01,
      rotationThreshold: options.rotationThreshold || 0.01,
    }
  }

  /**
   * Connect to multiplayer server
   */
  public async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const url = `${this.options.serverUrl}?roomId=${this.options.roomId}&userId=${this.localUserId}`
        this.socket = new WebSocket(url)

        this.socket.addEventListener('open', () => {
          this.sendJoinMessage()
          resolve()
        })

        this.socket.addEventListener('message', (event) => {
          this.handleMessage(JSON.parse(event.data))
        })

        this.socket.addEventListener('error', (error) => {
          const err = new Error(`WebSocket error: ${error}`)
          this.onError?.(err)
          reject(err)
        })

        this.socket.addEventListener('close', () => {
          // Handle reconnection if needed
          this.cleanupAvatars()
        })
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error))
        this.onError?.(err)
        reject(err)
      }
    })
  }

  /**
   * Disconnect from server
   */
  public disconnect(): void {
    if (this.socket) {
      this.sendLeaveMessage()
      this.socket.close()
      this.socket = null
    }
    this.cleanupAvatars()
  }

  /**
   * Update local state (call in render loop)
   */
  public update(
    position: THREE.Vector3,
    rotation: THREE.Quaternion,
    controllerStates?: {
      left?: { position: THREE.Vector3; rotation: THREE.Quaternion }
      right?: { position: THREE.Vector3; rotation: THREE.Quaternion }
    }
  ): void {
    this.localPosition.copy(position)
    this.localRotation.copy(rotation)
    if (controllerStates) {
      this.localControllerStates = controllerStates
    }

    const now = Date.now()
    const timeSinceLastUpdate = now - this.lastUpdateTime
    const updateInterval = 1000 / this.options.updateRate

    if (timeSinceLastUpdate >= updateInterval) {
      this.sendStateUpdate()
      this.lastUpdateTime = now
    }

    // Update avatars
    this.updateAvatars()
  }

  /**
   * Send state update
   */
  private sendStateUpdate(): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return

    // Check if state has changed significantly
    if (this.lastSentState) {
      const positionChanged =
        this.localPosition.distanceTo(this.lastSentState.position) >
        this.options.positionThreshold
      const rotationChanged =
        this.localRotation.angleTo(this.lastSentState.rotation) >
        this.options.rotationThreshold

      if (!positionChanged && !rotationChanged) {
        return // Skip update if no significant change
      }
    }

    const state: XRUserState = {
      userId: this.localUserId,
      position: this.localPosition.clone(),
      rotation: this.localRotation.clone(),
      controllerStates: {
        left: this.localControllerStates.left
          ? {
              position: this.localControllerStates.left.position.clone(),
              rotation: this.localControllerStates.left.rotation.clone(),
            }
          : undefined,
        right: this.localControllerStates.right
          ? {
              position: this.localControllerStates.right.position.clone(),
              rotation: this.localControllerStates.right.rotation.clone(),
            }
          : undefined,
      },
      timestamp: Date.now(),
    }

    this.sendMessage({
      type: 'state-update',
      state,
    })

    this.lastSentState = state
  }

  /**
   * Send join message
   */
  private sendJoinMessage(): void {
    this.sendMessage({
      type: 'join',
      userId: this.localUserId,
      roomId: this.options.roomId,
    })
  }

  /**
   * Send leave message
   */
  private sendLeaveMessage(): void {
    this.sendMessage({
      type: 'leave',
      userId: this.localUserId,
    })
  }

  /**
   * Send message to server
   */
  private sendMessage(message: any): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message))
    }
  }

  /**
   * Handle incoming message
   */
  private handleMessage(message: any): void {
    switch (message.type) {
      case 'user-joined':
        this.handleUserJoined(message.userId, message.state)
        break
      case 'user-left':
        this.handleUserLeft(message.userId)
        break
      case 'state-update':
        this.handleRemoteStateUpdate(message.userId, message.state)
        break
      case 'room-state':
        // Initial room state with all users
        if (message.users) {
          for (const [userId, state] of Object.entries(message.users)) {
            if (userId !== this.localUserId) {
              this.handleUserJoined(userId as string, state as XRUserState)
            }
          }
        }
        break
    }
  }

  /**
   * Handle user joined
   */
  private handleUserJoined(userId: string, initialState?: XRUserState): void {
    if (userId === this.localUserId || this.avatars.has(userId)) return

    const avatar = this.createAvatar(userId)
    this.avatars.set(userId, avatar)

    if (initialState) {
      this.updateAvatarState(userId, initialState)
    }

    this.onUserJoined?.(userId)
  }

  /**
   * Handle user left
   */
  private handleUserLeft(userId: string): void {
    const avatar = this.avatars.get(userId)
    if (avatar) {
      this.scene.remove(avatar.group)
      avatar.head.geometry.dispose()
      if (avatar.head.material instanceof THREE.Material) {
        avatar.head.material.dispose()
      }
      this.avatars.delete(userId)
    }

    this.onUserLeft?.(userId)
  }

  /**
   * Handle remote state update
   */
  private handleRemoteStateUpdate(userId: string, state: XRUserState): void {
    if (userId === this.localUserId) return

    if (!this.avatars.has(userId)) {
      this.handleUserJoined(userId, state)
    } else {
      this.updateAvatarState(userId, state)
    }

    this.onStateUpdate?.(userId, state)
  }

  /**
   * Create avatar for user
   */
  private createAvatar(userId: string): XRAvatar {
    const group = new THREE.Group()
    group.name = `XRUser-${userId}`

    // Create head representation
    const headGeometry = new THREE.SphereGeometry(0.1, 16, 16)
    const headMaterial = new THREE.MeshBasicMaterial({
      color: 0x00ff00,
      transparent: true,
      opacity: 0.8,
    })
    const head = new THREE.Mesh(headGeometry, headMaterial)
    head.position.y = 1.6 // Average head height
    group.add(head)

    // Create controller representations
    const controllerGeometry = new THREE.BoxGeometry(0.05, 0.05, 0.15)
    const controllerMaterial = new THREE.MeshBasicMaterial({
      color: 0x0088ff,
      transparent: true,
      opacity: 0.6,
    })

    const leftController = new THREE.Group()
    const leftControllerMesh = new THREE.Mesh(controllerGeometry, controllerMaterial)
    leftController.add(leftControllerMesh)
    leftController.name = 'left-controller'
    group.add(leftController)

    const rightController = new THREE.Group()
    const rightControllerMesh = new THREE.Mesh(controllerGeometry, controllerMaterial)
    rightController.add(rightControllerMesh)
    rightController.name = 'right-controller'
    group.add(rightController)

    this.scene.add(group)

    return {
      userId,
      group,
      head,
      leftController,
      rightController,
    }
  }

  /**
   * Update avatar state
   */
  private updateAvatarState(userId: string, state: XRUserState): void {
    const avatar = this.avatars.get(userId)
    if (!avatar) return

    // Update position and rotation
    avatar.group.position.copy(state.position)
    avatar.group.quaternion.copy(state.rotation)

    // Update controllers
    if (state.controllerStates.left && avatar.leftController) {
      avatar.leftController.position.copy(state.controllerStates.left.position)
      avatar.leftController.quaternion.copy(state.controllerStates.left.rotation)
      avatar.leftController.visible = true
    } else if (avatar.leftController) {
      avatar.leftController.visible = false
    }

    if (state.controllerStates.right && avatar.rightController) {
      avatar.rightController.position.copy(state.controllerStates.right.position)
      avatar.rightController.quaternion.copy(state.controllerStates.right.rotation)
      avatar.rightController.visible = true
    } else if (avatar.rightController) {
      avatar.rightController.visible = false
    }
  }

  /**
   * Update all avatars (interpolation, etc.)
   */
  private updateAvatars(): void {
    // Could add interpolation here for smoother updates
  }

  /**
   * Cleanup all avatars
   */
  private cleanupAvatars(): void {
    for (const [userId] of this.avatars) {
      this.handleUserLeft(userId)
    }
    this.avatars.clear()
  }

  /**
   * Dispose resources
   */
  public dispose(): void {
    this.disconnect()
    this.cleanupAvatars()
    this.onUserJoined = undefined
    this.onUserLeft = undefined
    this.onStateUpdate = undefined
    this.onError = undefined
  }
}

