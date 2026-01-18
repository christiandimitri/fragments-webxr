import { useState, useRef, useEffect, useCallback } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Environment } from '@react-three/drei'
import { XRSession, XRControllers, XRTeleport, XRLocomotion, useXR } from 'fragments-webxr'
import Scene from './Scene'
import { IFCLoader } from './IFCLoader'

function VRScene({ 
  onSessionManagerReady,
  onTeleport,
  ifcFile,
  showFloors,
  showWalls,
  showColumns,
  showRoofs,
  onIFCModelLoaded,
}: { 
  onSessionManagerReady: (manager: any) => void
  onTeleport?: (position: { x: number; y: number; z: number }) => void
  ifcFile?: File | null
  showFloors?: boolean
  showWalls?: boolean
  showColumns?: boolean
  showRoofs?: boolean
  onIFCModelLoaded?: (model: any) => void
}) {
  const { sessionManager } = useXR()
  const { gl, camera, controls, scene } = useThree()
  const controlsRef = useRef<any>(null)
  
  // Expose session manager to parent
  if (sessionManager && onSessionManagerReady) {
    onSessionManagerReady(sessionManager)
  }
  
  // Check if XR is actually presenting (more reliable than isPresenting state)
  const isXRPresenting = gl.xr?.isPresenting || false

  // Store model reference for re-positioning when VR starts
  const ifcModelRef = useRef<any>(null)
  
  // Function to position camera on first floor
  const positionCameraOnFirstFloor = useCallback((model: any, delay: number = 0) => {
    const positionCamera = () => {
      if (!model?.object) return
      
      // Find all floor/slab elements to determine first floor position
      const floorMeshes: THREE.Mesh[] = []
      const floorYPositions: number[] = []
      const allMeshes: THREE.Mesh[] = []
      
      // First pass: collect all meshes and identify floors
      model.object.traverse((child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh) {
          allMeshes.push(child)
          
          const ifcType = (child.userData.ifcType || child.userData.type || '').toUpperCase()
          const name = (child.name || '').toUpperCase()
          
          // Check if this is a floor/slab element by type or name
          const isFloor = ifcType.includes('SLAB') || 
                         ifcType.includes('FLOOR') || 
                         ifcType.includes('ROOF') ||
                         name.includes('SLAB') || 
                         name.includes('FLOOR') ||
                         name.includes('ROOF')
          
          if (isFloor) {
            floorMeshes.push(child)
            
            // Calculate bounding box for this floor
            const floorBox = new THREE.Box3().setFromObject(child)
            const floorMin = floorBox.min
            const floorMax = floorBox.max
            const floorHeight = floorMax.y - floorMin.y
            
            // Only consider horizontal surfaces (floors should be relatively flat)
            // Check if the floor is mostly horizontal (height < 10% of largest dimension)
            const floorSize = floorBox.getSize(new THREE.Vector3())
            const maxDimension = Math.max(floorSize.x, floorSize.z)
            const isHorizontal = floorHeight < maxDimension * 0.1
            
            if (isHorizontal) {
              // Store the top Y position of each floor (where people would stand)
              floorYPositions.push(floorMax.y)
            }
          }
        }
      })
      
      // If no floors found by type, try to find horizontal surfaces
      if (floorMeshes.length === 0) {
        
        for (const mesh of allMeshes) {
          const box = new THREE.Box3().setFromObject(mesh)
          const size = box.getSize(new THREE.Vector3())
          const height = size.y
          const maxDimension = Math.max(size.x, size.z)
          
          // Check if this is a horizontal surface (flat and wide)
          const isHorizontal = height < maxDimension * 0.1 && maxDimension > 1.0
          
          if (isHorizontal) {
            floorMeshes.push(mesh)
            floorYPositions.push(box.max.y)
          }
        }
      }
      
      // Calculate bounding box for entire model
      const box = new THREE.Box3().setFromObject(model.object)
      const size = box.getSize(new THREE.Vector3())
      const center = box.getCenter(new THREE.Vector3())
      
      // Determine bottom floor position (lowest floor in the building)
      let bottomFloorY = box.min.y // Default to minimum Y of entire model
      let bottomFloorCenter = new THREE.Vector3(center.x, bottomFloorY, center.z)
      
      if (floorYPositions.length > 0) {
        // Find the BOTTOM floor (lowest Y position - this is the ground/first floor)
        // We use floorMax.y (top of floor) to find floors, then find the minimum of those
        bottomFloorY = Math.min(...floorYPositions)
        
        // Find the floor mesh at the bottom floor level
        let bottomFloorMesh: THREE.Mesh | null = null
        for (const mesh of floorMeshes) {
          const floorBox = new THREE.Box3().setFromObject(mesh)
          // Check if this floor's top is at the bottom floor level (within tolerance)
          if (Math.abs(floorBox.max.y - bottomFloorY) < 0.1) {
            bottomFloorMesh = mesh
            break
          }
        }
        
        // Calculate center of bottom floor in X and Z
        if (bottomFloorMesh) {
          const floorBox = new THREE.Box3().setFromObject(bottomFloorMesh)
          bottomFloorCenter = floorBox.getCenter(new THREE.Vector3())
          bottomFloorCenter.y = bottomFloorY // Use the top surface of the bottom floor
        } else {
          // Fallback: use model center X/Z but bottom floor Y
          bottomFloorCenter.set(center.x, bottomFloorY, center.z)
        }
      } else {
        // No floors found, use bounding box minimum Y as ground level
        bottomFloorY = box.min.y
        bottomFloorCenter.set(center.x, bottomFloorY, center.z)
      }
      
      // Eye height offset (1.6m above the bottom floor surface)
      const eyeHeight = 1.6
      const targetY = bottomFloorY + eyeHeight
      
      // Position camera at bottom floor with eye height
      // IMPORTANT: Don't position camera if XR is actively presenting (let WebXR handle it)
      if (gl.xr?.isPresenting) {
        return
      }
      
      // Check if camera has a parent (e.g., XRLocomotionGroup)
      const cameraParent = camera.parent && camera.parent !== scene ? camera.parent : null
      
      if (cameraParent) {
        // Position the parent group (for VR locomotion)
        // Camera local should be (0,0,0) so WebXR can update it
        cameraParent.position.set(bottomFloorCenter.x, targetY, bottomFloorCenter.z)
        // Ensure camera local is at origin
        camera.position.set(0, 0, 0)
        camera.quaternion.set(0, 0, 0, 1)
      } else {
        // Position camera directly (for desktop mode)
        camera.position.set(bottomFloorCenter.x, targetY, bottomFloorCenter.z)
      }
      
      // Also fit camera view to model using OrbitControls if available
      if (size.length() > 0) {
        const controlsInstance = controls || controlsRef.current
        
        if (controlsInstance && typeof controlsInstance.fitToSphere === 'function') {
          const sphere = new THREE.Sphere()
          box.getBoundingSphere(sphere)
          // Adjust sphere center to bottom floor level for better view
          sphere.center.y = bottomFloorY + size.y * 0.3 // Slightly above bottom floor
          controlsInstance.fitToSphere(sphere, true)
        } else if (camera instanceof THREE.PerspectiveCamera) {
          // Fallback: look at center of model but keep camera at bottom floor
          const lookAtPoint = new THREE.Vector3(center.x, bottomFloorY + size.y * 0.3, center.z)
          camera.lookAt(lookAtPoint)
          camera.updateProjectionMatrix()
        }
      }
    }
    
    if (delay > 0) {
      setTimeout(positionCamera, delay)
    } else {
      positionCamera()
    }
  }, [camera, scene, controls, controlsRef])
  
  // Fit camera to IFC model when it loads
  const handleIFCModelLoaded = useCallback((model: any) => {
    ifcModelRef.current = model
    
    // Wait a bit for the model to be fully rendered
    positionCameraOnFirstFloor(model, 500)
    
    onIFCModelLoaded?.(model)
  }, [positionCameraOnFirstFloor, onIFCModelLoaded])
  
  // Handle IFC load errors
  const handleIFCError = useCallback((error: Error) => {
    // Silently handle errors
  }, [])
  
  // Re-position camera when VR starts (in case rig is created after model loads)
  // BUT: Only position the parent rig, not the camera itself, to allow WebXR to update camera
  useEffect(() => {
    if (isXRPresenting && ifcModelRef.current) {
      // Wait a bit for the rig to be created
      setTimeout(() => {
        // Only position if NOT in XR (this effect should not run during active XR)
        // The camera positioning should happen BEFORE XR starts, not during
        if (!gl.xr?.isPresenting) {
          positionCameraOnFirstFloor(ifcModelRef.current, 0)
        } else {
          // In XR, only position the parent rig once, then let WebXR handle camera updates
          const cameraParent = camera.parent && camera.parent !== scene ? camera.parent : null
          if (cameraParent && ifcModelRef.current?.object) {
            // Calculate target position for parent rig
            const box = new THREE.Box3().setFromObject(ifcModelRef.current.object)
            const center = box.getCenter(new THREE.Vector3())
            const bottomFloorY = box.min.y
            const eyeHeight = 1.6
            const targetY = bottomFloorY + eyeHeight
            
            // Position parent rig (camera local will be updated by WebXR)
            cameraParent.position.set(center.x, targetY, center.z)
          }
        }
      }, 300)
    }
  }, [isXRPresenting, positionCameraOnFirstFloor, camera, scene, gl.xr])
  
  return (
    <>
      <XRControllers
        showRay={true}
        rayLength={5}
        rayColor="#00ff00"
        onSelect={(index, target) => {
          // Controller select handler
        }}
      />

      <XRTeleport
        enabled={isXRPresenting}
        arcColor="#00ff00"
        maxDistance={10}
        minDistance={0.5}
        onTeleport={(position) => {
          onTeleport?.(position)
        }}
      />

      <XRLocomotion
        enabled={isXRPresenting}
        controllerIndex={1}
        speed={2.0}
        useHeadDirection={true}
      />

      {/* IFC Loader */}
      {ifcFile && (
        <IFCLoader
          file={ifcFile}
          enabled={true}
          showFloors={showFloors}
          showWalls={showWalls}
          showColumns={showColumns}
          showRoofs={showRoofs}
          onModelLoaded={handleIFCModelLoaded}
          onError={handleIFCError}
        />
      )}

      {/* Only show default scene if no IFC file is loaded */}
      {!ifcFile && <Scene />}

      {!isXRPresenting && (
        <OrbitControls 
          ref={controlsRef}
          makeDefault 
          enableZoom={true}
          enablePan={true}
          enableRotate={true}
          zoomSpeed={1.2}
          minDistance={0.5}
          maxDistance={50}
          dampingFactor={0.05}
        />
      )}
      <Environment preset="sunset" />
    </>
  )
}

