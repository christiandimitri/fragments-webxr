import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useXR } from 'fragments-webxr'

interface HandJoint {
  position: THREE.Vector3
  rotation: THREE.Quaternion
  radius: number
}

interface HandData {
  joints: Map<string, HandJoint>
  wrist: HandJoint | null
}

export function HandTracking() {
  const { gl, scene } = useThree()
  const { sessionManager } = useXR()
  const [leftHandData, setLeftHandData] = useState<HandData | null>(null)
  const [rightHandData, setRightHandData] = useState<HandData | null>(null)
  const leftHandGroupRef = useRef<THREE.Group | null>(null)
  const rightHandGroupRef = useRef<THREE.Group | null>(null)
  const jointMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map())
  const connectionLinesRef = useRef<Map<string, THREE.Line>>(new Map())

  // Hand joint connections (finger bones)
  const handConnections: [string, string][] = [
    // Thumb
    ['wrist', 'thumb-metacarpal'],
    ['thumb-metacarpal', 'thumb-phalanx-proximal'],
    ['thumb-phalanx-proximal', 'thumb-phalanx-distal'],
    ['thumb-phalanx-distal', 'thumb-tip'],
    // Index finger
    ['wrist', 'index-finger-metacarpal'],
    ['index-finger-metacarpal', 'index-finger-phalanx-proximal'],
    ['index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate'],
    ['index-finger-phalanx-intermediate', 'index-finger-phalanx-distal'],
    ['index-finger-phalanx-distal', 'index-finger-tip'],
    // Middle finger
    ['wrist', 'middle-finger-metacarpal'],
    ['middle-finger-metacarpal', 'middle-finger-phalanx-proximal'],
    ['middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate'],
    ['middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal'],
    ['middle-finger-phalanx-distal', 'middle-finger-tip'],
    // Ring finger
    ['wrist', 'ring-finger-metacarpal'],
    ['ring-finger-metacarpal', 'ring-finger-phalanx-proximal'],
    ['ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate'],
    ['ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal'],
    ['ring-finger-phalanx-distal', 'ring-finger-tip'],
    // Pinky finger
    ['wrist', 'pinky-finger-metacarpal'],
    ['pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal'],
    ['pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate'],
    ['pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal'],
    ['pinky-finger-phalanx-distal', 'pinky-finger-tip'],
  ]

  // Create visual representation for a hand
  const createHandVisualization = (handData: HandData, handGroup: THREE.Group, handSide: 'left' | 'right') => {
    // Clear existing meshes
    jointMeshesRef.current.forEach((mesh) => {
      scene.remove(mesh)
    })
    connectionLinesRef.current.forEach((line) => {
      scene.remove(line)
    })
    jointMeshesRef.current.clear()
    connectionLinesRef.current.clear()

    // Create joint spheres
    handData.joints.forEach((joint, jointName) => {
      const sphereGeometry = new THREE.SphereGeometry(joint.radius, 8, 8)
      const sphereMaterial = new THREE.MeshStandardMaterial({
        color: handSide === 'left' ? '#4ecdc4' : '#ff6b6b',
        emissive: handSide === 'left' ? '#1a7a73' : '#7a1a1a',
        emissiveIntensity: 0.3,
      })
      const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial)
      sphere.position.copy(joint.position)
      sphere.quaternion.copy(joint.rotation)
      sphere.name = `${handSide}-${jointName}`
      handGroup.add(sphere)
      jointMeshesRef.current.set(`${handSide}-${jointName}`, sphere)
    })

    // Create connection lines
    handConnections.forEach(([startJoint, endJoint]) => {
      const start = handData.joints.get(startJoint)
      const end = handData.joints.get(endJoint)
      
      if (start && end) {
        const lineGeometry = new THREE.BufferGeometry().setFromPoints([
          start.position,
          end.position,
        ])
        const lineMaterial = new THREE.LineBasicMaterial({
          color: handSide === 'left' ? '#4ecdc4' : '#ff6b6b',
          opacity: 0.6,
          transparent: true,
        })
        const line = new THREE.Line(lineGeometry, lineMaterial)
        line.name = `${handSide}-${startJoint}-${endJoint}`
        handGroup.add(line)
        connectionLinesRef.current.set(`${handSide}-${startJoint}-${endJoint}`, line)
      }
    })
  }

  // Update hand visualization
  const updateHandVisualization = (handData: HandData, handGroup: THREE.Group, handSide: 'left' | 'right') => {
    // Update joint positions
    handData.joints.forEach((joint, jointName) => {
      const mesh = jointMeshesRef.current.get(`${handSide}-${jointName}`)
      if (mesh) {
        mesh.position.copy(joint.position)
        mesh.quaternion.copy(joint.rotation)
      }
    })

    // Update connection lines
    handConnections.forEach(([startJoint, endJoint]) => {
      const start = handData.joints.get(startJoint)
      const end = handData.joints.get(endJoint)
      const line = connectionLinesRef.current.get(`${handSide}-${startJoint}-${endJoint}`)
      
      if (start && end && line) {
        const positions = line.geometry.attributes.position as THREE.BufferAttribute
        positions.setXYZ(0, start.position.x, start.position.y, start.position.z)
        positions.setXYZ(1, end.position.x, end.position.y, end.position.z)
        positions.needsUpdate = true
      }
    })
  }

  // Initialize hand groups
  useEffect(() => {
    const leftGroup = new THREE.Group()
    leftGroup.name = 'LeftHand'
    scene.add(leftGroup)
    leftHandGroupRef.current = leftGroup

    const rightGroup = new THREE.Group()
    rightGroup.name = 'RightHand'
    scene.add(rightGroup)
    rightHandGroupRef.current = rightGroup

    return () => {
      // Cleanup
      if (leftHandGroupRef.current) {
        scene.remove(leftHandGroupRef.current)
        leftHandGroupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry.dispose()
            if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
              child.material.dispose()
            }
            if (child instanceof THREE.Line && child.material instanceof THREE.Material) {
              child.material.dispose()
            }
          }
        })
      }
      if (rightHandGroupRef.current) {
        scene.remove(rightHandGroupRef.current)
        rightHandGroupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry.dispose()
            if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
              child.material.dispose()
            }
            if (child instanceof THREE.Line && child.material instanceof THREE.Material) {
              child.material.dispose()
            }
          }
        })
      }
      jointMeshesRef.current.clear()
      connectionLinesRef.current.clear()
    }
  }, [scene])

  // Update hand data from XR session
  useFrame(() => {
    if (!sessionManager || !gl.xr?.isPresenting) {
      return
    }

    const session = sessionManager.getState().session
    const frame = sessionManager.getFrame()
    const referenceSpace = sessionManager.getReferenceSpace()

    if (!session || !frame || !referenceSpace) {
      return
    }

    // Process hand input sources
    const inputSources = session.inputSources
    let leftHand: XRHand | null = null
    let rightHand: XRHand | null = null

    for (const inputSource of inputSources) {
      if (inputSource.hand) {
        if (inputSource.handedness === 'left') {
          leftHand = inputSource.hand
        } else if (inputSource.handedness === 'right') {
          rightHand = inputSource.hand
        }
      }
    }

    // Process left hand
    if (leftHand && leftHandGroupRef.current) {
      const joints = new Map<string, HandJoint>()
      
      for (const [jointName, jointPose] of leftHand.entries()) {
        const pose = frame.getJointPose(jointPose, referenceSpace)
        if (pose) {
          const position = new THREE.Vector3(
            pose.transform.position.x,
            pose.transform.position.y,
            pose.transform.position.z
          )
          const rotation = new THREE.Quaternion(
            pose.transform.orientation.x,
            pose.transform.orientation.y,
            pose.transform.orientation.z,
            pose.transform.orientation.w
          )
          const radius = pose.radius || 0.01

          joints.set(jointName, { position, rotation, radius })
        }
      }

      if (joints.size > 0) {
        const newHandData: HandData = {
          joints,
          wrist: joints.get('wrist') || null,
        }

        if (!leftHandData) {
          setLeftHandData(newHandData)
          createHandVisualization(newHandData, leftHandGroupRef.current, 'left')
        } else {
          setLeftHandData(newHandData)
          updateHandVisualization(newHandData, leftHandGroupRef.current, 'left')
        }
      }
    } else if (leftHandData) {
      setLeftHandData(null)
      if (leftHandGroupRef.current) {
        leftHandGroupRef.current.clear()
      }
    }

    // Process right hand
    if (rightHand && rightHandGroupRef.current) {
      const joints = new Map<string, HandJoint>()
      
      for (const [jointName, jointPose] of rightHand.entries()) {
        const pose = frame.getJointPose(jointPose, referenceSpace)
        if (pose) {
          const position = new THREE.Vector3(
            pose.transform.position.x,
            pose.transform.position.y,
            pose.transform.position.z
          )
          const rotation = new THREE.Quaternion(
            pose.transform.orientation.x,
            pose.transform.orientation.y,
            pose.transform.orientation.z,
            pose.transform.orientation.w
          )
          const radius = pose.radius || 0.01

          joints.set(jointName, { position, rotation, radius })
        }
      }

      if (joints.size > 0) {
        const newHandData: HandData = {
          joints,
          wrist: joints.get('wrist') || null,
        }

        if (!rightHandData) {
          setRightHandData(newHandData)
          createHandVisualization(newHandData, rightHandGroupRef.current, 'right')
        } else {
          setRightHandData(newHandData)
          updateHandVisualization(newHandData, rightHandGroupRef.current, 'right')
        }
      }
    } else if (rightHandData) {
      setRightHandData(null)
      if (rightHandGroupRef.current) {
        rightHandGroupRef.current.clear()
      }
    }
  })

  return null
}

