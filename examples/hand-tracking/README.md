# Hand Tracking Example

This example demonstrates WebXR hand tracking capabilities using React Three Fiber and fragments-webxr.

## Features

- **Hand Joint Visualization**: Real-time visualization of hand joints as colored spheres
- **Finger Bone Connections**: Visual representation of finger bones as connecting lines
- **Left/Right Hand Support**: Separate visualization for left (cyan) and right (red) hands
- **Real-time Updates**: Hand poses update every frame for smooth tracking

## Prerequisites

1. **WebXR Emulator Extension** (for development):
   - Install the [WebXR API Emulator](https://chrome.google.com/webstore/detail/webxr-api-emulator/mjddjgeghldjajlklcajglccjfjpbkdm) Chrome extension
   - Enable the extension in Chrome toolbar
   - In the emulator settings, enable "Hand Tracking" feature

2. **WebXR Hardware** (for production):
   - Oculus Quest 2/3/Pro with hand tracking enabled
   - Other WebXR-compatible devices with hand tracking support

## Installation

```bash
cd examples/hand-tracking
npm install
```

## Running the Example

```bash
npm run dev
```

Then open `http://localhost:3000` in Chrome with the WebXR Emulator enabled.

## Usage

1. Click "Enter VR (Hand Tracking)" button
2. Move your hands in front of the camera
3. Hand joints will appear as colored spheres:
   - **Left hand**: Cyan spheres
   - **Right hand**: Red spheres
4. Finger bones are shown as connecting lines between joints

## How It Works

The example uses the WebXR Hand Tracking API:

1. **Session Creation**: Requests an immersive VR session with `hand-tracking` as an optional feature
2. **Hand Input Sources**: Detects hand input sources from the XR session
3. **Joint Tracking**: Reads joint poses from `XRHand` objects using `frame.getJointPose()`
4. **Visualization**: Creates Three.js meshes and lines to visualize hand structure

## Hand Joint Structure

The example visualizes all 25 hand joints per hand:
- **Wrist**: Base of the hand
- **Thumb**: 4 joints (metacarpal, proximal, distal, tip)
- **Index Finger**: 5 joints (metacarpal, proximal, intermediate, distal, tip)
- **Middle Finger**: 5 joints
- **Ring Finger**: 5 joints
- **Pinky Finger**: 5 joints

## Troubleshooting

### Hand tracking not working?

1. **Check WebXR Emulator**: Make sure the extension is enabled and "Hand Tracking" is checked in settings
2. **Browser Support**: Use Chrome or Edge (Chromium-based browsers)
3. **HTTPS**: WebXR requires HTTPS (or localhost for development)
4. **Console Errors**: Check browser console for any error messages

### Hands not appearing?

- Make sure your hands are visible to the camera/tracking system
- Check that hand tracking is enabled in your XR device settings
- Verify the session was created with hand-tracking feature support

## Code Structure

- `App.tsx`: Main application component with VR session management
- `HandTracking.tsx`: Hand tracking visualization component
- `Scene.tsx`: Basic 3D scene with objects to interact with

## Learn More

- [WebXR Hand Tracking API](https://www.w3.org/TR/webxr-hand-input-1/)
- [fragments-webxr Documentation](../../README.md)
- [React Three Fiber](https://docs.pmnd.rs/react-three-fiber)

