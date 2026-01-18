# 🥽 Fragments WebXR

### WebXR Integration for React Three Fiber - VR/AR Rendering, Controllers, Teleportation & More

[![npm version](https://badge.fury.io/js/fragments-webxr.svg)](https://www.npmjs.com/package/fragments-webxr)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**Fragments WebXR** brings comprehensive WebXR capabilities to React Three Fiber. Perfect for building VR/AR experiences with support for controllers, teleportation, UI overlays, and specialized integrations for ThatOpen fragments and IFC/BIM models.

## ✨ Features

- 🥽 **VR & AR Support** - Immersive VR and AR rendering with React Three Fiber
- 🎮 **Controller Tracking** - Full support for hand controllers and hand tracking
- 🚀 **Teleportation** - Smooth teleportation system with arc visualization
- 🖼️ **UI Overlays** - Render 2D UI elements in 3D XR space
- 🏗️ **Fragments Integration** - Optimized support for ThatOpen fragments
- 📐 **IFC/BIM Support** - Specialized integration for IFC models
- 👥 **Multiplayer Ready** - Built-in multiplayer support structure
- 📦 **TypeScript** - Full type definitions included
- 🌲 **Tree-Shakeable** - Optimized bundle size

## 🚀 Quick Start

### Installation

```bash
npm install fragments-webxr
```

```bash
yarn add fragments-webxr
```

```bash
pnpm add fragments-webxr
```

### Basic VR Example

```tsx
import { Canvas } from '@react-three/fiber'
import { XRSession, XRControllers } from 'fragments-webxr'

function Scene() {
  return (
    <Canvas>
      <XRSession mode="immersive-vr" referenceSpace="local-floor">
        <XRControllers showRay={true} />
        
        {/* Your 3D content */}
        <mesh>
          <boxGeometry />
          <meshStandardMaterial />
        </mesh>
      </XRSession>
    </Canvas>
  )
}
```

## 📖 API Reference

### Components

#### `<XRSession />`

Main component that manages WebXR session.

```tsx
<XRSession
  mode="immersive-vr"           // 'immersive-vr' | 'immersive-ar' | 'inline'
  referenceSpace="local-floor"  // 'local' | 'local-floor' | 'bounded-floor' | 'viewer'
  autoStart={false}              // Auto-start session on mount
  onSessionStart={() => {}}     // Callback when session starts
  onSessionEnd={() => {}}       // Callback when session ends
  onError={(error) => {}}       // Error handler
>
  {/* Scene content */}
</XRSession>
```

#### `<XRControllers />`

Renders and tracks XR controllers.

```tsx
<XRControllers
  showRay={true}                // Show controller ray
  rayLength={5}                  // Ray length
  rayColor="#00ff00"             // Ray color
  maxControllers={2}             // Maximum number of controllers
  onSelect={(index, target) => {}} // Selection callback
  onSelectStart={(index) => {}}  // Selection start callback
  onSelectEnd={(index) => {}}    // Selection end callback
/>
```

#### `<XRTeleport />`

Teleportation system with arc visualization.

```tsx
<XRTeleport
  enabled={true}                 // Enable teleportation
  arcColor="#00ff00"             // Arc color
  maxDistance={10}               // Maximum teleport distance
  minDistance={0.5}              // Minimum teleport distance
  onTeleport={(position) => {}}  // Teleport callback
/>
```

#### `<XRUI />`

Render UI overlays in XR space.

```tsx
<XRUI
  width={512}                    // Canvas width
  height={512}                   // Canvas height
  position={[0, 1.6, -0.5]}      // UI position
  billboard={true}               // Always face camera
  onRender={(ctx, width, height) => {
    // Draw on canvas
  }}
/>
```

### Hooks

#### `useXR()`

Access XR session state and controls.

```tsx
const {
  sessionManager,  // XRSessionManager instance
  state,           // Current session state
  isSupported,     // WebXR support check
  isPresenting,    // Is session active
  startSession,    // Start session function
  endSession,      // End session function
  error            // Error state
} = useXR({
  mode: 'immersive-vr',
  referenceSpace: 'local-floor',
  autoStart: false
})
```

#### `useXRController()`

Access individual controller state.

```tsx
const {
  controller,      // XRController instance
  state,           // Controller state
  isSelecting,     // Is selecting
  isSqueezing,     // Is squeezing
  raycast          // Raycast function
} = useXRController({
  index: 0,        // Controller index
  showRay: true,
  rayLength: 5
})
```

#### `useXRTeleport()`

Access teleportation controls.

```tsx
const {
  teleportation,   // XRTeleportation instance
  currentTarget,   // Current teleport target
  teleport         // Teleport function
} = useXRTeleport({
  enabled: true,
  arcColor: '#00ff00'
})
```

### Core Classes (Vanilla Three.js)

#### `XRSessionManager`

```tsx
import { XRSessionManager } from 'fragments-webxr'

const manager = new XRSessionManager(renderer, {
  mode: 'immersive-vr',
  referenceSpace: 'local-floor'
})

await manager.requestSession()
```

#### `XRController`

```tsx
import { XRController } from 'fragments-webxr'

const controller = new XRController(inputSource, group)
controller.update(frame, referenceSpace)
```

#### `XRTeleportation`

```tsx
import { XRTeleportation } from 'fragments-webxr'

const teleportation = new XRTeleportation(scene, camera, {
  enabled: true,
  arcColor: 0x00ff00
})
```

### Integrations

#### `FragmentsXR`

```tsx
import { FragmentsXR } from 'fragments-webxr'

const fragmentsXR = new FragmentsXR(scene)
fragmentsXR.loadFragments(fragmentsObject)
```

#### `IFCXR`

```tsx
import { IFCXR } from 'fragments-webxr'

const ifcXR = new IFCXR(scene)
ifcXR.loadIFCModel(ifcModel)
```

## 🎯 Examples

### Basic VR Scene

See `examples/basic-vr/` for a complete example.

### Controller Interaction

```tsx
<XRControllers
  onSelect={(index, target) => {
    if (target) {
      console.log('Selected:', target)
    }
  }}
/>
```

### Teleportation

```tsx
<XRTeleport
  onTeleport={(position) => {
    console.log('Teleported to:', position)
  }}
/>
```

## 🧪 Local Testing with WebXR Chrome Extension

**Important**: All examples must be tested with the WebXR API Emulator before publishing.

### Setup

1. **Install WebXR API Emulator Extension**
   - [Chrome Web Store](https://chrome.google.com/webstore/detail/webxr-api-emulator/mjddjgeghkdjejpbjilglnedogdgmjde)
   - [Firefox Add-on](https://addons.mozilla.org/en-US/firefox/addon/webxr-api-emulator/)

2. **Start Development Server**
   ```bash
   npm run dev
   ```

3. **Enable WebXR Emulator**
   - Open Chrome DevTools (F12)
   - Go to "WebXR" tab
   - Select "VR Emulation" or "AR Emulation"
   - Choose device preset (e.g., "Oculus Quest")
   - Click "Start Session"

4. **Test Features**
   - [ ] Session starts correctly
   - [ ] Controllers appear and track
   - [ ] Interactions work as expected
   - [ ] Performance is acceptable (60fps+)

## 📊 Performance

- **Bundle Size**: ~50 KB (minified)
- **Runtime**: Optimized for 90fps VR target
- **Memory**: Efficient resource management
- **Compatibility**: WebGL 2.0+ required, WebXR API support

## 🌐 Browser Compatibility

- **VR**: Chrome/Edge (desktop), Oculus Browser
- **AR**: Safari (iOS), Chrome (Android)
- **WebXR Emulator**: Chrome/Edge with extension

## 📝 Requirements

- React 18+
- React Three Fiber 8+
- Three.js 0.160+
- WebXR-capable browser or emulator

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## 📝 License

MIT © Christian Dimitri

## 🙏 Acknowledgments

- [Three.js](https://threejs.org/) for the amazing 3D library
- [React Three Fiber](https://docs.pmnd.rs/react-three-fiber) for the React renderer
- [That Open Company](https://thatopen.com/) for [@thatopen/fragments](https://github.com/ThatOpen/engine_fragment)
- [IFC.js](https://ifcjs.github.io/info/) for IFC parsing and support

## 📚 Resources

- [WebXR Specification](https://www.w3.org/TR/webxr/)
- [Three.js WebXR Examples](https://threejs.org/examples/?q=webxr)
- [React Three Fiber Documentation](https://docs.pmnd.rs/react-three-fiber)

---

**Made with 💚 for the open source community**

*"Bringing WebXR to React Three Fiber" - Fragments WebXR* 🥽

