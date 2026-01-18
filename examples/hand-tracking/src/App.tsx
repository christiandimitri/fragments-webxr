import { useState, useRef, useEffect } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Environment } from '@react-three/drei'
import { XRSession, useXR } from 'fragments-webxr'
import Scene from './Scene'
import { HandTracking } from './HandTracking'

function VRScene({ onSessionManagerReady }: { onSessionManagerReady: (manager: any) => void }) {
  const { sessionManager } = useXR()
  const { gl } = useThree()
  
  // Expose session manager to parent
  useEffect(() => {
    if (sessionManager && onSessionManagerReady) {
      onSessionManagerReady(sessionManager)
    }
  }, [sessionManager, onSessionManagerReady])
  
  // Check if XR is actually presenting
  const isXRPresenting = gl.xr?.isPresenting || false

  return (
    <>
      <HandTracking />

      <Scene />

      {!isXRPresenting && (
        <OrbitControls 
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
  const [handTrackingSupported, setHandTrackingSupported] = useState<boolean | null>(null)
  const sessionManagerRef = useRef<any>(null)

  // Check hand tracking support
  useEffect(() => {
    const checkHandTracking = async () => {
      if (typeof navigator !== 'undefined' && 'xr' in navigator) {
        const xr = navigator.xr as XRSystem
        try {
          const supported = await xr.isSessionSupported('immersive-vr')
          if (supported) {
            // Try to check if hand-tracking feature is available
            // Note: This is a best-effort check, actual support is determined during session creation
            setHandTrackingSupported(true)
          } else {
            setHandTrackingSupported(false)
          }
        } catch {
          setHandTrackingSupported(false)
        }
      } else {
        setHandTrackingSupported(false)
      }
    }
    checkHandTracking()
  }, [])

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
            '4. In the emulator, enable "Hand Tracking" feature\n' +
            '5. Refresh this page (Cmd+Shift+R or Ctrl+Shift+R)\n' +
            '6. Try again\n\n' +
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
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to exit VR session')
      }
    }
  }

  return (
    <>
      <div className="info">
        <h3>R3F WebXR - Hand Tracking Example</h3>
        <p>
          {isInVR 
            ? 'VR Session Active - Move your hands to see hand tracking in action'
            : 'Use mouse to rotate, drag to pan, scroll to zoom. Click the button below to start VR session with hand tracking.'
          }
        </p>
        {error && <p style={{ color: '#ff0000' }}>Error: {error}</p>}
        {isInVR && (
          <div style={{ marginTop: '10px', fontSize: '12px' }}>
            <p><strong>Hand Tracking:</strong></p>
            <ul style={{ margin: '5px 0', paddingLeft: '20px' }}>
              <li>Move your hands in front of the camera</li>
              <li>Hand joints are visualized as colored spheres</li>
              <li>Left hand: Cyan, Right hand: Red</li>
              <li>Finger bones are shown as connecting lines</li>
            </ul>
            <p style={{ marginTop: '10px', fontSize: '11px', color: '#888' }}>
              Note: Hand tracking requires WebXR hardware or emulator with hand tracking enabled.
            </p>
          </div>
        )}
        <p style={{ fontSize: '12px', marginTop: '10px' }}>
          Make sure WebXR Emulator is enabled in Chrome DevTools (F12 → WebXR tab) with Hand Tracking feature enabled.
        </p>
      </div>

      <div style={{ marginTop: '10px' }}>
        {!isInVR ? (
          <button className="button" onClick={handleStartVR}>
            Enter VR (Hand Tracking)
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
          referenceSpace="local-floor"
          optionalFeatures={['hand-tracking']}
          onSessionStart={() => {
            setError(null)
            setIsInVR(true)
          }}
          onSessionEnd={() => {
            setIsInVR(false)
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
          />
        </XRSession>
      </Canvas>
    </>
  )
}

export default App

