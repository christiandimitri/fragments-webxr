import { useRef, useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useXRController } from './useXRController'
import { XRPlayerCollision, XRPlayerCollisionOptions } from '../../core'

export interface UseXRLocomotionOptions {
  /**
   * Controller index to use for locomotion (typically 0 for right, 1 for left)
   * Default: 1 (left controller)
   */
  controllerIndex?: number
  
  /**
   * Movement speed in units per second
   * Default: 2.0
   */
  speed?: number
  
  /**
   * Dead zone threshold for joystick input (0-1)
   * Inputs below this value are ignored
   * Default: 0.1
   */
  deadZone?: number
  
  /**
   * Which axes to use for movement
   * [horizontal, vertical] - typically [0, 1] for thumbstick
   * Default: [0, 1]
   */
  axes?: [number, number]
  
  /**
   * Whether to move in the direction the user is looking (head direction)
   * If false, moves in the direction the controller is pointing
   * Default: true
   */
  useHeadDirection?: boolean
  
  /**
   * Enable/disable locomotion
   * Default: true
   */
  enabled?: boolean
  
  /**
   * Enable/disable collision detection
   * Default: true
   */
  enableCollision?: boolean
  
  /**
   * Collision detection options
   */
  collisionOptions?: XRPlayerCollisionOptions
}

export interface UseXRLocomotionReturn {
  /**
   * Current movement velocity
   */
  velocity: THREE.Vector3
  
  /**
   * Whether locomotion is currently active
   */
  isMoving: boolean
}

