# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2025-01-03

### Added
- Initial release of fragments-webxr
- WebXR integration for React Three Fiber
- `XRSession` component for managing WebXR sessions
- `XRControllers` component for controller tracking and rendering
- `XRTeleport` component for teleportation with arc visualization
- `XRLocomotion` component for joystick-based movement
- `XRUI` component for rendering UI overlays in XR space
- Core classes: `XRSessionManager`, `XRController`, `XRTeleportation`, `XRUIOverlay`
- Hooks: `useXR`, `useXRController`, `useXRTeleport`, `useXRLocomotion`
- Integration with ThatOpen fragments for IFC/BIM models
- Support for IFC file loading and visualization
- TypeScript support with full type definitions
- ESM and CJS builds
- Comprehensive documentation and examples
- CI/CD pipeline with GitHub Actions
- Automated publishing to npm and GitHub Packages

### Features
- VR and AR rendering support
- Controller tracking and interactions
- Smooth teleportation system with parabolic arc
- Joystick-based locomotion
- UI overlays in 3D XR space
- IFC model loading and element visibility controls
- Automatic camera positioning on first floor
- Support for floors, walls, columns, and roofs filtering

[Unreleased]: https://github.com/christiandimitri/fragments-webxr/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/christiandimitri/fragments-webxr/releases/tag/v0.1.0