function App() {
  const [error, setError] = useState<string | null>(null)
  const [isInVR, setIsInVR] = useState(false)
  const [teleportPosition, setTeleportPosition] = useState<{ x: number; y: number; z: number } | null>(null)
  const [ifcFile, setIfcFile] = useState<File | null>(null)
  const [showFloors, setShowFloors] = useState(true)
  const [showWalls, setShowWalls] = useState(true)
  const [showColumns, setShowColumns] = useState(true)
  const [showRoofs, setShowRoofs] = useState(true)
  const sessionManagerRef = useRef<any>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleStartVR = async () => {
    if (sessionManagerRef.current) {
      try {
        await sessionManagerRef.current.requestSession()
        setError(null)
        setIsInVR(true)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to start VR session'
        setError(errorMessage)
        setIsInVR(false)
        
        // Show alert with detailed instructions if it's an XR hardware error
        if (errorMessage.includes('XR hardware') || errorMessage.includes('No XR hardware') || errorMessage.includes('not supported')) {
          alert(
            'WebXR Emulator Not Found!\n\n' +
            'Please follow these steps:\n' +
            '1. Install WebXR Emulator extension:\n' +
            '   https://chrome.google.com/webstore/detail/webxr-api-emulator/mjddjgeghldjajlklcajglccjfjpbkdm\n' +
            '2. Click the extension icon in Chrome toolbar\n' +
            '3. Make sure the emulator is enabled (toggle should be ON)\n' +
            '4. Refresh this page (Cmd+Shift+R or Ctrl+Shift+R)\n' +
            '5. Try again\n\n' +
            'You should see "[Immersive Web Emulator] native WebXR API successfully overridden" in the console when it\'s working.'
          )
        }
      }
    } else {
      setError('Session manager not ready. Make sure WebXR Emulator is enabled.')
    }
  }

  const handleExitVR = async () => {
    if (sessionManagerRef.current) {
      try {
        await sessionManagerRef.current.endSession()
        setError(null)
        setIsInVR(false)
        setTeleportPosition(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to exit VR session')
      }
    }
  }

  const handleTeleport = (position: { x: number; y: number; z: number }) => {
    setTeleportPosition(position)
  }

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file && file.name.toLowerCase().endsWith('.ifc')) {
      setIfcFile(file)
      setError(null)
    } else {
      setError('Please select a valid IFC file (.ifc)')
    }
  }

  const handleClearIFC = () => {
    setIfcFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <>
      <div className="info">
        <h3>R3F WebXR - Basic VR Example</h3>
        <p>
          {isInVR 
            ? 'VR Session Active - Use controllers to interact and teleport'
            : 'Use mouse to rotate, drag to pan, scroll to zoom. Click the button below to start VR session, or enable WebXR Emulator in Chrome DevTools'
          }
        </p>
        {error && <p style={{ color: '#ff0000' }}>Error: {error}</p>}
        {isInVR && (
          <div style={{ marginTop: '10px', fontSize: '12px' }}>
            <p><strong>Controls:</strong></p>
            <ul style={{ margin: '5px 0', paddingLeft: '20px' }}>
              <li>Use left controller joystick to move around</li>
              <li>Point controller and press trigger to teleport</li>
              <li>Use controller to select objects</li>
              <li>Green arc shows teleportation path</li>
            </ul>
          </div>
        )}
        {teleportPosition && (
          <p style={{ fontSize: '11px', color: '#00ff00', marginTop: '5px' }}>
            Last teleport: ({teleportPosition.x.toFixed(2)}, {teleportPosition.y.toFixed(2)}, {teleportPosition.z.toFixed(2)})
          </p>
        )}
        <p style={{ fontSize: '12px', marginTop: '10px' }}>
          Make sure WebXR Emulator is enabled in Chrome DevTools (F12 → WebXR tab)
        </p>
      </div>

      {/* IFC File Upload */}
      <div className="info" style={{ top: 'auto', bottom: '10px', left: '10px', maxWidth: '300px' }}>
        <h4 style={{ marginTop: 0 }}>IFC Model</h4>
        <div style={{ marginBottom: '10px' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".ifc"
            onChange={handleFileSelect}
            style={{ display: 'none' }}
            id="ifc-file-input"
          />
          <label htmlFor="ifc-file-input" style={{ cursor: 'pointer', textDecoration: 'underline' }}>
            {ifcFile ? `Loaded: ${ifcFile.name}` : 'Load IFC File'}
          </label>
          {ifcFile && (
            <button
              onClick={handleClearIFC}
              style={{
                marginLeft: '10px',
                padding: '4px 8px',
                fontSize: '11px',
                backgroundColor: '#ff4444',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          )}
        </div>

        {/* Element Type Constraints */}
        {ifcFile && (
          <div style={{ marginTop: '10px', fontSize: '12px' }}>
            <p style={{ margin: '5px 0', fontWeight: 'bold' }}>Show Elements:</p>
            <label style={{ display: 'block', margin: '5px 0', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showFloors}
                onChange={(e) => setShowFloors(e.target.checked)}
                style={{ marginRight: '5px' }}
              />
              Floors (Slabs)
            </label>
            <label style={{ display: 'block', margin: '5px 0', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showWalls}
                onChange={(e) => setShowWalls(e.target.checked)}
                style={{ marginRight: '5px' }}
              />
              Walls
            </label>
            <label style={{ display: 'block', margin: '5px 0', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showColumns}
                onChange={(e) => setShowColumns(e.target.checked)}
                style={{ marginRight: '5px' }}
              />
              Columns
            </label>
            <label style={{ display: 'block', margin: '5px 0', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showRoofs}
                onChange={(e) => setShowRoofs(e.target.checked)}
                style={{ marginRight: '5px' }}
              />
              Roofs
            </label>
          </div>
        )}
      </div>

      <div style={{ marginTop: '10px' }}>
        {!isInVR ? (
          <button className="button" onClick={handleStartVR}>
            Enter VR
          </button>
        ) : (
          <button 
            className="button" 
            onClick={handleExitVR}
            style={{ backgroundColor: '#ff4444', color: 'white' }}
          >
            Exit VR
          </button>
        )}
      </div>

      <Canvas
        camera={{ position: [0, 1.6, 3], fov: 75 }}
        gl={{ antialias: true }}
        dpr={[1, 2]}
      >
        <XRSession
          mode="immersive-vr"
          referenceSpace="local"
          onSessionStart={() => {
            setError(null)
            setIsInVR(true)
          }}
          onSessionEnd={() => {
            setIsInVR(false)
            setTeleportPosition(null)
          }}
          onError={(err) => {
            setError(err.message)
            setIsInVR(false)
          }}
        >
          <VRScene 
            onSessionManagerReady={(manager) => {
              sessionManagerRef.current = manager
            }}
            onTeleport={handleTeleport}
            ifcFile={ifcFile}
            showFloors={showFloors}
            showWalls={showWalls}
            showColumns={showColumns}
            showRoofs={showRoofs}
            onIFCModelLoaded={(model: any) => {
              // IFC model loaded handler
            }}
          />
        </XRSession>
      </Canvas>
    </>
  )
}

export default App

