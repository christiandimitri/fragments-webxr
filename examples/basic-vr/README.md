# Basic VR Example

A simple example demonstrating basic VR rendering with R3F WebXR.

## Local Testing Setup

### 1. Install WebXR API Emulator Extension

- Install from [Chrome Web Store](https://chrome.google.com/webstore/detail/webxr-api-emulator/mjddjgeghkdjejpbjilglnedogdgmjde)
- Or use [Mozilla WebXR Emulator Extension](https://addons.mozilla.org/en-US/firefox/addon/webxr-api-emulator/)

### 2. Start Development Server

```bash
npm install
npm run dev
```

Server runs on `http://localhost:3000` (or configured port)

### 3. Enable WebXR Emulator

1. Open Chrome DevTools (F12)
2. Go to "WebXR" tab
3. Select "VR Emulation"
4. Choose device preset (e.g., "Oculus Quest")
5. Click "Start Session"

### 4. Test Features

- [ ] Session starts correctly when clicking "Enter VR" button
- [ ] Scene renders in VR view
- [ ] Controllers appear and track movement
- [ ] Controller rays are visible
- [ ] Interactions work as expected
- [ ] Performance is acceptable (60fps+)
- [ ] Session ends correctly when exiting VR

## Features Demonstrated

- Basic VR session initialization
- Controller tracking and visualization
- Simple 3D scene with animated objects
- Controller ray visualization
- Object selection via raycasting

## Troubleshooting

- **WebXR not available**: Make sure the WebXR Emulator extension is installed and enabled
- **Session fails to start**: Check browser console for errors, ensure you're on localhost or HTTPS
- **Controllers not appearing**: Verify input sources are available in the emulator settings
- **Performance issues**: Reduce scene complexity or adjust render settings