export function useXRLocomotion(
  options: UseXRLocomotionOptions = {}
): UseXRLocomotionReturn {
  const {
    controllerIndex = 1, // Left controller by default
    speed = 2.0,
    deadZone = 0.05, // Reduced dead zone for better sensitivity
    axes = [0, 1], // Thumbstick axes (most VR controllers use [0, 1])
    useHeadDirection = true,
    enabled = true,
    enableCollision = true,
    collisionOptions = {},
  } = options

  const { camera, gl, scene } = useThree()
  const { controller, state } = useXRController({ index: controllerIndex })
  const velocityRef = useRef<THREE.Vector3>(new THREE.Vector3())
  const isMovingRef = useRef<boolean>(false)
  const rigRef = useRef<THREE.Group | null>(null)
  const collisionSystemRef = useRef<XRPlayerCollision | null>(null)

  // Set up camera parent group for locomotion (once, not in render loop)
  useEffect(() => {
    if (!gl.xr?.isPresenting || !camera) return

    // Only create parent group if camera doesn't already have a parent (other than scene)
    if (!camera.parent || camera.parent === scene) {
      const parentGroup = new THREE.Group()
      parentGroup.name = 'XRLocomotionGroup'
      
      // Store current camera transform
      const currentPos = camera.position.clone()
      
      // Add parent to scene and camera to parent
      scene.add(parentGroup)
      parentGroup.add(camera)
      
      // Set parent position to current camera position
      parentGroup.position.copy(currentPos)
      camera.position.set(0, 0, 0)
      camera.quaternion.set(0, 0, 0, 1)
      
      rigRef.current = parentGroup
    }

    return () => {
      // Cleanup: restore camera if needed
      if (rigRef.current && camera.parent === rigRef.current) {
        const pos = camera.position.clone().add(rigRef.current.position)
        const quat = camera.quaternion.clone()
        scene.add(camera)
        camera.position.copy(pos)
        camera.quaternion.copy(quat)
        scene.remove(rigRef.current)
        rigRef.current = null
      }
    }
  }, [gl.xr?.isPresenting, camera, scene])

  // Set up collision detection system
  useEffect(() => {
    if (!enableCollision || !camera || !scene) {
      collisionSystemRef.current = null
      return
    }

    const collisionSystem = new XRPlayerCollision(scene, camera, collisionOptions)
    collisionSystemRef.current = collisionSystem

    return () => {
      collisionSystem.dispose()
      collisionSystemRef.current = null
    }
  }, [enableCollision, camera, scene, JSON.stringify(collisionOptions)])

  useFrame((_, delta) => {
    // Always check headset raycast for collision detection (even when not moving)
    if (enableCollision && collisionSystemRef.current && gl.xr?.isPresenting && camera) {
      // Set DOM element (needed for fragments raycasting)
      collisionSystemRef.current.setDomElement(gl.domElement)
      
      const cameraWorldPosition = new THREE.Vector3()
      camera.getWorldPosition(cameraWorldPosition)
      
      // Check collision in the direction the player is looking (headset direction)
      // This allows us to detect when the headset raycast hits geometry
      const headDirection = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
      // Use synchronous check for headset direction (for logging/debugging)
      collisionSystemRef.current.checkCollisionSync(headDirection, cameraWorldPosition)
    }
    
    if (!enabled || !controller || !state || !gl.xr?.isPresenting) {
      velocityRef.current.set(0, 0, 0)
      isMovingRef.current = false
      return
    }

    // Check if gamepad is available
    const gamepad = state.gamepad
    if (!gamepad || !gamepad.axes || gamepad.axes.length === 0) {
      return
    }

    // Get joystick input - try multiple approaches
    // First try live gamepad data
    const liveGamepad = controller.getGamepad()
    let horizontalAxis = 0
    let verticalAxis = 0
    
    if (liveGamepad && liveGamepad.axes) {
      // Read directly from live gamepad
      if (axes[0] < liveGamepad.axes.length) {
        horizontalAxis = liveGamepad.axes[axes[0]]
      }
      if (axes[1] < liveGamepad.axes.length) {
        verticalAxis = liveGamepad.axes[axes[1]]
      }
    } else {
      // Fallback to controller method
      horizontalAxis = controller.getAxisValueLive(axes[0])
      verticalAxis = controller.getAxisValueLive(axes[1])
    }
    
    // Also try axes [2, 3] if [0, 1] are all zeros (some controllers use different indices)
    if (Math.abs(horizontalAxis) < 0.01 && Math.abs(verticalAxis) < 0.01 && liveGamepad && liveGamepad.axes.length >= 4) {
      horizontalAxis = liveGamepad.axes[2] || 0
      verticalAxis = liveGamepad.axes[3] || 0
    }

    // Apply dead zone
    // OPTION 1: Only allow forward movement (disable backward/left/right to prevent geometry crossing)
    // To switch to Option 2 (collision detection for all directions), see COLLISION_DETECTION_OPTIONS.md
    const horizontal = 0  // Disable left/right strafe movement
    const vertical = verticalAxis < 0 ? (Math.abs(verticalAxis) > deadZone ? verticalAxis : 0) : 0  // Only allow forward (negative vertical)

    // Check if there's any input
    if (Math.abs(horizontal) < deadZone && Math.abs(vertical) < deadZone) {
      velocityRef.current.set(0, 0, 0)
      isMovingRef.current = false
      return
    }

    isMovingRef.current = true

    // Determine movement direction
    let forward: THREE.Vector3
    let right: THREE.Vector3

    if (useHeadDirection) {
      // Move in the direction the user is looking (camera forward)
      forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
      right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    } else {
      // Move in the direction the controller is pointing
      forward = controller.getDirection()
      right = new THREE.Vector3(1, 0, 0).applyQuaternion(controller.getState().rotation)
    }

    // Flatten to horizontal plane (remove Y component)
    forward.y = 0
    right.y = 0
    forward.normalize()
    right.normalize()

    // Calculate movement direction
    const moveDirection = new THREE.Vector3()
    moveDirection.addScaledVector(forward, -vertical) // Negative because forward is -Z
    moveDirection.addScaledVector(right, horizontal)
    moveDirection.normalize()

    // Check for collision before applying movement (synchronous for immediate blocking)
    // IMPORTANT: Check collision using the direction, not the velocity vector
    if (enableCollision && collisionSystemRef.current) {
      // Get current camera world position
      const cameraWorldPosition = new THREE.Vector3()
      camera.getWorldPosition(cameraWorldPosition)
      
      // Use synchronous collision check with the movement direction (not velocity)
      // This checks if moving in this direction would cause a collision
      const collisionResult = collisionSystemRef.current.checkCollisionSync(
        moveDirection, // Use direction, not velocity
        cameraWorldPosition
      )
      
      if (collisionResult.hasCollision && collisionResult.blockedDirection) {
        // IMPORTANT: Only block movement if we're moving TOWARDS the collision
        // This allows movement away from collisions (backwards, sideways, etc.)
        const movementDotBlocked = moveDirection.dot(collisionResult.blockedDirection)
        
        // Only block if moving towards the collision (dot product > 0.3)
        // Negative dot product means moving away from collision - allow it
        if (movementDotBlocked > 0.3) {
          // Block movement if too close to geometry and moving towards it
          velocityRef.current.set(0, 0, 0)
          isMovingRef.current = false
          return // Don't apply movement
        }
        // If moving away from collision (negative or small dot product), allow movement
      }
    }

    // Calculate velocity only after collision check passes
    const moveSpeed = speed * delta
    velocityRef.current.copy(moveDirection.multiplyScalar(moveSpeed))

    // Apply movement - use same approach as teleportation
    // In WebXR, we move the camera's parent
    const targetParent = camera.parent && camera.parent !== scene ? camera.parent : rigRef.current
    
    if (targetParent) {
      // Move the camera's parent
      targetParent.position.add(velocityRef.current)
    } else {
      // Fallback: try to move camera directly (may not work in XR)
      camera.position.add(velocityRef.current)
    }
  })

  return {
    velocity: velocityRef.current,
    isMoving: isMovingRef.current,
  }
}

