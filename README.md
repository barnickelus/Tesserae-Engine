# Tesserae-Engine

A real-time graphics/rendering engine.

## Repository Structure

```
Tesserae-Engine/
├── README.md                 # This file
├── docs/                     # Project documentation
│   ├── vision.md             # What the engine is and why it exists
│   ├── architecture.md       # High-level technical architecture
│   ├── roadmap.md            # Planned milestones and features
│   ├── primitive-system.md   # Design of the core primitive system
│   ├── face-plate-system.md  # Face-plate system design
│   ├── style-packs.md        # Style-pack system design
│   ├── tessera-object-model.md # The Tessera primitive and its enums
│   ├── brush-mark.md         # The BrushMark primitive: passes, what a mark carries, the rules
│   └── continuous-abstraction.md # Abstraction slider (sculpture ↔ representation)
├── src/                      # Engine source code
│   ├── core/                 # Core types (Tessera + enums)
│   └── geometry/             # Surface sampling → Tessera reconstruction
├── shaders/                  # GPU shader programs
├── examples/                 # Example scenes and demos
│   ├── primitive-cloud.html  # GPU-instanced tesserae perf benchmark
│   ├── glb-sampler.html      # GLB → surface tesserae (form validation; ?model= a tess scene, in Cycles' light)
│   ├── tess-mosaic.html      # a tess scene as a moving mosaic: tiles ride keyed objects, Cycles' light, ▶ play
│   ├── brushwork.html        # a scene painted in brush marks, each carrying colour, tone, speed, impasto, blend, edge…
│   ├── brushwork-world.html  # a valley to walk as a lantern-carrying wayfarer, painted live in brush marks
│   ├── tessera-avatar.html   # Animated GLB → bone-skinned tesserae
│   ├── semantic-tesserae.html # Region-based semantic sizing experiment
│   ├── tessera-occupancy.html # Adaptive sparse-voxel tesserae with opacity
│   ├── importance-tesserae.html # Importance-driven adaptive tesserae + faceplates
│   ├── tessera-materials.html # Primitive shape + faceplate as a material language
│   ├── tessera-volume.html   # Solid volume fill + transparency by accumulation
│   ├── tessera-preview.html  # Combined preview: source colour + importance + faceplates
│   ├── tessera-mosaic.html   # Ground-up rethink: importance-driven octree mosaic (+ skinned rigs)
│   ├── tessera-vibemesh.html # VibeMesh: a head built from your camera (shape, photo texture, colour), puppeted live, laid as tesserae
│   ├── lib/tessera-kit.js    # The tessera's optical language as a module (sample → lay → drive), laid in a worker
│   ├── lib/brush-kit.js      # The brush mark as a module: passes, placement, the per-frame read of the picture
│   ├── lib/mcp-bridge.js     # Page side of the MCP server: screenshot, stats, graph, view, logs + page commands
│   ├── tessera-world.html    # Navigable procedural world + two avatars
│   ├── tessera-forge.html    # A scene you modify by describing it — typed patches, not regenerated code
│   └── perspective-fx.html   # Head-tracked off-axis perspective
├── mcp/                      # MCP server: Claude drives a live scene (patch, screenshot, measure, undo)
├── workers/                  # Cloudflare Worker: the Forge's OpenAI proxy (key server-side, capped)
├── tools/                    # Headless render harness; eye-model optics + likeness checks; skinning and Forge end-to-end checks
└── assets/                   # Models, textures, and other resources
```

## Documentation

- [Vision](docs/vision.md)
- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md)
- [Primitive System](docs/primitive-system.md)
- [Face-Plate System](docs/face-plate-system.md)
- [Style Packs](docs/style-packs.md)
- [Tessera Object Model](docs/tessera-object-model.md)
- [The Brush Mark](docs/brush-mark.md) — the painted primitive: what one mark carries, and its rules
- [Continuous Abstraction](docs/continuous-abstraction.md)
- [Perception Engine](docs/perception-engine.md) — the paradigm direction
- [Forge OpenAI Worker](docs/tessera-forge-openai-integration.md) — deploying the key-free LLM provider
- [MCP server](mcp/README.md) — let Claude look at, measure and patch a live scene

## Getting Started

_Coming soon._
