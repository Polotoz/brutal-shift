# Art direction

Brutalist concrete, late-90s arena shooters, abandoned industrial machinery. Readability beats realism.

- **Palette**: near black `#0B0C0D`, grey `#1B1D1F`, concrete `#555653`, weathered `#85827A`, dirty white `#D1CDC0`.
  Accents: red `#E33524`, orange `#FF6A16`, yellow `#E7B52A`, cold blue `#8CBCCB`.
- **Color carries meaning**: worn ochre marks platform edges, hazard stripes mark holes and door frames, orange is heat
  and jump pads, cold blue is COOLING and the teleporter, red is danger.
- **Quality reference**: the reactor chamber of SECTOR 09, then FOUNDRY, COOLING and TRANSFER around it, modelled in Blender with scanned CC0 materials. See
  [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md). The next points about textures and light describe every other room.
- **Textures** are synthesized at startup (512², tileable): board-formed concrete, worn slabs, steel, chipped paint,
  rust, grating, hazard paint, broken tiles, corrugated sheet. See `rendering/textures.ts`.
- **Light** is baked: soft shadows, ambient occlusion, one bounce, large grime stains. Only four small lights are
  dynamic (core pulse, flickering tubes). Ambient light never goes to black, so players stay visible.
- **Air**: light shafts, dust and beacon beams are painted additive shapes. They light nothing and cost little.
- **Weapons** are industrial tools turned into guns: painted sheet, gauges, gas bottles, warning labels, wear on every
  edge. Each has its outline and its glow color, shared by the model, its pickup and its ammunition.
- **Operators** wear work suits turned into armor: a welder, a diver, a miner. Helmets tell them apart, the paint tells who
  they are: large plates and lamps in the color of the player, dark cloth between them.
- **Lamps tell the zone**: cold fluorescents from the ceiling and toward COOLING, amber toward the FOUNDRY and in the
  shaft, red in the corners and around the pit, the reaction itself as the main warm light.
- **Wear** follows gravity and use: leaks run down from the joints, paint chips in patches, floors have wet areas.
- **Bloom** only touches emissive surfaces and is off below the HIGH preset.
- **Type**: Big Shoulders Stencil for paint and headings, Big Shoulders for menus, IBM Plex Mono for data.
- **Interface**: sharp edges, thin rules, no rounded cards, no gradients as decoration.
