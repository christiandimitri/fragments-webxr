import { useEffect, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import * as FRAGS from '@thatopen/fragments'

export interface IFCLoaderProps {
  file: File | null
  enabled?: boolean
  showFloors?: boolean
  showWalls?: boolean
  showColumns?: boolean
  showRoofs?: boolean
  onModelLoaded?: (model: FRAGS.FragmentsModel) => void
  onError?: (error: Error) => void
}

// IFC element type mappings
const IFC_ELEMENT_TYPES = {
  floors: ['IFCSLAB', 'IFCROOF'],
  walls: ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCCURTAINWALL'],
  columns: ['IFCCOLUMN'],
  roofs: ['IFCROOF'],
} as const

export function IFCLoader({
  file,
  enabled = true,
  showFloors = true,
  showWalls = true,
  showColumns = true,
  showRoofs = true,
  onModelLoaded,
  onError,
}: IFCLoaderProps) {
  const { scene, camera } = useThree()
  const [isLoading, setIsLoading] = useState(false)
  const fragmentsRef = useRef<FRAGS.FragmentsModels | null>(null)
  const importerRef = useRef<FRAGS.IfcImporter | null>(null)
  const currentModelRef = useRef<FRAGS.FragmentsModel | null>(null)
  const elementVisibilityRef = useRef<{
    showFloors: boolean
    showWalls: boolean
    showColumns: boolean
    showRoofs: boolean
  }>({
    showFloors,
    showWalls,
    showColumns,
    showRoofs,
  })
  const onModelLoadedRef = useRef(onModelLoaded)
  const onErrorRef = useRef(onError)
  
  // Update callback refs when they change
  useEffect(() => {
    onModelLoadedRef.current = onModelLoaded
    onErrorRef.current = onError
  }, [onModelLoaded, onError])

  // Update visibility ref when props change
  useEffect(() => {
    elementVisibilityRef.current = {
      showFloors,
      showWalls,
      showColumns,
      showRoofs,
    }
    // Apply visibility changes to existing model
    if (currentModelRef.current) {
      applyElementVisibility(currentModelRef.current.object)
    }
  }, [showFloors, showWalls, showColumns, showRoofs])

  // Initialize fragments and importer
  useEffect(() => {
    if (!enabled) return

    const basePath = (import.meta as any).env?.BASE_URL || '/'
    
    // Initialize fragments
    if (!fragmentsRef.current) {
      fragmentsRef.current = new FRAGS.FragmentsModels(`${basePath}worker.mjs`)
    }

    // Initialize importer
    if (!importerRef.current) {
      importerRef.current = new FRAGS.IfcImporter()
      importerRef.current.wasm.path = basePath
      importerRef.current.wasm.absolute = false
    }

    return () => {
      // Cleanup
      if (currentModelRef.current) {
        scene.remove(currentModelRef.current.object)
        currentModelRef.current.dispose()
        currentModelRef.current = null
      }
    }
  }, [enabled, scene])

  // Apply grey monochrome materials to all meshes
  const applyGreyMonochromeMaterials = (object: THREE.Object3D) => {
    // Create a grey material
    const greyMaterial = new THREE.MeshStandardMaterial({
      color: 0x808080, // Medium grey
      side: THREE.DoubleSide,
      metalness: 0.1,
      roughness: 0.7,
    })

    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        // Replace all materials with grey monochrome
        child.material = greyMaterial
      }
    })
  }

  // Apply element visibility based on constraints
  const applyElementVisibility = (object: THREE.Object3D) => {
    const { showFloors, showWalls, showColumns, showRoofs } = elementVisibilityRef.current

    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        // Get IFC element type from userData
        const elementType = child.userData.ifcType || child.userData.type || ''
        const upperType = elementType.toUpperCase()

        let shouldShow = false

        // Check floors (slabs)
        if (showFloors && IFC_ELEMENT_TYPES.floors.some(type => upperType.includes(type))) {
          shouldShow = true
        }

        // Check walls
        if (showWalls && IFC_ELEMENT_TYPES.walls.some(type => upperType.includes(type))) {
          shouldShow = true
        }

        // Check columns
        if (showColumns && IFC_ELEMENT_TYPES.columns.some(type => upperType.includes(type))) {
          shouldShow = true
        }

        // Check roofs
        if (showRoofs && IFC_ELEMENT_TYPES.roofs.some(type => upperType.includes(type))) {
          shouldShow = true
        }

        // If no constraints match, check if it's a parent/container (show it)
        if (!shouldShow && !elementType) {
          // Check if this is a parent object with children
          shouldShow = child.children.length > 0
        }

        child.visible = shouldShow
      }
    })
  }

  // Track loaded file to prevent re-loading
  const loadedFileRef = useRef<File | null>(null)
  const isLoadingRef = useRef<boolean>(false)

  // Load IFC file
  useEffect(() => {
    // Prevent re-loading if same file is already loaded or currently loading
    if (!file || !enabled || !fragmentsRef.current || !importerRef.current) return
    if (loadedFileRef.current === file && currentModelRef.current) return
    if (isLoadingRef.current) return

    const loadIFC = async () => {
      isLoadingRef.current = true
      setIsLoading(true)
      try {

        // Read file as array buffer
        const arrayBuffer = await file.arrayBuffer()
        const bytes = new Uint8Array(arrayBuffer)

        // Convert IFC to fragments
        const fragmentsBytes = await importerRef.current!.process({
          bytes,
          raw: true,
          progressCallback: (progress, data) => {
            // Progress callback
          },
        })

        if (!fragmentsBytes) {
          throw new Error('Failed to convert IFC to Fragments')
        }

        // Load fragments model
        const fragmentsModel = await fragmentsRef.current!.load(fragmentsBytes, {
          modelId: `ifc-${Date.now()}`,
          camera: camera as THREE.PerspectiveCamera | THREE.OrthographicCamera,
          raw: true,
        })

        // Setup camera for culling
        fragmentsModel.useCamera(camera as THREE.PerspectiveCamera)

        // Extract element types from fragments metadata
        // Query the fragments model for element properties
        try {
          // Create a map of local IDs to element types
          const elementTypeMap = new Map<number, string>()
          
          // Try to get element types from categories
          try {
            const categories = await fragmentsModel.getCategories()
            if (categories && Array.isArray(categories)) {
              categories.forEach((category: string, index: number) => {
                // Categories typically contain IFC class names
                if (typeof category === 'string') {
                  const upperName = category.toUpperCase()
                  // Map category indices to element types
                  elementTypeMap.set(index, upperName)
                }
              })
            }
          } catch (catErr) {
            // Categories might not be available
          }

          // Traverse the model and tag elements with their IFC types
          fragmentsModel.object.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              // Try to get element type from fragments metadata
              // Check userData for category index
              const categoryIndex = child.userData.categoryIndex
              
              // Try to get type from elementTypeMap
              if (categoryIndex !== undefined && elementTypeMap.has(categoryIndex)) {
                child.userData.ifcType = elementTypeMap.get(categoryIndex) || ''
              } else {
                // Fallback: try to infer from name
                const name = child.name || ''
                const upperName = name.toUpperCase()
                
                if (upperName.includes('WALL')) {
                  child.userData.ifcType = 'IFCWALL'
                } else if (upperName.includes('SLAB') || upperName.includes('FLOOR')) {
                  child.userData.ifcType = 'IFCSLAB'
                } else if (upperName.includes('COLUMN')) {
                  child.userData.ifcType = 'IFCCOLUMN'
                } else if (upperName.includes('ROOF')) {
                  child.userData.ifcType = 'IFCROOF'
                }
              }

              // Materials will be replaced with grey monochrome in applyGreyMonochromeMaterials
            }
          })
        } catch (err) {
          // Could not extract element types
        }

        // Apply grey monochrome materials to all meshes
        applyGreyMonochromeMaterials(fragmentsModel.object)

        // Apply element visibility constraints
        applyElementVisibility(fragmentsModel.object)

        // Add to scene
        scene.add(fragmentsModel.object)

        // Update fragments to make them visible
        await fragmentsRef.current!.update(true)

        // Store model reference and mark file as loaded
        currentModelRef.current = fragmentsModel
        loadedFileRef.current = file

        // Notify parent that model is loaded - parent will handle camera fitting
        onModelLoadedRef.current?.(fragmentsModel)
        isLoadingRef.current = false
        setIsLoading(false)
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err))
        onErrorRef.current?.(error)
        isLoadingRef.current = false
        setIsLoading(false)
      }
    }

    loadIFC()

    return () => {
      // Cleanup: cancel loading if component unmounts or file changes
      if (isLoadingRef.current) {
        isLoadingRef.current = false
      }
    }
  }, [file, enabled]) // Removed scene, camera, onModelLoaded, onError from dependencies
  
  // Cleanup model when file changes or component unmounts
  useEffect(() => {
    return () => {
      if (currentModelRef.current) {
        scene.remove(currentModelRef.current.object)
        currentModelRef.current.dispose()
        currentModelRef.current = null
        loadedFileRef.current = null
      }
    }
  }, [file, scene])

  // Update fragments on each frame
  useEffect(() => {
    if (!fragmentsRef.current || !enabled) return

    const interval = setInterval(() => {
      fragmentsRef.current?.update()
    }, 100) // Update every 100ms

    return () => clearInterval(interval)
  }, [enabled])

  return null
}

