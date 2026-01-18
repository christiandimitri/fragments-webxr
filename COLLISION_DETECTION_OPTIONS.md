# Collision Detection Options for Preventing Geometry Crossing

## Problem Statement

When a collision is detected in front of the player, the current system allows movement backwards/left/right, which can cause the player to cross through geometry that's behind or to the side of them. The headset raycast only detects geometry in the forward direction, so backward/sideways movement isn't properly blocked.

## Option 1: Disable Backward/Left/Right Movement (CURRENTLY IMPLEMENTED)

### Approach
- **Only allow forward movement** (pushing joystick forward)
- **Disable backward movement** (pulling joystick backward)
- **Disable left/right strafe movement** (pushing joystick left/right)
- **Allow headset rotation** (player can still look around and rotate to change forward direction)

### Implementation Details

**File:** `src/r3f/hooks/useXRLocomotion.ts`

Changes:
- Filter joystick input to only allow forward movement (negative vertical axis)
- Ignore horizontal axis input (left/right)
- Ignore positive vertical axis input (backward)

**Code Changes:**
```typescript
// After getting joystick input (line ~200-202)
const horizontal = 0  // Disable left/right movement
const vertical = verticalAxis < 0 ? verticalAxis : 0  // Only allow forward (negative)
```

### Pros
- ✅ Simple implementation
- ✅ Prevents all geometry crossing issues
- ✅ No performance overhead
- ✅ Guaranteed to work

### Cons
- ❌ Less flexible movement
- ❌ Can't back away from obstacles
- ❌ Can't strafe around corners
- ❌ Less natural VR movement

### When to Use
- When simplicity and guaranteed collision prevention is more important than movement flexibility
- When the primary use case is forward exploration
- When you want to minimize collision detection complexity

---

## Option 2: Collision Detection for All Directions

### Approach
- **Check collision in the intended movement direction** (forward/backward/left/right)
- **Block movement if geometry is detected in that path**, regardless of direction
- **Allow movement only when path is clear**
- **Always allow headset rotation** (no movement, just rotation)

### Implementation Details

**Files to Modify:**
1. `src/core/XRPlayerCollision.ts` - Remove directional filtering
2. `src/r3f/hooks/useXRLocomotion.ts` - Simplify collision check

**Key Changes:**

#### 1. `XRPlayerCollision.checkCollisionSync()`
- Remove the `collisionInMovementDirection` tracking that filters by dot product
- Remove logic that allows movement away from collisions
- Always block if collision detected in movement direction

**Current problematic code (to remove):**
```typescript
// Line ~758-760: Remove separate tracking
let collisionInMovementDirection: THREE.Intersection | null = null
let collisionInMovementDistance = Infinity

// Line ~831-834: Remove dot product filtering
if (normalizedDirection.length() > 0.001) {
  const dirDot = dir.dot(normalizedDirection)
  if (dirDot > 0.5 || (dirDot > 0.99 && effectiveDistance < collisionInMovementDistance)) {
    // Only track if similar to movement direction
  }
}

// Line ~1056-1071: Change to always block
if (collisionInMovementDirection && ...) {
  // Only block if in movement direction
}
```

**Should become:**
```typescript
// Always check movement direction
if (closestIntersection && closestDistance < this.options.collisionRadius) {
  return { hasCollision: true, distance: closestDistance, blockedDirection: normalizedDirection }
}
```

#### 2. `XRPlayerCollision.checkCollision()` (async)
- Remove dot product check at line ~1316-1331
- Always block if collision in movement direction

#### 3. Bounding Box/Sphere Checks
- Remove exit direction logic (lines ~927-945, ~1003-1020)
- Remove directional filtering (lines ~977-989, ~1023-1043)
- Always block if geometry detected

#### 4. `useXRLocomotion` hook
- Remove `movementDotBlocked` check (lines ~253-267)
- Simply block if `collisionResult.hasCollision` is true

### Pros
- ✅ More flexible movement
- ✅ Can back away from obstacles
- ✅ Can strafe around corners
- ✅ More natural VR movement
- ✅ Still prevents geometry crossing

### Cons
- ❌ More complex implementation
- ❌ Requires careful testing
- ❌ Slightly more performance overhead (but minimal)

### When to Use
- When movement flexibility is important
- When users need to navigate tight spaces
- When you want a more natural VR experience

---

## Switching Between Options

### From Option 1 → Option 2

1. **Revert movement restrictions in `useXRLocomotion.ts`:**
   ```typescript
   // Change from:
   const horizontal = 0
   const vertical = verticalAxis < 0 ? verticalAxis : 0
   
   // Back to:
   const horizontal = Math.abs(horizontalAxis) > deadZone ? horizontalAxis : 0
   const vertical = Math.abs(verticalAxis) > deadZone ? verticalAxis : 0
   ```

2. **Implement Option 2 changes** as documented above in `XRPlayerCollision.ts`

3. **Test thoroughly** - especially backward and sideways movement near walls

### From Option 2 → Option 1

1. **Add movement restrictions in `useXRLocomotion.ts`:**
   ```typescript
   // After line ~202, add:
   const horizontal = 0  // Disable left/right
   const vertical = verticalAxis < 0 ? verticalAxis : 0  // Only forward
   ```

2. **Optionally keep Option 2 collision code** (it will still work, just won't be used for backward/sideways)

---

## Testing Checklist

### Option 1 Testing
- [x] Forward movement works
- [x] Backward joystick input is ignored
- [x] Left/right joystick input is ignored
- [x] Headset rotation works
- [x] Can't cross through geometry in any direction

### Option 2 Testing (when implemented)
- [ ] Forward movement blocked by wall ahead
- [ ] Backward movement blocked by wall behind
- [ ] Left movement blocked by wall to left
- [ ] Right movement blocked by wall to right
- [ ] Headset rotation works near walls
- [ ] Movement allowed when path is clear
- [ ] No crossing through geometry

---

## Current Status

**Active:** Option 1 (Forward-only movement)

**Last Updated:** [Current Date]

**Notes:** Option 1 is implemented and active. Option 2 is documented above for future implementation if needed.
